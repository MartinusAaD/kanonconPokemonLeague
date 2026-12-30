import { useEffect, useState, useRef, useCallback } from "react";
import styles from "./EventSpecific.module.css";
import { useParams } from "react-router-dom";
import ManualSignupForm from "../../components/ManualSignupForm/ManualSignupForm";
import MyRegistrationPanel from "../../components/MyRegistrationPanel/MyRegistrationPanel";
import Button from "../../components/Button/Button";
import DeleteButton from "../../components/DeleteButton/DeleteButton";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowUp, faArrowDown } from "@fortawesome/free-solid-svg-icons";
import EditButton from "../../components/EditButton/EditButton";
import { useAuthContext } from "../../context/authContext";
import PopUpMessage from "../../components/PopUpMessage/PopUpMessage";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog";
import LoadingTimeout from "../../components/LoadingTimeout/LoadingTimeout";
import { useAccountProfile } from "../../hooks/useAccountPlayers";
import { withdrawFromEvent } from "../../services/withdrawals";
import EventDescription from "../../components/EventDescription/EventDescription";
import {
  accountGuestId,
  getMaxPlayers,
  isCasualEvent,
} from "../../services/eventRegistration";
import {
  daysUntilPurge,
  isEventDeleted,
  restoreEvent,
} from "../../services/eventDeletion";
import { getErrorMessage } from "../../utils/errors";
import { movePlayerBetweenLists, subscribeEvent } from "../../services/events";
import { useEventPlayerLists } from "./useEventPlayerLists";
import { eventTimeInfo, eventTypeName, formatEventDate } from "./eventFormat";
import PlayerRow from "./components/PlayerRow";
import EventSkeleton from "./components/EventSkeleton";
import ProfessorBar from "./components/ProfessorBar";
import type { ReactNode } from "react";
import type { AccountPlayer, EventPlayer, EventWithId } from "../../types";

interface ConfirmState {
  isOpen: boolean;
  message: string;
  onConfirm: (() => void) | null;
}

const LOADING_TIMEOUT_MS = 10000;

