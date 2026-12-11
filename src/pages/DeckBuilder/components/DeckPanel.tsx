import { useEffect, useRef, useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCheck,
  faCopy,
  faFileImport,
  faFloppyDisk,
  faMinus,
  faPlus,
  faPrint,
  faSpinner,
  faTrash,
  faTriangleExclamation,
} from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckBuilder.module.css";
import { MAX_COPIES } from "../../../config/deckConfig";
import { padCardNumber } from "../../../utils/tcgdexUtils";
import { validateDeck } from "../../../utils/deckValidation";
import { countCopiesByName, groupDeckSections } from "../deckSections";
import type { AccountPlayer, DeckCard } from "../../../types";

interface DeckPanelProps {
  deck: DeckCard[];
  deckName: string;
  onDeckNameChange: (name: string) => void;
  /** "" = no player, "main" = account holder, "fm_<id>" = family member */
  selectedPlayerKey: string;
  onPlayerKeyChange: (key: string) => void;
  accountPlayers: AccountPlayer[];
  onIncrement: (tcgdexId: string) => void;
  onDecrement: (tcgdexId: string) => void;
  onRemove: (tcgdexId: string) => void;
  saving: boolean;
  saveSuccess: boolean;
  onSave: () => void;
  copySuccess: boolean;
  onCopy: () => void;
  onImport: () => void;
  onClear: () => void;
}

