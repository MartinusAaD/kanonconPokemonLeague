import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleInfo,
  faMagnifyingGlass,
  faSpinner,
} from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckBuilder.module.css";
import SetPicker from "./SetPicker";
import { ENERGY_TYPES } from "../../../config/deckConfig";
import { getSetId, getSetName, padCardNumber } from "../../../utils/tcgdexUtils";
import type { CSSProperties } from "react";
import type { CategoryFilter, FormatFilter, useCardSearch } from "../../../hooks/useCardSearch";
import type { TcgSetsState } from "../useTcgSets";
import type { DeckCard, SearchCard } from "../../../types";

const CARD_BACK_URL = "https://images.pokemontcg.io/back.png";

/** Categories that have no Pokémon type to filter on */
const TYPELESS_CATEGORIES = ["Trainer", "Item", "Supporter", "Stadium", "Tool", "SpecialEnergy"];

export interface SearchFilters {
  searchQuery: string;
  setSearchQuery: (value: string) => void;
  selectedSet: string;
  setSelectedSet: (setId: string) => void;
  formatFilter: FormatFilter;
  setFormatFilter: (value: FormatFilter) => void;
  categoryFilter: CategoryFilter;
  setCategoryFilter: (value: CategoryFilter) => void;
  typeFilter: string | null;
  setTypeFilter: (value: string | null) => void;
}

interface SearchPanelProps {
  tcg: TcgSetsState;
  filters: SearchFilters;
  search: ReturnType<typeof useCardSearch>;
  deck: DeckCard[];
  /** Card that just hit the copy limit (flashes red) */
  flashCardId: string | null;
  onAddCard: (card: SearchCard) => void;
  onRemoveOne: (cardId: string) => void;
}

