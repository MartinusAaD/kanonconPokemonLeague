import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner } from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckListSubmit.module.css";
import { validateDeck } from "../../../utils/deckValidation";
import { toDate } from "../../../utils/time";
import type { SavedDeckWithId } from "../../../services/savedDecks";

interface BuilderDeckPickerProps {
  loading: boolean;
  decks: SavedDeckWithId[];
  onSelect: (deck: SavedDeckWithId) => void;
}

const countCategory = (deck: SavedDeckWithId, category: string) =>
  (deck.cards || []).filter((c) => c.category === category).reduce((s, c) => s + c.count, 0);

/** Pick one of your saved Deck Builder decks, with a quick validity check */
const BuilderDeckPicker = ({ loading, decks, onSelect }: BuilderDeckPickerProps) => {
  if (loading) {
    return (
      <p className={styles.hint}>
        <FontAwesomeIcon icon={faSpinner} spin /> Laster decklister…
      </p>
    );
  }

  if (decks.length === 0) {
    return (
      <p className={styles.hint}>
        Du har ingen lagrede decklister.{" "}
        <a href="/deck-builder/new" className={styles.profileLink}>
          Lag en i Deck Builder.
        </a>
      </p>
    );
  }

  return (
    <>
      <p className={styles.hint}>Velg deckliste fra builder:</p>
      <div className={styles.builderDeckList}>
        {decks.map((deck) => {
          const { totalCards: total, hasIllegalCards: hasIllegal, hasBasicPokemon: hasBasic } =
            validateDeck(deck.cards || []);
          const isHardInvalid = total !== 60 || !hasBasic;
          const hasPotentialIssues = !isHardInvalid && hasIllegal;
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
              onClick={() => onSelect(deck)}
            >
              <div className={styles.builderDeckHeader}>
                <span className={styles.builderDeckName}>{deck.deckName}</span>
                {updatedAt && (
                  <span className={styles.builderDeckDate}>
                    {updatedAt.toLocaleDateString("nb-NO", { day: "2-digit", month: "2-digit", year: "numeric" })}
                  </span>
                )}
              </div>
              <div className={styles.builderDeckBreakdown}>
                <span className={`${styles.builderDeckStat} ${styles.builderDeckStatPokemon}`}>Pokémon: {countCategory(deck, "Pokemon")}</span>
                <span className={`${styles.builderDeckStat} ${styles.builderDeckStatTrainer}`}>Trainer: {countCategory(deck, "Trainer")}</span>
                <span className={`${styles.builderDeckStat} ${styles.builderDeckStatEnergy}`}>Energi: {countCategory(deck, "Energy")}</span>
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
  );
};

export default BuilderDeckPicker;
