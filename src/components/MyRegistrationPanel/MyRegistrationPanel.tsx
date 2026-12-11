import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { doc, getDoc } from "firebase/firestore";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleCheck,
  faExclamationCircle,
} from "@fortawesome/free-solid-svg-icons";
import styles from "./MyRegistrationPanel.module.css";
import { database } from "../../firestoreConfig";
import { getAuthContext } from "../../context/authContext";
import { validateContact } from "../../utils/contactUtils";
import {
  DECK_LIST_EVENT_TYPES,
  getMaxPlayers,
  isCasualEvent,
  isDeckListDeadlinePassed,
  registerSinglePlayer,
} from "../../utils/eventRegistration";
import ManualSignupForm from "../ManualSignupForm/ManualSignupForm";
import type { AccountProfileState } from "../../hooks/useAccountPlayers";
import type { AccountPlayer, EventDoc, EventPlayer } from "../../types";

type Status =
  | { kind: "missingId" }
  | { kind: "active"; position: number; hasDeckList: boolean }
  | { kind: "waitlist"; position: number }
  | { kind: "none" };

interface Row {
  player: AccountPlayer;
  status: Status;
}

interface MyRegistrationPanelProps {
  eventId: string;
  /** The whole event document */
  eventData: EventDoc;
  activePlayers: EventPlayer[];
  waitListPlayers: EventPlayer[];
  accountProfile: AccountProfileState;
  readOnly: boolean;
  onWithdraw: (player: AccountPlayer) => void;
  withdrawingId: string | null;
  setPopUpMessage: (message: string) => void;
  setShowPopUpMessage: (show: boolean) => void;
}

/**
 * "Min påmelding": every player on the logged-in account (self + family),
 * their status in this event, and what they can do next — sign up, hand in
 * a deck list, or withdraw. Statuses come from the live lists in
 * EventSpecific, so the panel updates by itself.
 */