/** Left side of the Deck Builder: search, filters and the card results */
const SearchPanel = ({
  tcg,
  filters,
  search,
  deck,
  flashCardId,
  onAddCard,
  onRemoveOne,
}: SearchPanelProps) => {
  const {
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
  } = filters;
  const {
    allResults,
    isSearching,
    hasSearched,
    currentPage,
    setCurrentPage,
    filteredResults,
    pageResults,
    totalPages,
  } = search;
  const { setsLegality } = tcg;

  return (
    <div className={styles.searchPanel}>
      <div className={styles.searchControls}>
        <div className={styles.searchInputWrapper}>
          <FontAwesomeIcon
            icon={faMagnifyingGlass}
            className={styles.searchIcon}
          />
          <input
            className={styles.searchInput}
            type="text"
            placeholder="Søk etter kort…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <SetPicker
          tcg={tcg}
          selectedSet={selectedSet}
          onSelectSet={(setId) => {
            setSelectedSet(setId);
            setCurrentPage(1);
          }}
        />
        <div className={styles.searchInputRow}>
          <div className={styles.formatToggle}>
            {(["standard", "expanded"] as const).map((f) => (
              <button
                key={f}
                className={[styles.formatToggleBtn, formatFilter === f ? styles.formatToggleBtnActive : ""].join(" ")}
                onClick={() => setFormatFilter(f)}
              >
                {f === "standard" ? "Standard" : "Expanded"}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.filterSelects}>
          <select
            className={styles.filterSelect}
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value as CategoryFilter);
              if (e.target.value !== "Pokemon") setTypeFilter(null);
              setCurrentPage(1);
            }}
          >
            <option value="all">Alle kort</option>
            <optgroup label="Pokémon">
              <option value="Pokemon">Alle Pokémon</option>
            </optgroup>
            <optgroup label="Trainer">
              <option value="Trainer">Alle Trainere</option>
              <option value="Item">Item</option>
              <option value="Supporter">Supporter</option>
              <option value="Stadium">Stadium</option>
              <option value="Tool">Pokémon Tool</option>
            </optgroup>
            <optgroup label="Energy">
              <option value="Energy">Alle Energy</option>
              <option value="SpecialEnergy">Special Energy</option>
            </optgroup>
          </select>
          <select
            className={styles.filterSelect}
            value={typeFilter || ""}
            disabled={TYPELESS_CATEGORIES.includes(categoryFilter)}
            onChange={(e) => {
              setTypeFilter(e.target.value || null);
              setCurrentPage(1);
            }}
          >
            <option value="">Alle typer</option>
            {ENERGY_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      <p className={styles.legalityNotice}>
        <FontAwesomeIcon icon={faCircleInfo} />
        {" "}Lovlighetsdata kan være ufullstendig. Kort legges til på eget ansvar.
      </p>

      {isSearching ? (
        <div className={styles.searchStatus}>
          <FontAwesomeIcon icon={faSpinner} spin /> Søker…
        </div>
      ) : !hasSearched ? (
        <div className={styles.searchStatus}>
          Søk etter kortnavn eller velg et sett for å vise kort.
        </div>
      ) : filteredResults.length === 0 ? (
        <div className={styles.searchStatus}>
          {selectedSet && allResults.length > 0 ? (
            <>
              Dette settet har ingen {formatFilter === "standard" ? "Standard" : "Expanded"}-lovlige kort.{" "}
              <button
                className={styles.inlineTextBtn}
                onClick={() => setFormatFilter(formatFilter === "standard" ? "expanded" : "standard")}
              >
                Bytt til {formatFilter === "standard" ? "Expanded" : "Standard"}
              </button>
            </>
          ) : (
            <>
              Ingen kort funnet.{" "}
              <button
                className={styles.inlineTextBtn}
                onClick={() => {
                  setFormatFilter("standard");
                  setCategoryFilter("all");
                  setTypeFilter(null);
                  setCurrentPage(1);
                }}
              >
                Nullstill filtre
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className={styles.cardGrid}>
            {pageResults.map((card, i) => {
              const count = deck.find((c) => c.tcgdexId === card.id)?.count || 0;
              return (
                <div
                  key={card.id}
                  style={{ "--i": i } as CSSProperties}
                  className={[
                    styles.cardResult,
                    !card.isStandardLegal ? styles.cardResultIllegal : "",
                    flashCardId === card.id ? styles.cardResultFlash : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  title={
                    card.isStandardLegal
                      ? card.name
                      : `${card.name} — ikke Standard-lovlig`
                  }
                >
                  <div
                    className={`${styles.cardHalf} ${styles.cardHalfLeft}`}
                    onClick={() => count > 0 && onRemoveOne(card.id)}
                    title="Fjern én"
                  />
                  <div
                    className={`${styles.cardHalf} ${styles.cardHalfRight}`}
                    onClick={() => onAddCard(card)}
                    title="Legg til"
                  />
                  <div className={styles.cardImageWrapper}>
                    {card.image ? (
                      <img
                        src={`${card.image}/high.webp`}
                        alt={card.name}
                        className={styles.cardImage}
                        loading="lazy"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (img.src.includes("/high.webp")) {
                            img.src = `${card.image}/low.webp`;
                          } else {
                            img.style.display = "none";
                          }
                        }}
                      />
                    ) : (
                      <img
                        src={CARD_BACK_URL}
                        alt="Card back"
                        className={styles.cardImage}
                      />
                    )}
                    {!card.isStandardLegal && (
                      <div className={styles.illegalOverlay}>
                        Not Standard Legal
                      </div>
                    )}
                  </div>
                  {count > 0 && (
                    <div className={styles.cardCountBadge}>{count}</div>
                  )}
                  <div className={styles.cardInfo}>
                    <p className={styles.cardName}>{card.name}</p>
                    <p className={styles.cardMeta}>
                      {setsLegality[getSetId(card.set)]?.officialCode || getSetName(card.set)} · {padCardNumber(card.localId ?? "")}{card.regulationMark ? ` · ${card.regulationMark}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className={styles.pagination}>
              <button
                className={styles.pageBtn}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
              >
                ←
              </button>
              <span className={styles.pageInfo}>
                Side {currentPage} / {totalPages}
              </span>
              <button
                className={styles.pageBtn}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
              >
                →
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default SearchPanel;
