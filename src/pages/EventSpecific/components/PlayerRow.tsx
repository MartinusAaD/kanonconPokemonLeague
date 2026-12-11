import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import styles from "../EventSpecific.module.css";
import type { ReactNode, Ref } from "react";
import type { EventPlayer } from "../../../types";

interface PlayerRowProps {
  player: EventPlayer;
  position: number;
  className?: string;
  rowRef?: Ref<HTMLLIElement>;
  showFullName: boolean;
  isOwn?: boolean;
  extra?: ReactNode;
  actions?: ReactNode;
}

/**
 * One player in the active / waitlist / removed lists. Guests only see the
 * first name + last initial; `actions` holds withdraw / professor buttons.
 */
const PlayerRow = ({
  player,
  position,
  className,
  rowRef,
  showFullName,
  isOwn,
  extra,
  actions,
}: PlayerRowProps) => (
  <li ref={rowRef} className={className}>
    <div className={styles.playerCardContent}>
      <div className={styles.positionBadge}>{position}</div>
      <div className={styles.playerInfo}>
        <p className={styles.playerName}>
          {showFullName
            ? `${player.firstName} ${player.lastName}`
            : `${player.firstName} ${player.lastName?.charAt(0) ?? ""}.`}
          {player.claimedByUid && (
            <FontAwesomeIcon
              icon={faCircleCheck}
              className={styles.verifiedBadge}
              title="Verifisert konto"
            />
          )}
          {isOwn && <span className={styles.ownTag}>Din konto</span>}
        </p>
        {showFullName && (
          <div className={styles.playerInfoContainer}>
            <p className={styles.playerInfoId}>
              {player.isGuest ? "Uten Player ID" : player.playerId}
            </p>
            <p className={styles.playerInfoDash}> - </p>
            <p className={styles.playerInfoBirthYear}>{player.birthYear}</p>
          </div>
        )}
        {extra}
      </div>
    </div>
    {actions}
  </li>
);

export default PlayerRow;
