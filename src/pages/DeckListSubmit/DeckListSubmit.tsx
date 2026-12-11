import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { database, storage } from "../../firestoreConfig";
import {
  doc,
  getDoc,
  collection,
  query,
  where,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { ref, uploadBytes, deleteObject } from "firebase/storage";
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
import { formatDeckList } from "../../utils/deckUtils";
import { validateDeck } from "../../utils/deckValidation";
import { fetchAccountPlayers } from "../../hooks/useAccountPlayers";
import { toDate, toMs } from "../../utils/time";
import type { ChangeEvent, FormEvent } from "react";
import type {
  AccountPlayer,
  DeckListSubmission,
  EventDoc,
  PlayerDoc,
  PlayerListEntry,
  SavedDeck,
} from "../../types";

type Phase = "picker" | "guest-input" | "form";

/** An account player and where they stand in this event */
type LinkedPlayer = AccountPlayer &
  (
    | { status: "active"; attendanceDocId: string; deckList: DeckListSubmission | null }
    | { status: "waitlisted" | "not_registered" }
  );

type DeckWithId = SavedDeck & { id: string };

const DECK_LIST_EVENT_TYPES: string[] = ["leagueChallenge", "leagueCup"];

const DeckListSubmit = () => {
  // The route always has an :eventId
  const { eventId = "", playerId: urlPlayerId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuthContext();

  useEffect(() => { window.scrollTo(0, 0); }, []);

  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventTitle, setEventTitle] = useState("");

  // "picker" | "guest-input" | "form"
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

  const [builderDecks, setBuilderDecks] = useState<DeckWithId[]>([]);
  const [builderLoading, setBuilderLoading] = useState(false);
  const [invalidDeckInfo, setInvalidDeckInfo] = useState<string[] | null>(null);
  const [illegalConfirmDeck, setIllegalConfirmDeck] = useState<DeckWithId | null>(null);

  const [adminPlayerIdInput, setAdminPlayerIdInput] = useState("");
  const [adminLookupError, setAdminLookupError] = useState<string | null>(null);
  const [adminLookupLoading, setAdminLookupLoading] = useState(false);

  const [guestPlayerIdInput, setGuestPlayerIdInput] = useState("");
  const [guestLookupError, setGuestLookupError] = useState<string | null>(null);
  const [guestLookupLoading, setGuestLookupLoading] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    const load = async () => {
      try {
        const eventSnap = await getDoc(doc(database, "events", eventId));
        if (!eventSnap.exists()) {
          setError("Event ikke funnet.");
          setPageLoading(false);
          return;
        }
        const event = eventSnap.data() as EventDoc;
        if (!DECK_LIST_EVENT_TYPES.includes(event.eventData?.typeOfEvent ?? "")) {
          setError("Dette eventet krever ikke deckliste.");
          setPageLoading(false);
          return;
        }
        const eventDate = new Date(event.eventData?.eventDate);
        const today = new Date();
        eventDate.setHours(23, 59, 59, 999);
        today.setHours(0, 0, 0, 0);
        if (today > eventDate) {
          setError("Fristen for å levere deckliste er utløpt.");
          setPageLoading(false);
          return;
        }
        setEventTitle(event.eventData?.eventTitle || "");

        if (urlPlayerId) {
          const err = await loadFormData(urlPlayerId);
          if (err) {
            setError(err);
            setPageLoading(false);
            return;
          }
          setPhase("form");
        } else if (user) {
          await loadLinkedPlayers();
          setPhase("picker");
        } else {
          setPhase("guest-input");
        }
        setPageLoading(false);
      } catch (err) {
        console.error(err);
        setError("Noe gikk galt. Vennligst prøv igjen.");
        setPageLoading(false);
      }
    };
    load();
    // Runs once per event/player/login. loadFormData and loadLinkedPlayers are
    // new functions on every render, so listing them would reload the page data
    // after every state change. `user` is tracked through its uid on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, urlPlayerId, authLoading, user?.uid]);

  const loadLinkedPlayers = async () => {
    if (!user) return;
    const players = await fetchAccountPlayers(user.uid);

    if (players.length === 0) {
      setLinkedPlayers([]);
      return;
    }

    const withStatus = await Promise.all(
      players.map(async (p): Promise<LinkedPlayer> => {
        const activeSnap = await getDocs(
          query(
            collection(database, "events", eventId, "activePlayersList"),
            where("playerId", "==", p.playerId)
          )
        );
        if (!activeSnap.empty) {
          const ad = activeSnap.docs[0];
          return {
            ...p,
            status: "active",
            attendanceDocId: ad.id,
            deckList: (ad.data() as PlayerListEntry).deckList || null,
          };
        }
        const waitSnap = await getDocs(
          query(
            collection(database, "events", eventId, "waitListedPlayers"),
            where("playerId", "==", p.playerId)
          )
        );
        if (!waitSnap.empty) return { ...p, status: "waitlisted" };
        return { ...p, status: "not_registered" };
      })
    );

    setLinkedPlayers(withStatus);
  };

  const loadFormData = async (pId: string) => {
    const activeSnap = await getDocs(
      query(
        collection(database, "events", eventId, "activePlayersList"),
        where("playerId", "==", pId)
      )
    );
    if (activeSnap.empty) {
      const waitSnap = await getDocs(
        query(
          collection(database, "events", eventId, "waitListedPlayers"),
          where("playerId", "==", pId)
        )
      );
      return waitSnap.empty
        ? "Spilleren er ikke registrert som aktiv deltaker i dette eventet."
        : "Spilleren er på ventelisten for dette eventet.";
    }
    const ad = activeSnap.docs[0];
    setAttendanceDocId(ad.id);
    setActivePlayerId(pId);

    const existing = (ad.data() as PlayerListEntry).deckList || null;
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

    const playerSnap = await getDocs(
      query(collection(database, "players"), where("playerId", "==", pId))
    );
    if (!playerSnap.empty) {
      const p = playerSnap.docs[0].data() as PlayerDoc;
      setPlayerName(`${p.firstName} ${p.lastName}`);
    }
    return null;
  };

  const handleAdminLookup = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const id = adminPlayerIdInput.trim();
    if (!id) return;
    setAdminLookupError(null);
    setAdminLookupLoading(true);
    try {
      const err = await loadFormData(id);
      if (err) {
        setAdminLookupError(err);
      } else {
        setFromPicker(true);
        setPhase("form");
      }
    } catch (err) {
      console.error(err);
      setAdminLookupError("Noe gikk galt. Prøv igjen.");
    } finally {
      setAdminLookupLoading(false);
    }
  };

  const handleGuestLookup = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const id = guestPlayerIdInput.trim();
    if (!id) return;
    setGuestLookupError(null);
    setGuestLookupLoading(true);
    try {
      const err = await loadFormData(id);
      if (err) {
        setGuestLookupError(err);
      } else {
        setFromPicker(true);
        setPhase("form");
      }
    } catch (err) {
      console.error(err);
      setGuestLookupError("Noe gikk galt. Prøv igjen.");
    } finally {
      setGuestLookupLoading(false);
    }
  };

  const handlePickerSelect = (player: LinkedPlayer) => {
    if (player.status !== "active") return;
    setActivePlayerId(player.playerId);
    setPlayerName(`${player.firstName} ${player.lastName}`);
    setAttendanceDocId(player.attendanceDocId);
    const existing = player.deckList;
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
    setFromPicker(true);
    setPhase("form");
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    if (!allowed.includes(f.type)) {
      alert("Kun PDF og bilder (JPG, PNG, WEBP) er tillatt.");
      e.target.value = "";
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      alert("Filen er for stor. Maksimum 10 MB.");
      e.target.value = "";
      return;
    }
    setFile(f);
  };

  // Load builder decks as soon as the user is known
  useEffect(() => {
    if (!user) return;
    setBuilderLoading(true);
    getDocs(collection(database, "users", user.uid, "decklists"))
      .then((snap) => {
        const decks = snap.docs.map((d) => ({ id: d.id, ...(d.data() as SavedDeck) }));
        decks.sort((a, b) => (toMs(b.updatedAt) ?? 0) - (toMs(a.updatedAt) ?? 0));
        setBuilderDecks(decks);
      })
      .catch(console.error)
      .finally(() => setBuilderLoading(false));
  }, [user]);

  const handleBuilderSelect = (deck: DeckWithId) => {
    const cards = deck.cards || [];
    const { totalCards, hasIllegalCards, hasBasicPokemon } = validateDeck(cards);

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

    setTextInput(formatDeckList(cards));
    setTextFromBuilder(true);
    setMode("text");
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
    if (!attendanceDocId) return;
    setSubmitting(true);
    try {
      const docRef = doc(
        database,
        "events",
        eventId,
        "activePlayersList",
        attendanceDocId
      );
      if (mode === "text") {
        if (existingDeckList?.type === "file" && user) {
          try {
            await deleteObject(ref(storage, `deckLists/${eventId}/${activePlayerId}/decklist`));
          } catch { /* file may already be gone */ }
        }
        await updateDoc(docRef, {
          deckListReceived: true,
          deckList: {
            type: "text",
            text: textInput.trim(),
            source: textFromBuilder ? "deckBuilder" : "manual",
            uploadedAt: new Date(),
          },
        });
      } else {
        if (!file) return; // canSubmit() makes sure a file is chosen
        const filePath = `deckLists/${eventId}/${activePlayerId}/decklist`;
        await uploadBytes(ref(storage, filePath), file, { contentType: file.type });
        await updateDoc(docRef, {
          deckListReceived: true,
          deckList: {
            type: "file",
            filePath,
            fileName: file.name,
            fileType: file.type,
            uploadedAt: new Date(),
          },
        });
      }
      setSubmitted(true);
      window.scrollTo(0, 0);
    } catch (err) {
      console.error(err);
      alert("Noe gikk galt ved innsending. Prøv igjen.");
    } finally {
      setSubmitting(false);
    }
  };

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
          <button
            className={styles.backBtn}
            onClick={() => navigate(`/event/${eventId}`)}
          >
            <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
          </button>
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
          <div className={styles.header}>
            <button
              className={styles.backBtn}
              onClick={() => navigate(`/event/${eventId}`)}
            >
              <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
            </button>
            <h1 className={styles.title}>Lever deckliste</h1>
            <p className={styles.eventName}>{eventTitle}</p>
          </div>

          <div className={styles.adminSection}>
            <p className={styles.adminSectionTitle}>Skriv inn din Player ID for å levere deckliste</p>
            <form className={styles.adminInputRow} onSubmit={handleGuestLookup}>
              <input
                className={styles.adminInput}
                type="text"
                placeholder="Player ID"
                value={guestPlayerIdInput}
                onChange={(e) => {
                  setGuestPlayerIdInput(e.target.value.replace(/\D/g, ""));
                  setGuestLookupError(null);
                }}
              />
              <button
                type="submit"
                className={styles.adminLookupBtn}
                disabled={guestLookupLoading || !guestPlayerIdInput.trim()}
              >
                {guestLookupLoading ? (
                  <FontAwesomeIcon icon={faSpinner} spin />
                ) : (
                  "Søk"
                )}
              </button>
            </form>
            {guestLookupError && (
              <p className={styles.adminLookupError}>{guestLookupError}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Picker ────────────────────────────────────────────────────────────────

  if (phase === "picker") {
    return (
      <div className={styles.wrapper}>
        <div className={styles.container}>
          <div className={styles.header}>
            <button
              className={styles.backBtn}
              onClick={() => navigate(`/event/${eventId}`)}
            >
              <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
            </button>
            <h1 className={styles.title}>Lever deckliste</h1>
            <p className={styles.eventName}>{eventTitle}</p>
          </div>

          {linkedPlayers.length === 0 && (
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
          )}
          <>
            {linkedPlayers.length > 0 && (
                <>
                  <p className={styles.pickerHint}>
                    Velg hvilken spiller du vil levere deckliste for:
                  </p>
                  <div className={styles.pickerGrid}>
                    {linkedPlayers.map((p) => {
                      const cardClass = [
                        styles.playerCard,
                        p.status === "active" ? styles.playerCardActive : "",
                        p.status === "waitlisted" ? styles.playerCardWaitlisted : "",
                        p.status === "not_registered"
                          ? styles.playerCardNotRegistered
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ");

                      return (
                        <button
                          key={p.playerId}
                          className={cardClass}
                          onClick={() => handlePickerSelect(p)}
                          disabled={p.status !== "active"}
                        >
                          <div className={styles.playerCardInfo}>
                            <span className={styles.playerCardName}>
                              {p.firstName} {p.lastName}
                            </span>
                            <span className={styles.playerCardId}>
                              #{p.playerId}
                            </span>
                          </div>
                          <div className={styles.playerCardMeta}>
                            {p.status === "active" && (
                              <>
                                <span
                                  className={`${styles.statusBadge} ${styles.statusBadgeActive}`}
                                >
                                  Aktiv deltaker
                                </span>
                                {p.deckList && (
                                  <span className={styles.decklistBadge}>
                                    <FontAwesomeIcon icon={faCheck} /> deckliste
                                    innlevert
                                  </span>
                                )}
                              </>
                            )}
                            {p.status === "waitlisted" && (
                              <span
                                className={`${styles.statusBadge} ${styles.statusBadgeWaitlisted}`}
                              >
                                På venteliste
                              </span>
                            )}
                            {p.status === "not_registered" && (
                              <span
                                className={`${styles.statusBadge} ${styles.statusBadgeNotRegistered}`}
                              >
                                Ikke påmeldt
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {user && (
                <div className={styles.adminSection}>
                  <p className={styles.adminSectionTitle}>
                    Lever på vegne av en annen spiller
                  </p>
                  <form className={styles.adminInputRow} onSubmit={handleAdminLookup}>
                    <input
                      className={styles.adminInput}
                      type="text"
                      placeholder="Player ID"
                      value={adminPlayerIdInput}
                      onChange={(e) => {
                        setAdminPlayerIdInput(e.target.value);
                        setAdminLookupError(null);
                      }}
                    />
                    <button
                      type="submit"
                      className={styles.adminLookupBtn}
                      disabled={adminLookupLoading || !adminPlayerIdInput.trim()}
                    >
                      {adminLookupLoading ? (
                        <FontAwesomeIcon icon={faSpinner} spin />
                      ) : (
                        "Søk"
                      )}
                    </button>
                  </form>
                  {adminLookupError && (
                    <p className={styles.adminLookupError}>{adminLookupError}</p>
                  )}
                </div>
              )}
            </>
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
            <button
              className={styles.backBtn}
              onClick={() => navigate(`/event/${eventId}`)}
            >
              <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Form ──────────────────────────────────────────────────────────────────

  return (
    <div className={styles.wrapper}>
      <div className={styles.container}>
        <div className={styles.header}>
          <button
            className={styles.backBtn}
            onClick={() =>
              fromPicker
                ? setPhase("picker")
                : navigate(`/event/${eventId}`)
            }
          >
            <FontAwesomeIcon icon={faArrowLeft} />{" "}
            {fromPicker ? "Velg annen spiller" : "Tilbake til event"}
          </button>
          <h1 className={styles.title}>Lever deckliste</h1>
          <p className={styles.eventName}>{eventTitle}</p>
          {playerName && (
            <p className={styles.playerLabel}>
              Spiller: <strong>{playerName}</strong>
            </p>
          )}
        </div>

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
              {builderLoading ? (
                <p className={styles.hint}>
                  <FontAwesomeIcon icon={faSpinner} spin /> Laster decklister…
                </p>
              ) : builderDecks.length === 0 ? (
                <p className={styles.hint}>
                  Du har ingen lagrede decklister.{" "}
                  <a href="/deck-builder/new" className={styles.profileLink}>
                    Lag en i Deck Builder.
                  </a>
                </p>
              ) : (
                <>
                  <p className={styles.hint}>Velg deckliste fra builder:</p>
                  <div className={styles.builderDeckList}>
                    {builderDecks.map((deck) => {
                      const cards = deck.cards || [];
                      const { totalCards: total, hasIllegalCards: hasIllegal, hasBasicPokemon: hasBasic } = validateDeck(cards);
                      const isHardInvalid = total !== 60 || !hasBasic;
                      const hasPotentialIssues = !isHardInvalid && hasIllegal;
                      const pokemon = cards.filter((c) => c.category === "Pokemon").reduce((s, c) => s + c.count, 0);
                      const trainer = cards.filter((c) => c.category === "Trainer").reduce((s, c) => s + c.count, 0);
                      const energy = cards.filter((c) => c.category === "Energy").reduce((s, c) => s + c.count, 0);
                      const updatedAt = toDate(deck.updatedAt);
                      return (
                        <button
                          key={deck.id}
                          className={[
                            styles.builderDeckItem,
                            isHardInvalid ? styles.builderDeckItemInvalid : "",
                            hasPotentialIssues ? styles.builderDeckItemWarning : "",
                            !isHardInvalid && !hasPotentialIssues ? styles.builderDeckItemValid : "",
                          ].filter(Boolean).join(" ")}
                          onClick={() => handleBuilderSelect(deck)}
                        >
                          <div className={styles.builderDeckHeader}>
                            <span className={styles.builderDeckName}>
                              {deck.deckName}
                            </span>
                            {updatedAt && (
                              <span className={styles.builderDeckDate}>
                                {updatedAt.toLocaleDateString("nb-NO", { day: "2-digit", month: "2-digit", year: "numeric" })}
                              </span>
                            )}
                          </div>
                          <div className={styles.builderDeckBreakdown}>
                            <span className={`${styles.builderDeckStat} ${styles.builderDeckStatPokemon}`}>Pokémon: {pokemon}</span>
                            <span className={`${styles.builderDeckStat} ${styles.builderDeckStatTrainer}`}>Trainer: {trainer}</span>
                            <span className={`${styles.builderDeckStat} ${styles.builderDeckStatEnergy}`}>Energi: {energy}</span>
                          </div>
                          <span className={styles.builderDeckMeta}>
                            <span className={[
                              styles.countBadge,
                              total === 60 ? styles.countBadgeGreen : styles.countBadgeRed,
                            ].join(" ")}>
                              {total} / 60
                            </span>
                            {hasIllegal && (
                              <span className={`${styles.statusBadge} ${styles.statusBadgeWaitlisted}`}>
                                Sjekk Standard-lovlighet
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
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
        <div className={styles.overlay} onClick={() => setInvalidDeckInfo(null)}>
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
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
          </div>
        </div>
      )}

      {illegalConfirmDeck && (
        <div className={styles.overlay} onClick={() => setIllegalConfirmDeck(null)}>
          <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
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
                  const cards = illegalConfirmDeck.cards || [];
                  setTextInput(formatDeckList(cards));
                  setTextFromBuilder(true);
                  setMode("text");
                  setIllegalConfirmDeck(null);
                }}
              >
                Send inn på eget ansvar
              </button>
            </div>
          </div>
        </div>
      )}

      {showReplaceWarning && (
        <div
          className={styles.overlay}
          onClick={() => setShowReplaceWarning(false)}
        >
          <div
            className={styles.dialog}
            onClick={(e) => e.stopPropagation()}
          >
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
          </div>
        </div>
      )}
    </div>
  );
};

export default DeckListSubmit;
