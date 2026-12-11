import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCheck } from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckListSubmit.module.css";
import type { AccountPlayer, DeckListSubmission } from "../../../types";

/** An account player and where they stand in this event */
export type LinkedPlayer = AccountPlayer &
  (
    | { status: "active"; attendanceDocId: string; deckList: DeckListSubmission | null }
    | { status: "waitlisted" | "not_registered" }
  );

interface PlayerPickerProps {
  players: LinkedPlayer[];
  onSelect: (player: LinkedPlayer) => void;
}

/** The account's players; only active ones can hand in a deck list */
const PlayerPicker = ({ players, onSelect }: PlayerPickerProps) => (
  <>
    <p className={styles.pickerHint}>
      Velg hvilken spiller du vil levere deckliste for:
    </p>
    <div className={styles.pickerGrid}>
      {players.map((p) => {
        const cardClass = [
          styles.playerCard,
          p.status === "active" ? styles.playerCardActive : "",
          p.status === "waitlisted" ? styles.playerCardWaitlisted : "",
          p.status === "not_registered" ? styles.playerCardNotRegistered : "",
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <button
            key={p.playerId}
            className={cardClass}
            onClick={() => onSelect(p)}
            disabled={p.status !== "active"}
          >
            <div className={styles.playerCardInfo}>
              <span className={styles.playerCardName}>
                {p.firstName} {p.lastName}
              </span>
              <span className={styles.playerCardId}>#{p.playerId}</span>
            </div>
            <div className={styles.playerCardMeta}>
              {p.status === "active" && (
                <>
                  <span className={`${styles.statusBadge} ${styles.statusBadgeActive}`}>
                    Aktiv deltaker
                  </span>
                  {p.deckList && (
                    <span className={styles.decklistBadge}>
                      <FontAwesomeIcon icon={faCheck} /> deckliste innlevert
                    </span>
                  )}
                </>
              )}
              {p.status === "waitlisted" && (
                <span className={`${styles.statusBadge} ${styles.statusBadgeWaitlisted}`}>
                  På venteliste
                </span>
              )}
              {p.status === "not_registered" && (
                <span className={`${styles.statusBadge} ${styles.statusBadgeNotRegistered}`}>
                  Ikke påmeldt
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  </>
);

export default PlayerPicker;