const MyRegistrationPanel = ({
  eventId,
  eventData,
  activePlayers,
  waitListPlayers,
  accountProfile,
  readOnly,
  onWithdraw,
  withdrawingId,
  setPopUpMessage,
  setShowPopUpMessage,
}: MyRegistrationPanelProps) => {
  const navigate = useNavigate();
  const { isAdmin } = getAuthContext();
  const { players, contact, loading } = accountProfile;

  const [selectedIds, setSelectedIds] = useState<string[]>([]); // ordered selection
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Closed by default for everyone, so it doesn't take up space on the page
  const [showManualForm, setShowManualForm] = useState(false);

  const isDeckEvent = DECK_LIST_EVENT_TYPES.includes(
    eventData.eventData?.typeOfEvent ?? "",
  );
  const deckDeadlinePassed = isDeckListDeadlinePassed(eventData.eventData?.eventDate);

  // Casual days don't need contact info; tournaments need email + mobile
  const contactMissing =
    !loading &&
    !isCasualEvent(eventData.eventData?.typeOfEvent) &&
    Object.keys(validateContact(contact)).length > 0;

  const getStatus = (player: AccountPlayer): Status => {
    if (player.missingPlayerId) return { kind: "missingId" };
    const activeIndex = activePlayers.findIndex((p) => p.playerId === player.playerId);
    if (activeIndex !== -1) {
      return {
        kind: "active",
        position: activeIndex + 1,
        hasDeckList: Boolean(activePlayers[activeIndex].hasDeckList),
      };
    }
    const waitIndex = waitListPlayers.findIndex((p) => p.playerId === player.playerId);
    if (waitIndex !== -1) return { kind: "waitlist", position: waitIndex + 1 };
    return { kind: "none" };
  };

  const rows: Row[] = players.map((player) => ({ player, status: getStatus(player) }));
  const registeredCount = rows.filter(
    ({ status }) => status.kind === "active" || status.kind === "waitlist",
  ).length;

  const toggleSelection = (playerId: string) =>
    setSelectedIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId],
    );

  // Someone selected may have been signed up meanwhile (e.g. by a professor)
  const selectedToSignUp = selectedIds
    .map((id) => rows.find((r) => r.player.playerId === id))
    .filter((row): row is Row => row !== undefined && row.status.kind === "none")
    .map((row) => row.player);

  const handleSignUp = async () => {
    if (selectedToSignUp.length === 0 || contactMissing) return;
    setIsSubmitting(true);
    try {
      const eventRef = doc(database, "events", eventId);
      const eventSnap = await getDoc(eventRef);
      if (!eventSnap.exists()) {
        setPopUpMessage("Eventet finnes ikke.");
        return;
      }
      const maxPlayers = getMaxPlayers(eventSnap.data().eventData);

      const messages: string[] = [];
      for (const player of selectedToSignUp) {
        const result = await registerSinglePlayer(
          eventRef,
          { ...player, ...contact },
          maxPlayers,
        );
        messages.push(result.message);
      }
      setPopUpMessage(messages.join("\n"));
      setSelectedIds([]);
    } catch (error) {
      console.error("Error joining event:", error);
      setPopUpMessage("Noe gikk galt, prøv igjen.");
    } finally {
      setIsSubmitting(false);
      setShowPopUpMessage(true);
    }
  };

  const renderStatus = (status: Status) => {
    switch (status.kind) {
      case "active":
        return <span className={`${styles.statusPill} ${styles.statusActive}`}>Påmeldt</span>;
      case "waitlist":
        return (
          <span className={`${styles.statusPill} ${styles.statusWaitlist}`}>
            Venteliste #{status.position}
          </span>
        );
      case "missingId":
        return <span className={`${styles.statusPill} ${styles.statusMuted}`}>Mangler Player ID</span>;
      default:
        return <span className={`${styles.statusPill} ${styles.statusNone}`}>Ikke påmeldt</span>;
    }
  };

  const renderDeckList = (player: AccountPlayer, status: Status) => {
    if (!isDeckEvent || status.kind !== "active") return null;
    const canSubmit = !readOnly && !deckDeadlinePassed;
    const goToDeckList = () =>
      navigate(`/event/${eventId}/deck-list-submit/${player.playerId}`);

    if (status.hasDeckList) {
      return (
        <div className={styles.deckListState}>
          <span className={styles.deckListDone}>
            <FontAwesomeIcon icon={faCircleCheck} /> Deckliste levert
          </span>
          {canSubmit && (
            <button type="button" className={styles.linkButton} onClick={goToDeckList}>
              Erstatt
            </button>
          )}
        </div>
      );
    }
    if (!canSubmit) {
      return <span className={styles.deckListMissing}>Deckliste ikke levert</span>;
    }
    return (
      <button type="button" className={styles.deckListButton} onClick={goToDeckList}>
        Lever deckliste
      </button>
    );
  };

  const renderActions = (player: AccountPlayer, status: Status) => {
    if (status.kind === "missingId") {
      return (
        <Link to="/my-profile" className={styles.profileLink}>
          Legg til Player ID i profilen
        </Link>
      );
    }
    const isRegistered = status.kind === "active" || status.kind === "waitlist";
    // Professors use their own remove button in the list instead
    const canWithdraw = isRegistered && !readOnly && !isAdmin;
    return (
      <>
        {renderDeckList(player, status)}
        {canWithdraw && (
          <button
            type="button"
            className={styles.withdrawButton}
            disabled={withdrawingId === player.playerId}
            onClick={() => onWithdraw(player)}
          >
            {withdrawingId === player.playerId ? "Melder av..." : "Meld av"}
          </button>
        )}
      </>
    );
  };

  const renderRow = ({ player, status }: Row) => {
    const selectable = status.kind === "none" && !readOnly;
    const order = selectedIds.indexOf(player.playerId) + 1;
    const isSelected = selectable && order > 0;
    const key = player.familyMemberId ?? "self";

    const badge = (() => {
      if (status.kind === "active") return status.position;
      if (status.kind === "waitlist") return `V${status.position}`;
      if (isSelected) return order;
      return "";
    })();

    const content = (
      <>
        <span
          className={`${styles.badge} ${styles[`badge_${status.kind}`] ?? ""} ${isSelected ? styles.badgeSelected : ""}`}
          title={
            status.kind === "active"
              ? `Plass ${status.position} på listen`
              : undefined
          }
        >
          {badge}
        </span>
        <span className={styles.playerInfo}>
          <span className={styles.playerName}>
            {player.firstName} {player.lastName}
            {!player.familyMemberId && <span className={styles.selfTag}>Deg</span>}
          </span>
          <span className={styles.playerMeta}>
            {player.isGuest || !player.playerId
              ? "Ingen Player ID"
              : `ID ${player.playerId}`}
            {player.birthYear && ` · Født ${player.birthYear}`}
          </span>
        </span>
        {renderStatus(status)}
      </>
    );

    if (selectable) {
      return (
        <li key={key}>
          <button
            type="button"
            className={`${styles.row} ${styles.rowSelectable} ${isSelected ? styles.rowSelected : ""}`}
            onClick={() => toggleSelection(player.playerId)}
            aria-pressed={isSelected}
          >
            <span className={styles.rowMain}>{content}</span>
            <span className={styles.selectHint}>
              {isSelected ? "Valgt" : "Trykk for å velge"}
            </span>
          </button>
        </li>
      );
    }

    return (
      <li key={key} className={`${styles.row} ${styles[`row_${status.kind}`] ?? ""}`}>
        <span className={styles.rowMain}>{content}</span>
        <span className={styles.rowActions}>{renderActions(player, status)}</span>
      </li>
    );
  };

  const hasUnregistered = rows.some(({ status }) => status.kind === "none");

  return (
    <section className={styles.panel} aria-labelledby="my-registration-heading">
      <header className={styles.panelHeader}>
        <h2 id="my-registration-heading" className={styles.panelTitle}>
          Min påmelding
        </h2>
        {!loading && (
          <p className={styles.panelSummary}>
            {registeredCount === 0
              ? "Ingen fra kontoen din er påmeldt ennå."
              : `${registeredCount} av ${players.length} fra kontoen din er påmeldt.`}
          </p>
        )}
      </header>

      {loading ? (
        <ul className={styles.list}>
          <li className={styles.skeletonRow} />
        </ul>
      ) : (
        <ul className={styles.list}>{rows.map(renderRow)}</ul>
      )}

      {isDeckEvent && !readOnly && !deckDeadlinePassed && (
        <p className={styles.deckListInfo}>
          Dette eventet krever deckliste for aktive spillere. Den må leveres før
          eventet starter.
        </p>
      )}

      {!readOnly && hasUnregistered && (
        <>
          {contactMissing && (
            <div className={styles.contactMissingBanner}>
              <FontAwesomeIcon icon={faExclamationCircle} />
              <p>
                Vi trenger både e-post og mobilnummer for påmelding.{" "}
                <Link to="/my-profile" className={styles.contactMissingLink}>
                  Oppdater profilen din
                </Link>{" "}
                og kom tilbake hit.
              </p>
            </div>
          )}
          <button
            type="button"
            className={styles.signUpButton}
            onClick={handleSignUp}
            disabled={selectedToSignUp.length === 0 || isSubmitting || contactMissing}
          >
            {isSubmitting
              ? "Melder på..."
              : selectedToSignUp.length === 0
                ? "Velg hvem som skal meldes på"
                : `Meld på ${selectedToSignUp.length} valgt${selectedToSignUp.length === 1 ? "" : "e"}`}
          </button>
        </>
      )}

      {!readOnly && (
        <div className={styles.otherSection}>
          <button
            type="button"
            className={styles.otherToggle}
            onClick={() => setShowManualForm((prev) => !prev)}
            aria-expanded={showManualForm}
          >
            {showManualForm ? "Lukk" : "+ Meld på noen andre"}
          </button>
          {showManualForm && (
            <ManualSignupForm
              eventId={eventId}
              eventData={eventData}
              setPopUpMessage={setPopUpMessage}
              setShowPopUpMessage={setShowPopUpMessage}
              embedded
            />
          )}
        </div>
      )}
    </section>
  );
};

export default MyRegistrationPanel;
