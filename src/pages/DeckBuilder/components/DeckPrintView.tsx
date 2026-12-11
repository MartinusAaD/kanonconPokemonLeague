import styles from "../DeckBuilder.module.css";
import { padCardNumber } from "../../../utils/tcgdexUtils";
import { groupDeckSections } from "../deckSections";
import type { FormatFilter } from "../../../hooks/useCardSearch";
import type { AccountPlayer, DeckCard } from "../../../types";

interface DeckPrintViewProps {
  deck: DeckCard[];
  deckName: string;
  player: AccountPlayer | null;
  formatFilter: FormatFilter;
}

/** Hidden on screen; this is what "Skriv ut" prints */
const DeckPrintView = ({ deck, deckName, player, formatFilter }: DeckPrintViewProps) => {
  const totalCards = deck.reduce((s, c) => s + c.count, 0);
  return (
    <div className={styles.printOnly}>
      <div className={styles.printHeader}>
        <div className={styles.printHeaderMain}>
          <h1 className={styles.printDeckName}>{deckName || "Unnamed Deck"}</h1>
          {player && (
            <p className={styles.printPlayerName}>
              {player.firstName} {player.lastName}
            </p>
          )}
        </div>
        <div className={styles.printHeaderMeta}>
          <span className={[styles.printTotalBadge, totalCards === 60 ? styles.printTotalBadgeValid : styles.printTotalBadgeInvalid].join(" ")}>
            {totalCards} / 60 kort
          </span>
          <span className={styles.printFormat}>
            {formatFilter === "standard" ? "Standard" : "Expanded"}
          </span>
        </div>
      </div>

      <div className={styles.printSections}>
        {groupDeckSections(deck).map((section) => {
          if (section.cards.length === 0) return null;
          return (
            <div key={section.key} className={styles.printSection}>
              <div className={styles.printSectionHeader}>
                <span className={styles.printSectionLabel}>{section.label}</span>
                <span className={styles.printSectionCount}>{section.total}</span>
              </div>
              <ul className={styles.printCardList}>
                {section.cards.map((c) => (
                  <li key={c.tcgdexId} className={styles.printCardRow}>
                    <span className={styles.printCardCount}>{c.count}</span>
                    <span className={styles.printCardName}>{c.name}</span>
                    <span className={styles.printCardMeta}>{c.setId} {padCardNumber(c.number)}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      <div className={styles.printFooter}>
        <span>Kanoncon Pokemon League</span>
        <span>{new Date().toLocaleDateString("nb-NO")}</span>
      </div>
    </div>
  );
};

export default DeckPrintView;