/** Right side of the Deck Builder: the deck list and its actions */
const DeckPanel = ({
  deck,
  deckName,
  onDeckNameChange,
  selectedPlayerKey,
  onPlayerKeyChange,
  accountPlayers,
  onIncrement,
  onDecrement,
  onRemove,
  saving,
  saveSuccess,
  onSave,
  copySuccess,
  onCopy,
  onImport,
  onClear,
}: DeckPanelProps) => {
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const deckPanelRef = useRef<HTMLDivElement>(null);
  const { totalCards, hasIllegalCards, hasBasicPokemon } = validateDeck(deck);

  // On phones the panel sits above the results: when it grows or shrinks,
  // scroll by the same amount so the card you're looking at stays put
  useEffect(() => {
    const panel = deckPanelRef.current;
    if (!panel) return;
    let prevHeight = panel.offsetHeight;
    const observer = new ResizeObserver(() => {
      if (window.innerWidth > 900) { prevHeight = panel.offsetHeight; return; }
      const newHeight = panel.offsetHeight;
      const diff = newHeight - prevHeight;
      prevHeight = newHeight;
      if (diff !== 0) window.scrollBy({ top: diff, behavior: "instant" });
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, []);

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className={styles.deckPanel} ref={deckPanelRef}>
      <div className={styles.deckHeader}>
        <input
          className={styles.deckNameInput}
          type="text"
          value={deckName}
          onChange={(e) => onDeckNameChange(e.target.value)}
          placeholder="Decknavn…"
        />
        <select
          className={styles.playerSelect}
          value={selectedPlayerKey}
          onChange={(e) => onPlayerKeyChange(e.target.value)}
        >
          <option value="">— Ingen spiller —</option>
          {accountPlayers.map((p) => (
            <option
              key={p.familyMemberId || "main"}
              value={p.familyMemberId ? `fm_${p.familyMemberId}` : "main"}
            >
              {p.firstName} {p.lastName} (#{p.playerId})
            </option>
          ))}
        </select>
        <div
          className={[
            styles.deckCounter,
            totalCards === 60 ? styles.deckCounterGreen : styles.deckCounterRed,
          ].join(" ")}
        >
          {totalCards} / 60
        </div>
        {hasIllegalCards && (
          <div className={styles.illegalBanner}>
            <FontAwesomeIcon icon={faTriangleExclamation} />
            {" "}Dette decket inneholder kort som kanskje ikke er Standard-lovlige.
          </div>
        )}
        {!hasBasicPokemon && (
          <div className={styles.illegalBanner}>
            <FontAwesomeIcon icon={faTriangleExclamation} />
            {" "}Decket inneholder ingen basic-Pokémon.
          </div>
        )}
      </div>

      <div className={styles.deckContent}>
        {deck.length === 0 ? (
          <p className={styles.deckEmpty}>
            Klikk på et kort i søket for å legge det til.
          </p>
        ) : (
          groupDeckSections(deck).map((section) => {
            if (section.cards.length === 0) return null;
            const isCollapsed = !!collapsedSections[section.key];
            return (
              <div key={section.key} className={styles.deckSection}>
                <button
                  className={[
                    styles.deckSectionHeader,
                    styles[`deckSectionHeader${section.key}`],
                  ].join(" ")}
                  onClick={() => toggleSection(section.key)}
                >
                  <span className={styles.deckSectionLabel}>
                    {section.label}
                  </span>
                  <span className={styles.deckSectionCount}>
                    {section.total}
                  </span>
                  <span className={styles.deckSectionChevron}>
                    {isCollapsed ? "▼" : "▲"}
                  </span>
                </button>
                {!isCollapsed && (
                  <ul className={styles.deckCardList}>
                    {section.cards.map((card) => {
                      const overLimit =
                        !card.isBasicEnergy && countCopiesByName(deck, card.name) > MAX_COPIES;
                      return (
                        <li key={card.tcgdexId} className={styles.deckCardRow}>
                          <span className={styles.deckCardCount}>
                            {card.count}
                          </span>
                          <div className={styles.deckCardInfo}>
                            <span
                              className={[
                                styles.deckCardName,
                                !card.isStandardLegal ? styles.deckCardIllegal : "",
                              ]
                                .filter(Boolean)
                                .join(" ")}
                            >
                              {card.name}
                            </span>
                            <span className={styles.deckCardMeta}>
                              {card.setId} {padCardNumber(card.number)}
                            </span>
                            {overLimit && (
                              <span className={styles.deckCardViolation}>
                                Maks {MAX_COPIES} kopier tillatt
                              </span>
                            )}
                          </div>
                          <div className={styles.deckCardActions}>
                            <button
                              className={styles.deckCardBtn}
                              onClick={() => onDecrement(card.tcgdexId)}
                              title="Fjern én"
                            >
                              <FontAwesomeIcon icon={faMinus} />
                            </button>
                            <button
                              className={styles.deckCardBtn}
                              onClick={() => onIncrement(card.tcgdexId)}
                              title="Legg til én"
                            >
                              <FontAwesomeIcon icon={faPlus} />
                            </button>
                            <button
                              className={`${styles.deckCardBtn} ${styles.deckCardBtnRemove}`}
                              onClick={() => onRemove(card.tcgdexId)}
                              title="Fjern kort"
                            >
                              <FontAwesomeIcon icon={faTrash} />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className={styles.deckActions}>
        <button
          className={[
            styles.actionBtn,
            styles.actionBtnPrimary,
            styles.actionBtnFull,
            saveSuccess ? styles.actionBtnSuccess : "",
          ]
            .filter(Boolean)
            .join(" ")}
          onClick={onSave}
          disabled={saving}
        >
          {saving ? (
            <><FontAwesomeIcon icon={faSpinner} spin /> Lagrer…</>
          ) : saveSuccess ? (
            <><FontAwesomeIcon icon={faCheck} /> Lagret!</>
          ) : (
            <><FontAwesomeIcon icon={faFloppyDisk} /> Lagre</>
          )}
        </button>
        <div className={styles.deckActionsSub}>
          <button
            className={[
              styles.actionBtn,
              copySuccess ? styles.actionBtnSuccess : "",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={onCopy}
            disabled={deck.length === 0}
          >
            {copySuccess ? (
              <><FontAwesomeIcon icon={faCheck} /> Kopiert!</>
            ) : (
              <><FontAwesomeIcon icon={faCopy} /> Kopier</>
            )}
          </button>
          <button
            className={styles.actionBtn}
            onClick={onImport}
          >
            <FontAwesomeIcon icon={faFileImport} /> Importer
          </button>
          <button
            className={styles.actionBtn}
            onClick={() => window.print()}
            disabled={deck.length === 0}
          >
            <FontAwesomeIcon icon={faPrint} /> Skriv ut
          </button>
          <button
            className={`${styles.actionBtn} ${styles.actionBtnDanger}`}
            onClick={onClear}
            disabled={deck.length === 0}
          >
            <FontAwesomeIcon icon={faTrash} /> Tøm deck
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeckPanel;
