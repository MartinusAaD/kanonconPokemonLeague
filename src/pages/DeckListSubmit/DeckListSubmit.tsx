import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import styles from "./DeckListSubmit.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faList,
  faUpload,
  faCheck,
  faSpinner,
  faXmark,
  faArrowLeft,
  faLayerGroup,
} from "@fortawesome/free-solid-svg-icons";
import { useAuthContext } from "../../context/authContext";
import { useToast } from "../../context/toastContext";
import { formatDeckList } from "../../utils/deckUtils";
import { validateDeck } from "../../utils/deckValidation";
import { fetchAccountPlayers } from "../../hooks/useAccountPlayers";
import { getEvent, findListEntry } from "../../services/events";
import { getPlayer } from "../../services/players";
import { listSavedDecks } from "../../services/savedDecks";
import {
  deleteDeckListFile,
  submitFileDeckList,
  submitTextDeckList,
} from "../../services/deckSubmissions";
import {
  DECK_LIST_EVENT_TYPES,
  isDeckListDeadlinePassed,
} from "../../services/eventRegistration";
import PlayerLookupForm from "./components/PlayerLookupForm";
import PlayerPicker from "./components/PlayerPicker";
import BuilderDeckPicker from "./components/BuilderDeckPicker";
import type { LinkedPlayer } from "./components/PlayerPicker";
import type { SavedDeckWithId } from "../../services/savedDecks";
import type { ChangeEvent, ReactNode } from "react";
import type { DeckListSubmission } from "../../types";

type Phase = "picker" | "guest-input" | "form";

const ALLOWED_FILE_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** Dark overlay with a small dialog box; clicking outside closes it */
const Dialog = ({ onClose, children }: { onClose: () => void; children: ReactNode }) => (
  <div className={styles.overlay} onClick={onClose}>
    <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  </div>
);