const EventSpecific = () => {
  // The route always has an :id
  const { id = "" } = useParams();
  const [eventData, setEventData] = useState<EventWithId | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const { activePlayers, waitListPlayers, removedPlayers, playersLoading } =
    useEventPlayerLists(id);
  const [fullEventMessage, setFullEventMessage] = useState<string | null>(null);
  const [showPopUpMessage, setShowPopUpMessage] = useState(false);
  const [popUpMessage, setPopUpMessage] = useState("");
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmState>({
    isOpen: false,
    message: "",
    onConfirm: null,
  });

  const { user, isAdmin, loading } = useAuthContext();
  // Players on this account (self + family) — the ones the user may withdraw
  const loadedAccountProfile = useAccountProfile(user);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  // Casual days: signing up just shows who's coming; the limit is optional
  const isCasual = isCasualEvent(eventData?.eventData?.typeOfEvent);
  const maxPlayers = getMaxPlayers(eventData?.eventData);
  const hasLimit = maxPlayers !== Infinity;
  const isDeleted = isEventDeleted(eventData);
  // Sign-up closes when the event day is over
  const isEventActive = (() => {
    if (!eventData?.eventData?.eventDate) return true; // while loading
    const eventDate = new Date(eventData.eventData.eventDate);
    const today = new Date();
    eventDate.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    return eventDate >= today;
  })();

  // On casual days, account members without a Player ID can sign up too,
  // under a fixed guest ID for this account
  const accountProfile =
    isCasual && user
      ? {
          ...loadedAccountProfile,
          players: loadedAccountProfile.players.map((p) =>
            p.missingPlayerId
              ? {
                  ...p,
                  playerId: accountGuestId(user.uid, p.familyMemberId),
                  missingPlayerId: false,
                  isGuest: true,
                }
              : p,
          ),
        }
      : loadedAccountProfile;
  const ownPlayerIds = new Set(
    accountProfile.players.filter((p) => p.playerId).map((p) => p.playerId),
  );

  // Intersection Observer for scroll animations
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add(styles.playerVisible);
          }
        });
      },
      {
        threshold: 0.1,
        rootMargin: "0px 0px -50px 0px",
      },
    );

    return () => {
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
    };
  }, []);

  const playerRef = useCallback((node: HTMLLIElement | null) => {
    if (node && observerRef.current) {
      observerRef.current.observe(node);
      // Check if element is already in viewport and trigger animation
      const rect = node.getBoundingClientRect();
      const isInViewport = rect.top < window.innerHeight && rect.bottom > 0;
      if (isInViewport) {
        node.classList.add(styles.playerVisible);
      }
    }
  }, []);

  // Realtime listener for event metadata
  useEffect(() => {
    if (!id) return;
    const unsub = subscribeEvent(
      id,
      (event) => {
        if (event) setEventData(event);
        setDataLoading(false);
      },
      (err) => {
        console.error("Snapshot error for event:", err);
        setDataLoading(false);
      }
    );
    return () => unsub();
  }, [id]);

  // Mobile connections can stall without Firestore ever reporting an error,
  // so stop showing the skeleton forever and offer a retry instead.
  useEffect(() => {
    if (!dataLoading && !playersLoading) return;
    const timeout = setTimeout(() => setLoadingTimedOut(true), LOADING_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [dataLoading, playersLoading]);

  const closeConfirmDialog = () =>
    setConfirmDialog({ isOpen: false, message: "", onConfirm: null });

  // Handle moving from waitlist to active
  const handleMoveToActive = async (playerId: string) => {
    if (!eventData) return;

    if (activePlayers.length >= maxPlayers) {
      setFullEventMessage(playerId);
      setTimeout(() => setFullEventMessage(null), 2500);
      return;
    }

    try {
      await movePlayerBetweenLists(id, playerId, "waitListedPlayers", "activePlayersList");
    } catch (error) {
      console.error("Error moving player from waitlist to active:", error);
    }
  };

  // Handle moving from active to waitlist
  const handleMoveToWaitlist = async (playerId: string) => {
    if (!eventData) return;

    try {
      await movePlayerBetweenLists(id, playerId, "activePlayersList", "waitListedPlayers");
    } catch (error) {
      console.error("Error moving player from active to waitlist:", error);
    }
  };

  // ── Withdrawing yourself / a family member ──────────────────────────────
  const isClosed = !isEventActive || isDeleted;

  // Professors use their own remove button instead
  const canWithdraw = (player: EventPlayer) =>
    Boolean(user) && !isAdmin && !isClosed && ownPlayerIds.has(player.playerId);

  const handleWithdraw = async (player: EventPlayer | AccountPlayer) => {
    if (!id) return;
    closeConfirmDialog();
    setWithdrawingId(player.playerId);
    try {
      await withdrawFromEvent(id, player.playerId);
      setPopUpMessage(`${player.firstName} ${player.lastName} er meldt av eventet.`);
    } catch (error) {
      setPopUpMessage(getErrorMessage(error));
    } finally {
      setWithdrawingId(null);
      setShowPopUpMessage(true);
    }
  };

  // Used by both "Min påmelding" and the small button in the lists
  const requestWithdraw = (player: EventPlayer | AccountPlayer) =>
    setConfirmDialog({
      isOpen: true,
      message: `Vil du melde ${player.firstName} ${player.lastName} av dette eventet?`,
      onConfirm: () => handleWithdraw(player),
    });

  const renderWithdrawButton = (player: EventPlayer) =>
    canWithdraw(player) && (
      <button
        type="button"
        className={styles.withdrawButtonQuiet}
        disabled={withdrawingId === player.playerId}
        onClick={() => requestWithdraw(player)}
      >
        {withdrawingId === player.playerId ? "Melder av..." : "Meld av"}
      </button>
    );

  const renderProfessorButtons = (
    player: EventPlayer,
    { moveButton, moveToRemoved }: { moveButton?: ReactNode; moveToRemoved: boolean },
  ) => (
    <div className={styles.buttonContainer}>
      {moveButton}
      {/* Guests have no player profile to edit */}
      {!player.isGuest && <EditButton id={player.playerId} documentType={"PLAYER"} />}
      <DeleteButton
        collectionName={"events"}
        id={id}
        playerData={player.playerId}
        playerName={`${player.firstName} ${player.lastName}`}
        isDocument={false}
        moveToRemoved={moveToRemoved}
      />
    </div>
  );

  if (loading) return null;

  if (dataLoading || playersLoading) {
    if (loadingTimedOut) {
      return (
        <div className={styles.eventWrapper}>
          <div className={styles.eventContainer}>
            <LoadingTimeout />
          </div>
        </div>
      );
    }
    return <EventSkeleton />;
  }

  const timeInfo = eventTimeInfo(eventData?.eventData);

  return (
    <div className={styles.eventWrapper}>
      <div className={styles.eventContainer}>
        <h1 className={`${styles.header} ${styles.fadeIn}`}>
          {isClosed ? "Påmelding er stengt" : "Event Påmelding"}
        </h1>

        {eventData && (!isDeleted || isAdmin) ? (
          <>
            {isDeleted && (
              <div className={styles.deletedBanner}>
                <p>
                  Dette eventet er slettet og fjernes permanent om{" "}
                  {daysUntilPurge(eventData)}{" "}
                  {daysUntilPurge(eventData) === 1 ? "dag" : "dager"}.
                </p>
                <Button
                  className={styles.restoreButton}
                  onClick={() =>
                    restoreEvent(id).catch((err) =>
                      console.error("Could not restore event:", err),
                    )
                  }
                >
                  Gjenopprett
                </Button>
              </div>
            )}

            {/* ── 1. Event info ── */}
            <div className={`${styles.eventInfoContainer} ${styles.fadeInDelay1}`}>
              <h2 className={styles.eventTitle}>
                {eventData.eventData?.eventTitle}
              </h2>
              <p className={styles.eventType}>
                {eventTypeName(eventData.eventData?.typeOfEvent)}
              </p>
              <p>{formatEventDate(eventData.eventData?.eventDate)}</p>
              {timeInfo && <p>{timeInfo}</p>}
              <p className={styles.eventCapacity}>
                {hasLimit
                  ? `${activePlayers.length}/${maxPlayers} plasser tatt`
                  : `${activePlayers.length} påmeldt`}
                {waitListPlayers.length > 0 &&
                  ` · ${waitListPlayers.length} på venteliste`}
              </p>
              <EventDescription text={eventData.eventData?.description} />
            </div>

            {/* ── 2. Professor tools ── */}
            {isAdmin && <ProfessorBar eventId={id} savedShortUrl={eventData.shortUrl} />}

            {/* ── 3. Sign up / my registration ──
                Not rendered when empty (guest on a closed event): an empty
                box would still get the page's section gap on both sides */}
            {(user || !isClosed) && (
              <div className={`${styles.signupSection} ${styles.fadeInDelay1}`}>
                {isCasual && !isClosed && (
                  <p className={styles.casualInfo}>
                    Alle er velkomne! Vi setter likevel pris på om du melder deg
                    på, så vi vet hvor mange som kommer.
                  </p>
                )}
                {user ? (
                  <MyRegistrationPanel
                    eventId={id}
                    eventData={eventData}
                    activePlayers={activePlayers}
                    waitListPlayers={waitListPlayers}
                    accountProfile={accountProfile}
                    readOnly={isClosed}
                    onWithdraw={requestWithdraw}
                    withdrawingId={withdrawingId}
                    setPopUpMessage={setPopUpMessage}
                    setShowPopUpMessage={setShowPopUpMessage}
                  />
                ) : (
                  <ManualSignupForm
                    eventId={id}
                    eventData={eventData}
                    setShowPopUpMessage={setShowPopUpMessage}
                    setPopUpMessage={setPopUpMessage}
                    alwaysShowDeckList
                  />
                )}
              </div>
            )}

            {/* ── 4. Player lists ── */}
              <div className={`${styles.playerRoosterWrapper} ${styles.fadeInDelay2}`}>
                {/* Active Players */}
                <div className={styles.playerRoosterContainer}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.playerRoosterHeading}>
                      {hasLimit
                        ? `Aktive Spillere (${activePlayers.length}/${maxPlayers})`
                        : `Påmeldte (${activePlayers.length})`}
                    </h2>
                    {hasLimit && (
                      <div className={styles.progressBarContainer}>
                        <div
                          className={styles.progressBar}
                          style={{
                            width: `${Math.min(100, (activePlayers.length / maxPlayers) * 100)}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>
                  <ul className={styles.list}>
                    {activePlayers.length > 0 ? (
                      activePlayers.map((player, index) => (
                        <PlayerRow
                          key={player.playerId}
                          player={player}
                          position={index + 1}
                          rowRef={playerRef}
                          className={styles.playerRoosterListElementActive}
                          showFullName={Boolean(user)}
                          isOwn={ownPlayerIds.has(player.playerId)}
                          actions={
                            <>
                              {renderWithdrawButton(player)}
                              {isAdmin &&
                                renderProfessorButtons(player, {
                                  moveToRemoved: true,
                                  // No limit = no waitlist to move to
                                  moveButton: hasLimit && (
                                    <Button
                                      className={styles.featureButton}
                                      ariaLabel="Flytt til ventelisten"
                                      onClick={() =>
                                        setConfirmDialog({
                                          isOpen: true,
                                          message: `Flytt ${player.firstName} ${player.lastName} til ventelisten?`,
                                          onConfirm: () => {
                                            closeConfirmDialog();
                                            handleMoveToWaitlist(player.playerId);
                                          },
                                        })
                                      }
                                    >
                                      <FontAwesomeIcon icon={faArrowDown} />
                                    </Button>
                                  ),
                                })}
                            </>
                          }
                        />
                      ))
                    ) : (
                      <li ref={playerRef} className={styles.playerRoosterListElementActive}>
                        Ingen spillere er påmeldt enda
                      </li>
                    )}
                  </ul>
                </div>

                {/* Waiting List (only with a limit, or if someone is still on it) */}
                {(hasLimit || waitListPlayers.length > 0) && (
                <div className={styles.playerRoosterContainer}>
                  <div className={styles.sectionHeader}>
                    <h2 className={styles.playerRoosterHeading}>Venteliste</h2>
                    {waitListPlayers.length > 0 && (
                      <p className={styles.waitlistCount}>
                        {waitListPlayers.length}{" "}
                        {waitListPlayers.length === 1 ? "spiller" : "spillere"}{" "}
                        venter
                      </p>
                    )}
                  </div>
                  <ul className={styles.list}>
                    {waitListPlayers.length > 0 ? (
                      waitListPlayers.map((player, index) => (
                        <PlayerRow
                          key={player.playerId}
                          player={player}
                          position={activePlayers.length + index + 1}
                          rowRef={playerRef}
                          className={styles.playerRoosterListElementWaitList}
                          showFullName={Boolean(user)}
                          isOwn={ownPlayerIds.has(player.playerId)}
                          actions={
                            <>
                              {renderWithdrawButton(player)}
                              {isAdmin &&
                                renderProfessorButtons(player, {
                                  moveToRemoved: true,
                                  moveButton: (
                                    <>
                                      <Button
                                        className={styles.featureButton}
                                        ariaLabel="Flytt til aktiv liste"
                                        onClick={() =>
                                          setConfirmDialog({
                                            isOpen: true,
                                            message: `Flytt ${player.firstName} ${player.lastName} til den aktive listen?`,
                                            onConfirm: () => {
                                              closeConfirmDialog();
                                              handleMoveToActive(player.playerId);
                                            },
                                          })
                                        }
                                      >
                                        <FontAwesomeIcon icon={faArrowUp} />
                                      </Button>
                                      {fullEventMessage === player.playerId && (
                                        <div className={styles.notificationBubble}>
                                          Eventet er fullt
                                        </div>
                                      )}
                                    </>
                                  ),
                                })}
                            </>
                          }
                        />
                      ))
                    ) : (
                      <li ref={playerRef} className={styles.playerRoosterListElementWaitList}>
                        Ingen spillere i ventelisten
                      </li>
                    )}
                  </ul>
                </div>
                )}

                {/* Removed Players — admin only */}
                {isAdmin && (
                  <div className={styles.playerRoosterContainer}>
                    <div className={styles.sectionHeader}>
                      <h2 className={styles.playerRoosterHeading}>Avmeldte Spillere</h2>
                      {removedPlayers.length > 0 && (
                        <p className={styles.removedCount}>
                          {removedPlayers.length}{" "}
                          {removedPlayers.length === 1 ? "spiller" : "spillere"}{" "}
                          avmeldt
                        </p>
                      )}
                    </div>
                    <ul className={styles.list}>
                      {removedPlayers.length > 0 ? (
                        removedPlayers.map((player, index) => (
                          <PlayerRow
                            key={player.playerId}
                            player={player}
                            position={index + 1}
                            rowRef={playerRef}
                            className={styles.playerRoosterListElementRemoved}
                            showFullName
                            extra={
                              player.removedBy && (
                                <span className={styles.removedByTag}>
                                  {player.removedBy === "self"
                                    ? "Meldte seg av selv"
                                    : "Avmeldt av professor"}
                                </span>
                              )
                            }
                            actions={renderProfessorButtons(player, {
                              moveToRemoved: false,
                            })}
                          />
                        ))
                      ) : (
                        <li ref={playerRef} className={styles.playerRoosterListElementRemoved}>
                          Ingen spillere er fjernet
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>

            {/* ── 5. Help ── */}
              <p className={styles.helpFooter}>
                Problemer med påmeldingen? Si ifra til en av Kanoncons
                Professorer, eller send en e-post til{" "}
                <a
                  href="mailto:kanonconpokemonleague@gmail.com"
                  className={styles.emailLink}
                >
                  kanonconpokemonleague@gmail.com
                </a>
                , så ordner vi det!
              </p>
          </>
        ) : (
          <p>Event ikke funnet.</p>
        )}
      </div>
      {showPopUpMessage && (
        <PopUpMessage
          message={popUpMessage}
          setShowPopUpMessage={setShowPopUpMessage}
        />
      )}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        message={confirmDialog.message}
        onConfirm={confirmDialog.onConfirm ?? closeConfirmDialog}
        onCancel={closeConfirmDialog}
      />
    </div>
  );
};

export default EventSpecific;
