import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { trackEvent } from "../../firestoreConfig";
import { useAuthContext } from "../../context/authContext";
import { useToast } from "../../context/toastContext";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog";
import styles from "./DeckBuilder.module.css";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowLeft,
  faSpinner,
  faCircleQuestion,
} from "@fortawesome/free-solid-svg-icons";
import { isBasicEnergy, formatDeckList } from "../../utils/deckUtils";
import { validateDeck } from "../../utils/deckValidation";
import { MAX_COPIES, MAX_DECK_CARDS } from "../../config/deckConfig";
import { TCGDEX_BASE, calcStandardLegal, getSetId, getSetName } from "../../utils/tcgdexUtils";
import { useCardSearch } from "../../hooks/useCardSearch";
import useAccountPlayers from "../../hooks/useAccountPlayers";
import { createSavedDeck, getSavedDeck, updateSavedDeck } from "../../services/savedDecks";
import { useTcgSets } from "./useTcgSets";
import { countCopiesByName } from "./deckSections";
import SearchPanel from "./components/SearchPanel";
import DeckPanel from "./components/DeckPanel";
import DeckPrintView from "./components/DeckPrintView";
import ImportModal from "./components/ImportModal";
import HelpModal from "./components/HelpModal";
import GuestModal from "./components/GuestModal";
import type { CategoryFilter, FormatFilter } from "../../hooks/useCardSearch";
import type { DeckCard, SavedDeck, SearchCard, TcgCard } from "../../types";

/** Unsaved deck of a visitor, kept between visits */
const DRAFT_KEY = "deckbuilder_draft";