const DeckListSubmit = () => {
  // The route always has an :eventId
  const { eventId = "", playerId: urlPlayerId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuthContext();
  const showToast = useToast();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState("");

  const [phase, setPhase] = useState<Phase>("picker");
  const [linkedPlayers, setLinkedPlayers] = useState<LinkedPlayer[]>([]);
  const [fromPicker, setFromPicker] = useState(false);

  // Active form player
  const [activePlayerId, setActivePlayerId] = useState<string | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [attendanceDocId, setAttendanceDocId] = useState<string | null>(null);
  const [existingDeckList, setExistingDeckList] = useState<DeckListSubmission | null>(null);

  const [mode, setMode] = useState<"text" | "file" | "builder">("text");
  const [textInput, setTextInput] = useState("");
  // True when the text came from a saved Deckbuilder deck (shown in admin stats)
  const [textFromBuilder, setTextFromBuilder] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  const [showReplaceWarning, setShowReplaceWarning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [builderDecks, setBuilderDecks] = useState<SavedDeckWithId[]>([]);
  const [builderLoading, setBuilderLoading] = useState(false);
  const [invalidDeckInfo, setInvalidDeckInfo] = useState<string[] | null>(null);
  const [illegalConfirmDeck, setIllegalConfirmDeck] = useState<SavedDeckWithId | null>(null);

  useEffect(() => {
    if (authLoading) return;
    const load = async () => {
      try {
        const event = await getEvent(eventId);
        if (!event) {
          setError("Event ikke funnet.");
          return;
        }
        if (!DECK_LIST_EVENT_TYPES.includes(event.eventData?.typeOfEvent ?? "")) {
          setError("Dette eventet krever ikke deckliste.");
          return;
        }
        if (isDeckListDeadlinePassed(event.eventData?.eventDate)) {
          setError("Fristen for å levere deckliste er utløpt.");
          return;
        }
        setEventTitle(event.eventData?.eventTitle || "");

        if (urlPlayerId) {
          const err = await loadFormData(urlPlayerId);
          if (err) {
            setError(err);
            return;
          }
          setPhase("form");
        } else if (user) {
          await loadLinkedPlayers();
          setPhase("picker");
        } else {
          setPhase("guest-input");
        }
      } catch (err) {
        console.error(err);
        setError("Noe gikk galt. Vennligst prøv igjen.");
      } finally {
        setPageLoading(false);
      }
    };
    load();
    // Runs once per event/player/login. loadFormData and loadLinkedPlayers are
    // new functions on every render, so listing them would reload the page data
    // after every state change. `user` is tracked through its uid on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, urlPlayerId, authLoading, user?.uid]);

  // Load builder decks as soon as the user is known
  useEffect(() => {
    if (!user) return;
    setBuilderLoading(true);
    listSavedDecks(user.uid)
      .then(setBuilderDecks)
      .catch(console.error)
      .finally(() => setBuilderLoading(false));
  }, [user]);

  /** Where each of the account's players stands in this event */
  const loadLinkedPlayers = async () => {
    if (!user) return;
    const players = await fetchAccountPlayers(user.uid);
    const withStatus = await Promise.all(
      players.map(async (p): Promise<LinkedPlayer> => {
        const active = await findListEntry(eventId, "activePlayersList", p.playerId);
        if (active) {
          return { ...p, status: "active", attendanceDocId: active.docId, deckList: active.deckList || null };
        }
        const waiting = await findListEntry(eventId, "waitListedPlayers", p.playerId);
        return { ...p, status: waiting ? "waitlisted" : "not_registered" };
      })
    );
    setLinkedPlayers(withStatus);
  };

  /** Fill the form from what this player handed in before (if anything) */
  const showExistingDeckList = (existing: DeckListSubmission | null) => {
    setExistingDeckList(existing);
    if (existing?.type === "text") {
      setMode("text");
      setTextInput(existing.text || "");
      setTextFromBuilder(existing.source === "deckBuilder");
    } else if (existing?.type === "file") {
      setMode("file");
    } else {
      setMode("text");
      setTextInput("");
      setTextFromBuilder(false);
    }
  };

  /** Open the form for this Player ID; resolves to an error message, or null */
  const loadFormData = async (pId: string) => {
    const active = await findListEntry(eventId, "activePlayersList", pId);
    if (!active) {
      const waiting = await findListEntry(eventId, "waitListedPlayers", pId);
      return waiting
        ? "Spilleren er på ventelisten for dette eventet."
        : "Spilleren er ikke registrert som aktiv deltaker i dette eventet.";
    }
    setAttendanceDocId(active.docId);
    setActivePlayerId(pId);
    showExistingDeckList(active.deckList || null);

    const player = await getPlayer(pId);
    if (player) setPlayerName(`${player.firstName} ${player.lastName}`);
    return null;
  };

  /** Search box (guests, or on behalf of another player) */
  const lookupPlayer = async (pId: string) => {
    const err = await loadFormData(pId);
    if (!err) {
      setFromPicker(true);
      setPhase("form");
    }
    return err;
  };

  const handlePickerSelect = (player: LinkedPlayer) => {
    if (player.status !== "active") return;
    setActivePlayerId(player.playerId);
    setPlayerName(`${player.firstName} ${player.lastName}`);
    setAttendanceDocId(player.attendanceDocId);
    showExistingDeckList(player.deckList);
    setFromPicker(true);
    setPhase("form");
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!ALLOWED_FILE_TYPES.includes(f.type)) {
      showToast("Kun PDF og bilder (JPG, PNG, WEBP) er tillatt.");
      e.target.value = "";
      return;
    }
    if (f.size > MAX_FILE_BYTES) {
      showToast("Filen er for stor. Maksimum 10 MB.");
      e.target.value = "";
      return;
    }
    setFile(f);
  };

  const applyBuilderDeck = (deck: SavedDeckWithId) => {
    setTextInput(formatDeckList(deck.cards || []));
    setTextFromBuilder(true);
    setMode("text");
  };

  const handleBuilderSelect = (deck: SavedDeckWithId) => {
    const { totalCards, hasIllegalCards, hasBasicPokemon } = validateDeck(deck.cards || []);

    const errors: string[] = [];
    if (totalCards !== 60) {
      errors.push(`Dekket har ${totalCards} kort — må inneholde nøyaktig 60.`);
    }
    if (!hasBasicPokemon) {
      errors.push("Dekket inneholder ingen basic-Pokémon.");
    }
    if (errors.length > 0) {
      setInvalidDeckInfo(errors);
      return;
    }
    if (hasIllegalCards) {
      setIllegalConfirmDeck(deck);
      return;
    }
    applyBuilderDeck(deck);
  };

  const canSubmit = () => {
    if (mode === "text") return textInput.trim().length > 0;
    if (mode === "file") return !!file;
    return false;
  };

  const handleSubmitClick = () => {
    if (!canSubmit()) return;
    if (existingDeckList) setShowReplaceWarning(true);
    else doSubmit();
  };

  const doSubmit = async () => {
    setShowReplaceWarning(false);
    if (!attendanceDocId || !activePlayerId) return;
    setSubmitting(true);
    try {
      if (mode === "text") {
        // A text list replaces an uploaded file: remove the old file
        if (existingDeckList?.type === "file" && user) {
          await deleteDeckListFile(eventId, activePlayerId);
        }
        await submitTextDeckList(eventId, attendanceDocId, {
          text: textInput.trim(),
          fromBuilder: textFromBuilder,
        });
      } else {
        if (!file) return; // canSubmit() makes sure a file is chosen
        await submitFileDeckList(eventId, attendanceDocId, activePlayerId, file);
      }
      setSubmitted(true);
      window.scrollTo(0, 0);
    } catch (err) {
      console.error(err);
      showToast("Noe gikk galt ved innsending. Prøv igjen.");
    } finally {
      setSubmitting(false);
    }
  };

  const backToEventButton = (
    <button
      className={styles.backBtn}
      onClick={() => navigate(`/event/${eventId}`)}
    >
      <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
    </button>
  );

  const pageHeader = (backButton: ReactNode = backToEventButton) => (
    <div className={styles.header}>
      {backButton}
      <h1 className={styles.title}>Lever deckliste</h1>
      <p className={styles.eventName}>{eventTitle}</p>
      {phase === "form" && playerName && (
        <p className={styles.playerLabel}>
          Spiller: <strong>{playerName}</strong>
        </p>
      )}
    </div>
  );

  // ── Loading ───────────────────────────────────────────────────────────────

  if (pageLoading || authLoading) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          <div className={`${styles.skeleton} ${styles.skeletonHeader}`} />
          <div className={`${styles.skeleton} ${styles.skeletonCard}`} />
        </div>
      </div>
    );
  }

  // ── Error ─────────────────────────────────────────────────────────────────

  if (error) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          {backToEventButton}
          <div className={styles.errorCard}>
            <p className={styles.errorText}>{error}</p>
          </div>
        </div>
      </div>
    );
  }

  // ── Guest input ───────────────────────────────────────────────────────────

  if (phase === "guest-input") {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          {pageHeader()}
          <PlayerLookupForm
            title="Skriv inn din Player ID for å levere deckliste"
            onLookup={lookupPlayer}
            digitsOnly
          />
        </div>
      </div>
    );
  }

  // ── Picker ────────────────────────────────────────────────────────────────

  if (phase === "picker") {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          {pageHeader()}

          {linkedPlayers.length === 0 ? (
            <div className={styles.errorCard}>
              <p className={styles.errorText}>
                Du har ingen spillere koblet til kontoen din.{" "}
                <a href="/my-profile" className={styles.profileLink}>
                  Gå til Min Profil
                </a>{" "}
                for å koble til din Player ID, eller søk opp en spiller ved
                Player ID nedenfor.
              </p>
            </div>
          ) : (
            <PlayerPicker players={linkedPlayers} onSelect={handlePickerSelect} />
          )}

          {user && (
            <PlayerLookupForm
              title="Lever på vegne av en annen spiller"
              onLookup={lookupPlayer}
            />
          )}
        </div>
      </div>
    );
  }

  // ── Success ───────────────────────────────────────────────────────────────

  if (submitted) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          <div className={styles.successCard}>
            <div className={styles.successIcon}>
              <FontAwesomeIcon icon={faCheck} />
            </div>
            <h2 className={styles.successTitle}>Decklisten er innlevert!</h2>
            <p className={styles.successText}>
              Takk, {playerName}! Din deckliste er mottatt.
            </p>
            {backToEventButton}
          </div>
        </div>
      </div>
    );
  }

  // ── Form ──────────────────────────────────────────────────────────────────

  return (
    <div className={styles.wrapper}>
      <div className={styles.container}>
        {pageHeader(
          fromPicker ? (
            <button className={styles.backBtn} onClick={() => setPhase("picker")}>
              <FontAwesomeIcon icon={faArrowLeft} /> Velg annen spiller
            </button>
          ) : (
            backToEventButton
          ),
        )}

        <div className={styles.sortBanner}>
          <p className={styles.sortBannerTitle}>
            Sorter decket ditt i samme rekkefølge som du har listet det i
            tilfelle deck check.
          </p>
        </div>

        {existingDeckList && (
          <div className={styles.existingBanner}>
            Du har allerede levert en deckliste. Du kan erstatte den nedenfor.
          </div>
        )}

        <div className={styles.card}>
          <div className={styles.modeToggle}>
            <button
              className={`${styles.modeBtn} ${mode === "text" ? styles.modeBtnActive : ""}`}
              onClick={() => setMode("text")}
            >
              <FontAwesomeIcon icon={faList} /> Skriv liste
            </button>
            <button
              className={`${styles.modeBtn} ${mode === "file" ? styles.modeBtnActive : ""}`}
              onClick={() => setMode("file")}
            >
              <FontAwesomeIcon icon={faUpload} className={styles.uploadSvg}/> Last opp fil
            </button>
            {user && (
              <button
                className={`${styles.modeBtn} ${mode === "builder" ? styles.modeBtnActive : ""}`}
                onClick={() => setMode("builder")}
              >
                <FontAwesomeIcon icon={faLayerGroup} className={styles.uploadSvg} /> Fra builder
              </button>
            )}
          </div>

          {/* All three modes stay mounted, so switching keeps what was typed */}
          <div className={styles.textMode} style={{ display: mode === "text" ? undefined : "none" }}>
            <p className={styles.hint}>
              Skriv inn decklisten din (eit kort per linje):
            </p>
            <textarea
              className={styles.textarea}
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={
                "4 Mega Starmie ex | POR-21\n2 Staryu | POR-20\n4 Poké Pad | ASC-198\n..."
              }
              rows={20}
            />
          </div>

          <div className={styles.fileMode} style={{ display: mode === "file" ? undefined : "none" }}>
            <p className={styles.hintWarning}>
              Bildet skal bestå av ein skriftleg liste med antal kort, namn på kort, sett og nummer — ikkje bilde av sjølve korta.
            </p>

            {existingDeckList?.type === "file" && !file && (
              <div className={styles.existingFile}>
                Nåværende fil:{" "}
                <a
                  href={existingDeckList.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {existingDeckList.fileName}
                </a>
              </div>
            )}

            <label className={styles.fileDropZone}>
              <input
                type="file"
                accept="application/pdf,image/*"
                onChange={handleFileChange}
                className={styles.fileInput}
              />
              {file ? (
                <div className={styles.fileSelected}>
                  <FontAwesomeIcon
                    icon={faCheck}
                    className={styles.fileCheckIcon}
                  />
                  <span className={styles.fileName}>{file.name}</span>
                  <button
                    type="button"
                    className={styles.clearFile}
                    onClick={(e) => {
                      e.preventDefault();
                      setFile(null);
                    }}
                  >
                    <FontAwesomeIcon icon={faXmark} />
                  </button>
                </div>
              ) : (
                <div className={styles.filePrompt}>
                  <FontAwesomeIcon
                    icon={faUpload}
                    className={styles.fileIcon}
                  />
                  <span>Klikk for å velge fil</span>
                  <span className={styles.fileTypes}>
                    PDF, JPG, PNG — maks 10 MB
                  </span>
                </div>
              )}
            </label>
          </div>

          {user && (
            <div className={styles.builderMode} style={{ display: mode === "builder" ? undefined : "none" }}>
              <BuilderDeckPicker
                loading={builderLoading}
                decks={builderDecks}
                onSelect={handleBuilderSelect}
              />
            </div>
          )}

          <button
            className={styles.submitBtn}
            onClick={handleSubmitClick}
            disabled={submitting || !canSubmit()}
          >
            {submitting ? (
              <>
                <FontAwesomeIcon icon={faSpinner} spin /> Sender inn...
              </>
            ) : existingDeckList ? (
              "Erstatt deckliste"
            ) : (
              "Send inn deckliste"
            )}
          </button>
          <p className={styles.contactNote}>
            Om problem ved opplasting, send listen til{" "}
            <a href="mailto:kanonconpokemonleague@gmail.com">
              kanonconpokemonleague@gmail.com
            </a>
          </p>
        </div>
      </div>

      {invalidDeckInfo && (
        <Dialog onClose={() => setInvalidDeckInfo(null)}>
          <p className={styles.dialogMessage}>
            Dette decket kan ikke sendes inn:
          </p>
          <ul className={styles.illegalConfirmList}>
            {invalidDeckInfo.map((reason, i) => (
              <li key={i} className={styles.invalidReason}>{reason}</li>
            ))}
          </ul>
          <div className={styles.dialogButtons}>
            <button className={styles.dialogConfirm} onClick={() => setInvalidDeckInfo(null)}>
              OK
            </button>
          </div>
        </Dialog>
      )}

      {illegalConfirmDeck && (
        <Dialog onClose={() => setIllegalConfirmDeck(null)}>
          <p className={styles.dialogMessage}>
            Dette decket inneholder kort som kanskje ikke er Standard-lovlige:
          </p>
          <ul className={styles.illegalConfirmList}>
            {[...new Set(
              (illegalConfirmDeck.cards || [])
                .filter((c) => !c.isStandardLegal)
                .map((c) => c.name)
            )].map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <p className={styles.dialogMessage}>
            Dersom du har lovlige opptrykk av disse kortene, kan du sende inn på eget ansvar.
          </p>
          <div className={styles.dialogButtons}>
            <button className={styles.dialogCancel} onClick={() => setIllegalConfirmDeck(null)}>
              Avbryt
            </button>
            <button
              className={styles.dialogConfirm}
              onClick={() => {
                applyBuilderDeck(illegalConfirmDeck);
                setIllegalConfirmDeck(null);
              }}
            >
              Send inn på eget ansvar
            </button>
          </div>
        </Dialog>
      )}

      {showReplaceWarning && (
        <Dialog onClose={() => setShowReplaceWarning(false)}>
          <p className={styles.dialogMessage}>
            Dette vil slette og erstatte din tidligere deckliste. Er du
            sikker?
          </p>
          <div className={styles.dialogButtons}>
            <button
              className={styles.dialogCancel}
              onClick={() => setShowReplaceWarning(false)}
            >
              Avbryt
            </button>
            <button className={styles.dialogConfirm} onClick={doSubmit}>
              Erstatt
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
};

export default DeckListSubmit;