const DeckBuilder = () => {
  const { deckId } = useParams();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuthContext();
  const showToast = useToast();
  const tcg = useTcgSets();

  // ── Search ───────────────────────────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSet, setSelectedSet] = useState("");
  const [formatFilter, setFormatFilter] = useState<FormatFilter>("standard");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [flashCardId, setFlashCardId] = useState<string | null>(null);

  const search = useCardSearch({
    searchQuery,
    selectedSet,
    categoryFilter,
    typeFilter,
    formatFilter,
    sets: tcg.sets,
    setsLegalityRef: tcg.setsLegalityRef,
    ensureSetOfficialCode: tcg.ensureSetOfficialCode,
  });
  const { allResults, setAllResults } = search;

  // ── Deck ─────────────────────────────────────────────────────────────────
  const [deck, setDeck] = useState<DeckCard[]>([]);
  const [deckName, setDeckName] = useState("");
  const [selectedPlayerKey, setSelectedPlayerKey] = useState("");
  const accountPlayers = useAccountPlayers(user);
  const [pageLoading, setPageLoading] = useState(!!deckId);

  // ── Dialogs and button feedback ──────────────────────────────────────────
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showGuestModal, setShowGuestModal] = useState(false);
  const [showClearModal, setShowClearModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSaveWarningModal, setShowSaveWarningModal] = useState(false);
  const [showBasicPokemonWarningModal, setShowBasicPokemonWarningModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // ── Usage tracking (Firebase Analytics — covers guests too) ─────────────
  useEffect(() => {
    trackEvent("deck_builder_open", { logged_in: Boolean(user), new_deck: !deckId });
    // Only once per visit to the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Draft persistence ────────────────────────────────────────────────────

  useEffect(() => {
    if (!deckId) {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        try {
          const { deck: d, deckName: n } = JSON.parse(saved);
          if (d?.length) setDeck(d);
          if (n) setDeckName(n);
        } catch {
          localStorage.removeItem(DRAFT_KEY);
        }
      }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!authLoading && !user && !deckId) setShowGuestModal(true);
  }, [authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (deckId) return;
    if (deck.length === 0 && !deckName) {
      localStorage.removeItem(DRAFT_KEY);
      return;
    }
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ deck, deckName }));
  }, [deck, deckName, deckId]);

  // Look up set abbreviations for name-search results (shown on each card)
  const { setsLegality, loadSetCodes } = tcg;
  useEffect(() => {
    if (allResults.length === 0 || selectedSet) return;
    const uncached = [
      ...new Set(allResults.map((c) => {
        if (!c.id) return "";
        const i = c.id.lastIndexOf("-");
        return i === -1 ? c.id : c.id.slice(0, i);
      }).filter(Boolean)),
    ].filter((id) => !(id in setsLegality));
    if (uncached.length > 0) loadSetCodes(uncached);
  }, [allResults, setsLegality, selectedSet, loadSetCodes]);

  // ── Deck load (edit mode) ────────────────────────────────────────────────

  useEffect(() => {
    if (!deckId || !user) {
      setPageLoading(false);
      return;
    }
    getSavedDeck(user.uid, deckId)
      .then((d) => {
        if (!d) return;
        setDeckName(d.deckName || "");
        setDeck(d.cards || []);
        if (d.linkedFamilyMemberId) {
          setSelectedPlayerKey(`fm_${d.linkedFamilyMemberId}`);
        } else if (d.linkedPlayerId) {
          setSelectedPlayerKey("main");
        }
      })
      .catch(console.error)
      .finally(() => setPageLoading(false));
  }, [deckId, user]);

  const { totalCards, hasBasicPokemon } = validateDeck(deck);

  /** The account player the deck is linked to, if any */
  const selectedPlayer =
    selectedPlayerKey === "main"
      ? accountPlayers.find((p) => !p.familyMemberId) ?? null
      : selectedPlayerKey.startsWith("fm_")
        ? accountPlayers.find((p) => p.familyMemberId === selectedPlayerKey.slice(3)) ?? null
        : null;

  // ── Deck operations ──────────────────────────────────────────────────────

  const addCardToDeck = async (card: SearchCard) => {
    let resolvedCard = card;
    if (!resolvedCard.category) {
      try {
        const full: TcgCard = await fetch(`${TCGDEX_BASE}/cards/${resolvedCard.id}`).then((r) => r.json());
        resolvedCard = { ...resolvedCard, ...full };
        setAllResults((prev) => prev.map((c) => c.id === resolvedCard.id ? {
          ...c,
          category: resolvedCard.category,
          trainerType: resolvedCard.trainerType,
          isStandardLegal: calcStandardLegal({ name: resolvedCard.name, legal: full.legal, regulationMark: full.regulationMark }),
        } : c));
      } catch { /* keep card as-is */ }
    }

    const basic = isBasicEnergy(resolvedCard.name);
    const existing = deck.find((c) => c.tcgdexId === resolvedCard.id);

    if (!basic && countCopiesByName(deck, resolvedCard.name) >= MAX_COPIES) {
      setFlashCardId(resolvedCard.id);
      setTimeout(() => setFlashCardId(null), 700);
      showToast(`${MAX_COPIES} Kopier av "${resolvedCard.name}" er allerede i decket`);
      return;
    }
    if (totalCards >= MAX_DECK_CARDS) {
      showToast(`Decket er fullt — maks ${MAX_DECK_CARDS} kort`);
      return;
    }

    if (existing) {
      setDeck((prev) =>
        prev.map((c) => c.tcgdexId === resolvedCard.id ? { ...c, count: c.count + 1 } : c)
      );
    } else {
      setDeck((prev) => [
        ...prev,
        {
          tcgdexId: resolvedCard.id,
          name: resolvedCard.name,
          setId: setsLegality[getSetId(resolvedCard.set)]?.officialCode || getSetId(resolvedCard.set),
          setName: getSetName(resolvedCard.set),
          number: resolvedCard.localId || "",
          category: resolvedCard.category || "Pokemon",
          stage: resolvedCard.stage || null,
          isBasicEnergy: basic,
          isStandardLegal: resolvedCard.isStandardLegal ?? true,
          imageUrl: resolvedCard.image ? `${resolvedCard.image}/high.webp` : null,
          count: 1,
        },
      ]);
    }
  };

  const incrementCard = (tcgdexId: string) => {
    const card = deck.find((c) => c.tcgdexId === tcgdexId);
    if (!card) return;
    if (!card.isBasicEnergy && countCopiesByName(deck, card.name) >= MAX_COPIES) {
      showToast(`${MAX_COPIES} Kopier av "${card.name}" er allerede i decket`);
      return;
    }
    if (totalCards >= MAX_DECK_CARDS) return;
    setDeck((prev) =>
      prev.map((c) => c.tcgdexId === tcgdexId ? { ...c, count: c.count + 1 } : c)
    );
  };

  const decrementCard = (tcgdexId: string) => {
    setDeck((prev) =>
      prev
        .map((c) => c.tcgdexId === tcgdexId ? { ...c, count: c.count - 1 } : c)
        .filter((c) => c.count > 0)
    );
  };

  const removeCard = (tcgdexId: string) => {
    setDeck((prev) => prev.filter((c) => c.tcgdexId !== tcgdexId));
  };

  // ── Save ─────────────────────────────────────────────────────────────────

  const handleSaveClick = () => {
    if (!user) { setShowGuestModal(true); return; }
    if (!deckName.trim()) { showToast("Gi decket eit navn før du lagrer."); return; }
    if (totalCards !== 60) { setShowSaveWarningModal(true); return; }
    if (!hasBasicPokemon) { setShowBasicPokemonWarningModal(true); return; }
    doSave();
  };

  const doSave = async () => {
    setShowSaveWarningModal(false);
    setShowBasicPokemonWarningModal(false);
    if (!user) return;
    setSaving(true);
    try {
      const payload: Omit<SavedDeck, "createdAt"> = {
        deckName: deckName.trim(),
        linkedPlayerId: selectedPlayer?.playerId || null,
        linkedFamilyMemberId: selectedPlayerKey.startsWith("fm_") ? selectedPlayerKey.slice(3) : null,
        cards: deck,
        updatedAt: new Date(),
      };

      if (deckId) {
        await updateSavedDeck(user.uid, deckId, payload);
      } else {
        const newId = await createSavedDeck(user.uid, payload);
        navigate(`/deck-builder/${newId}`, { replace: true });
      }
      localStorage.removeItem(DRAFT_KEY);
      trackEvent("deck_saved", { new_deck: !deckId });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      console.error(err);
      showToast("Noe gikk galt ved lagring. Prøv igjen.");
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formatDeckList(deck));
      trackEvent("deck_exported", { logged_in: Boolean(user) });
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2000);
    } catch {
      showToast("Kunne ikke kopiere til utklippstavlen.");
    }
  };

  // ── Render ───────────────────────────────────────────────────────────────

  if (pageLoading) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.loadingCenter}>
          <FontAwesomeIcon icon={faSpinner} spin size="2x" />
        </div>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.topBar}>
        {user && (
          <button
            className={styles.backBtn}
            onClick={() => navigate("/my-decklists")}
          >
            <FontAwesomeIcon icon={faArrowLeft} /> Mine Dekklister
          </button>
        )}
        <div className={styles.topBarTitleRow}>
          <h1 className={styles.pageTitle}>
            {deckId ? "Rediger Deck" : "Nytt Deck"}
          </h1>
          <button
            className={styles.helpBtn}
            onClick={() => setShowHelpModal(true)}
          >
            <FontAwesomeIcon icon={faCircleQuestion} /> Hjelp
          </button>
        </div>
      </div>

      <div className={styles.builderGrid}>
        <SearchPanel
          tcg={tcg}
          filters={{
            searchQuery,
            setSearchQuery,
            selectedSet,
            setSelectedSet,
            formatFilter,
            setFormatFilter,
            categoryFilter,
            setCategoryFilter,
            typeFilter,
            setTypeFilter,
          }}
          search={search}
          deck={deck}
          flashCardId={flashCardId}
          onAddCard={addCardToDeck}
          onRemoveOne={decrementCard}
        />

        <DeckPanel
          deck={deck}
          deckName={deckName}
          onDeckNameChange={setDeckName}
          selectedPlayerKey={selectedPlayerKey}
          onPlayerKeyChange={setSelectedPlayerKey}
          accountPlayers={accountPlayers}
          onIncrement={incrementCard}
          onDecrement={decrementCard}
          onRemove={removeCard}
          saving={saving}
          saveSuccess={saveSuccess}
          onSave={handleSaveClick}
          copySuccess={copySuccess}
          onCopy={handleCopy}
          onImport={() => setShowImportModal(true)}
          onClear={() => setShowClearModal(true)}
        />
      </div>

      <DeckPrintView
        deck={deck}
        deckName={deckName}
        player={selectedPlayer}
        formatFilter={formatFilter}
      />

      {/* ── Dialogs ──────────────────────────────────────────────────────── */}

      {/* Only for visitors: closes by itself when the account finishes loading,
          e.g. right after coming back here from logging in */}
      {showGuestModal && !user && <GuestModal onClose={() => setShowGuestModal(false)} />}

      <ConfirmDialog
        isOpen={showClearModal}
        message="Er du sikker på at du vil tømme hele decket?"
        onConfirm={() => { setDeck([]); setShowClearModal(false); }}
        onCancel={() => setShowClearModal(false)}
      />

      <ConfirmDialog
        isOpen={showSaveWarningModal}
        message={`Dette decket er ikke turneringsgyldig (${totalCards} kort). Et gyldig deck må inneholde nøyaktig 60 kort. Vil du lagre likevel?`}
        onConfirm={() => {
          setShowSaveWarningModal(false);
          if (!hasBasicPokemon) { setShowBasicPokemonWarningModal(true); }
          else { doSave(); }
        }}
        onCancel={() => setShowSaveWarningModal(false)}
      />

      <ConfirmDialog
        isOpen={showBasicPokemonWarningModal}
        message="Decket inneholder ingen basic-Pokémon. Et gyldig deck må ha minst én basic-Pokémon. Vil du lagre likevel?"
        onConfirm={() => {
          setShowBasicPokemonWarningModal(false);
          doSave();
        }}
        onCancel={() => setShowBasicPokemonWarningModal(false)}
      />

      <ImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        tcg={tcg}
        onImported={setDeck}
      />

      {showHelpModal && <HelpModal onClose={() => setShowHelpModal(false)} />}
    </div>
  );
};

export default DeckBuilder;
