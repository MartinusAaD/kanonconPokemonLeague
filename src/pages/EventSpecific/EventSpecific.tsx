import { useEffect, useState, useRef, useCallback } from "react";
import styles from "./EventSpecific.module.css";
import { database } from "../../firestoreConfig";
import {
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  collection,
  query,
  where,
  updateDoc,
  setDoc,
  writeBatch,
} from "firebase/firestore";
import { useParams, useNavigate } from "react-router-dom";
import ManualSignupForm from "../../components/ManualSignupForm/ManualSignupForm";
import MyRegistrationPanel from "../../components/MyRegistrationPanel/MyRegistrationPanel";
import Button from "../../components/Button/Button";
import DeleteButton from "../../components/DeleteButton/DeleteButton";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUp,
  faArrowDown,
  faCircleCheck,
} from "@fortawesome/free-solid-svg-icons";
import EditButton from "../../components/EditButton/EditButton";
import { useAuthContext } from "../../context/authContext";
import PopUpMessage from "../../components/PopUpMessage/PopUpMessage";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog";
import LoadingTimeout from "../../components/LoadingTimeout/LoadingTimeout";
import { useAccountProfile } from "../../hooks/useAccountPlayers";
import { withdrawFromEvent } from "../../utils/withdrawals";
import EventDescription from "../../components/EventDescription/EventDescription";
import {
  accountGuestId,
  getMaxPlayers,
  isCasualEvent,
} from "../../utils/eventRegistration";
import {
  daysUntilPurge,
  isEventDeleted,
  restoreEvent,
} from "../../utils/eventDeletion";
import { getErrorMessage } from "../../utils/errors";
import { toMs } from "../../utils/time";
import type { ReactNode, Ref } from "react";
import type {
  AccountPlayer,
  EventData,
  EventDoc,
  EventPlayer,
  EventWithId,
  GuestInfo,
  PlayerDoc,
  PlayerListEntry,
  PlayerListName,
} from "../../types";

/** A sign-up entry boiled down to what the lists need */
interface ListEntry {
  playerId: string;
  joinedAt: number;
  removedBy?: string;
  hasDeckList: boolean;
  guest: GuestInfo | null;
}

interface ConfirmState {
  isOpen: boolean;
  message: string;
  onConfirm: (() => void) | null;
}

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

const LOADING_TIMEOUT_MS = 10000;

// Helper for batching Firestore `in` queries (limit 10)
const chunkArray = <T,>(array: T[], size: number) => {
  const result: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
};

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

const EventSpecific = () => {
  // The route always has an :id
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [eventData, setEventData] = useState<EventWithId | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [activePlayers, setActivePlayers] = useState<EventPlayer[]>([]);
  const [waitListPlayers, setWaitListPlayers] = useState<EventPlayer[]>([]);
  const [removedPlayers, setRemovedPlayers] = useState<EventPlayer[]>([]);
  const [fullEventMessage, setFullEventMessage] = useState<string | null>(null);
  const [isEventActive, setIsEventActive] = useState(true);
  const [showPopUpMessage, setShowPopUpMessage] = useState(false);
  const [popUpMessage, setPopUpMessage] = useState("");
  const [playersLoading, setPlayersLoading] = useState(true);
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [shortUrl, setShortUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [linkNotification, setLinkNotification] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmState>({
    isOpen: false,
    message: "",
    onConfirm: null,
  });

  const { user, isAdmin, loading } = useAuthContext();
  // Players on this account (self + family) — the ones the user may withdraw
  const loadedAccountProfile = useAccountProfile(user);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const REGULAR_TIME_EVENT_TYPES: string[] = ["casual", "casualTrade", "tradeDay"];
  const REGISTRATION_TIME_EVENT_TYPES: string[] = [
    "preRelease",
    "leagueChallenge",
    "leagueCup",
    "casualTournament",
  ];
  // Casual days: signing up just shows who's coming; the limit is optional
  const isCasual = isCasualEvent(eventData?.eventData?.typeOfEvent);
  const maxPlayers = getMaxPlayers(eventData?.eventData);
  const hasLimit = maxPlayers !== Infinity;
  const isDeleted = isEventDeleted(eventData);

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
    const unsub = onSnapshot(
      doc(database, "events", id),
      (snapshot) => {
        if (snapshot.exists()) {
          const data: EventWithId = { id: snapshot.id, ...(snapshot.data() as EventDoc) };
          setEventData(data);
          // Load existing short URL if available
          if (data.shortUrl) {
            setShortUrl(data.shortUrl);
          }
        } else {
          console.log("Event not found");
        }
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

  // Realtime listeners for player subcollections
  useEffect(() => {
    if (!id) return;

    setPlayersLoading(true);

    const playersRef = collection(database, "players");
    let listsInitialized = 0;

    const markInitialized = () => {
      listsInitialized++;
      if (listsInitialized >= 3) setPlayersLoading(false);
    };

    const fetchFullPlayers = async (playerDocs: ListEntry[]): Promise<EventPlayer[]> => {
      if (playerDocs.length === 0) return [];
      // Guests (no Player ID) carry their name on the sign-up itself
      const playerIds = playerDocs.filter((p) => !p.guest).map((p) => p.playerId);

      const fullPlayers: PlayerDoc[] = [];
      for (const chunk of chunkArray(playerIds, 10)) {
        const q = query(playersRef, where("playerId", "in", chunk));
        const snapshot = await getDocs(q);
        fullPlayers.push(...snapshot.docs.map((doc) => doc.data() as PlayerDoc));
      }

      // preserve order based on joinedAt
      return playerDocs
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p): EventPlayer | null => {
          const fp: EventPlayer | undefined = p.guest
            ? { ...p.guest, playerId: p.playerId, isGuest: true }
            : fullPlayers.find((f) => f.playerId === p.playerId);
          // Keep who removed the player (only set in removedPlayers) and
          // whether a deck list is handed in (only set in activePlayersList)
          return fp
            ? { ...fp, removedBy: p.removedBy ?? null, hasDeckList: p.hasDeckList }
            : null;
        })
        .filter((p): p is EventPlayer => p !== null);
    };

    const listenToList = (
      subName: PlayerListName,
      setList: (players: EventPlayer[]) => void,
    ) => {
      let initialized = false;
      // Snapshots arrive in order, but the async player lookup for each one can
      // finish out of order (e.g. a stale cached snapshot resolving after the
      // fresh server one). Only the newest snapshot is allowed to update state.
      let latestSnapshot = 0;
      const subRef = collection(database, "events", id, subName);
      // (id is checked at the top of the effect)
      return onSnapshot(
        subRef,
        async (snap) => {
          const snapshotNumber = ++latestSnapshot;
          try {
            // One entry per player, keeping the earliest join if duplicates exist
            const byPlayer = new Map<string, ListEntry>();
            snap.docs.forEach((d) => {
              const data = d.data({ serverTimestamps: "estimate" }) as PlayerListEntry;
              if (!data.playerId) return;
              const joinedAt = toMs(data.joinedAt) ?? 0;
              const existing = byPlayer.get(data.playerId);
              if (!existing || joinedAt < existing.joinedAt) {
                byPlayer.set(data.playerId, {
                  playerId: data.playerId,
                  joinedAt,
                  removedBy: data.removedBy,
                  hasDeckList: Boolean(data.deckList),
                  guest: data.guest ?? null,
                });
              }
            });
            const players = await fetchFullPlayers([...byPlayer.values()]);
            if (snapshotNumber !== latestSnapshot) return;
            setList(players);
          } catch (err) {
            console.error(`Error loading ${subName}:`, err);
          } finally {
            if (!initialized) {
              initialized = true;
              markInitialized();
            }
          }
        },
        (err) => {
          console.error(`Snapshot error for ${subName}:`, err);
          if (!initialized) {
            initialized = true;
            markInitialized();
          }
        }
      );
    };

    const unsubActive = listenToList("activePlayersList", setActivePlayers);
    const unsubWait = listenToList("waitListedPlayers", setWaitListPlayers);
    const unsubRemoved = listenToList("removedPlayers", setRemovedPlayers);

    return () => {
      unsubActive();
      unsubWait();
      unsubRemoved();
    };
  }, [id]);

  const fixEventTypeName = (type: string | undefined) => {
    switch (type) {
      case "casual":
        return "Casual";
      case "casualTrade":
        return "Casual & Trade Day";
      case "tradeDay":
        return "Trade Day";
      case "casualTournament":
        return "Casual Turnering";
      case "preRelease":
        return "Pre-Release";
      case "leagueChallenge":
        return "League Challenge";
      case "leagueCup":
        return "League Cup";
      default:
        return type;
    }
  };

  const fixDateInTitle = (date: string | undefined) => {
    const formattedDate = (date ?? "").split("-").reverse().join(".");
    return formattedDate;
  };

  const fixTimeInfo = (data: EventData | undefined) => {
    if (!data) return "";
    if (REGULAR_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
      if (!data.startTime || !data.endTime) return "";
      return `Event Tid: ${data.startTime} - ${data.endTime}`;
    }
    if (REGISTRATION_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
      if (!data.registrationTime || !data.startTime) return "";
      return `Registrering: ${data.registrationTime} - Event Start: ${data.startTime}`;
    }
    return "";
  };

  const closeConfirmDialog = () =>
    setConfirmDialog({ isOpen: false, message: "", onConfirm: null });

  /**
   * Move a player between two event lists in one atomic batch, so the player
   * is never in both lists (or neither) if something fails halfway.
   */
  const movePlayerBetweenLists = async (
    playerId: string,
    fromName: PlayerListName,
    toName: PlayerListName,
  ) => {
    if (!id) return;
    const eventRef = doc(database, "events", id);
    const fromRef = collection(eventRef, fromName);
    const toRef = collection(eventRef, toName);

    const [fromSnap, toSnap] = await Promise.all([
      getDocs(query(fromRef, where("playerId", "==", playerId))),
      getDocs(query(toRef, where("playerId", "==", playerId))),
    ]);

    if (fromSnap.empty) return; // player not in the source list

    const batch = writeBatch(database);
    fromSnap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    // Only add if not already in the target list (avoids duplicates)
    if (toSnap.empty) {
      const { guest } = fromSnap.docs[0].data() as PlayerListEntry;
      batch.set(doc(toRef, playerId), {
        playerId,
        joinedAt: new Date(),
        ...(guest && { guest }), // keep a guest's name
      });
    }
    await batch.commit();
  };

  // Handle moving from waitlist to active
  const handleMoveToActive = async (playerId: string) => {
    if (!eventData) return;

    if (activePlayers.length >= maxPlayers) {
      setFullEventMessage(playerId);
      setTimeout(() => setFullEventMessage(null), 2500);
      return;
    }

    try {
      await movePlayerBetweenLists(playerId, "waitListedPlayers", "activePlayersList");
    } catch (error) {
      console.error("Error moving player from waitlist to active:", error);
    }
  };

  // Handle moving from active to waitlist
  const handleMoveToWaitlist = async (playerId: string) => {
    if (!eventData) return;

    try {
      await movePlayerBetweenLists(playerId, "activePlayersList", "waitListedPlayers");
    } catch (error) {
      console.error("Error moving player from active to waitlist:", error);
    }
  };

  //Check if the event is outdated
  useEffect(() => {
    const isEventActive = () => {
      if (!eventData?.eventData?.eventDate) return true; // Default to true while loading

      const eventDate = new Date(eventData.eventData.eventDate);
      const today = new Date();

      // Optional: reset time to midnight for clean comparison
      eventDate.setHours(0, 0, 0, 0);
      today.setHours(0, 0, 0, 0);

      return eventDate >= today;
    };

    setIsEventActive(isEventActive());
  }, [eventData]);

  const handleGenerateShortUrl = async () => {
    if (shortUrl) {
      await navigator.clipboard.writeText(shortUrl);
      setLinkNotification("Lenke kopiert!");
      setTimeout(() => setLinkNotification(null), 2000);
      return;
    }

    if (!id) return;
    setIsGenerating(true);
    try {
      const { customAlphabet } = await import("nanoid");
      const nanoid = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 5);

      let slug: string;
      let attempts = 0;
      do {
        slug = nanoid();
        const existing = await getDoc(doc(database, "shortLinks", slug));
        if (!existing.exists()) break;
        attempts++;
      } while (attempts < 5);

      await setDoc(doc(database, "shortLinks", slug), { eventId: id });

      const fullUrl = `https://kcpl.no/${slug}`;
      await updateDoc(doc(database, "events", id), { shortUrl: fullUrl });

      setShortUrl(fullUrl);
      await navigator.clipboard.writeText(fullUrl);
      setLinkNotification("Kort lenke opprettet og kopiert!");
      setTimeout(() => setLinkNotification(null), 2500);
    } catch (error) {
      console.error("Error creating short link:", error);
      setLinkNotification("Noe gikk galt");
      setTimeout(() => setLinkNotification(null), 2500);
    } finally {
      setIsGenerating(false);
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
    return (
      <div className={styles.eventWrapper}>
        <div className={styles.eventContainer}>
          <div className={`${styles.skeletonLine} ${styles.skeletonHeader}`} />
          {/* Event info card skeleton */}
          <div className={styles.skeletonCard}>
            <div className={`${styles.skeletonLine} ${styles.skeletonTitle}`} />
            <div
              className={`${styles.skeletonLine} ${styles.skeletonSubtitle}`}
            />
            <div
              className={`${styles.skeletonLine} ${styles.skeletonSubtitle}`}
            />
          </div>
          {/* Player roster skeletons */}
          <div className={styles.playerRoosterWrapper}>
            {["active", "waitlist"].map((key) => (
              <div key={key} className={styles.skeletonCard}>
                <div
                  className={`${styles.skeletonLine} ${styles.skeletonRosterHeading}`}
                />
                <div className={styles.skeletonProgressBar} />
                {[1, 2, 3].map((i) => (
                  <div key={i} className={styles.skeletonPlayerRow}>
                    <div className={styles.skeletonBadge} />
                    <div className={styles.skeletonPlayerInfo}>
                      <div
                        className={`${styles.skeletonLine} ${styles.skeletonPlayerName}`}
                      />
                      <div
                        className={`${styles.skeletonLine} ${styles.skeletonPlayerMeta}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const timeInfo = fixTimeInfo(eventData?.eventData);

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
                {fixEventTypeName(eventData.eventData?.typeOfEvent)}
              </p>
              <p>{fixDateInTitle(eventData.eventData?.eventDate)}</p>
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
            {isAdmin && (
              <section className={`${styles.professorBar} ${styles.fadeInDelay1}`}>
                <span className={styles.professorBarLabel}>Professor</span>
                <div className={styles.professorBarActions}>
                  <div className={styles.linkButtonWrapper}>
                    {shortUrl ? (
                      <div
                        className={styles.shortUrlDisplay}
                        onClick={handleGenerateShortUrl}
                        title="Klikk for å kopiere"
                      >
                        {shortUrl}
                      </div>
                    ) : (
                      <Button
                        className={styles.shortenLinkButton}
                        onClick={handleGenerateShortUrl}
                        disabled={isGenerating}
                      >
                        {isGenerating ? "Lager kort lenke..." : "Lag kort lenke"}
                      </Button>
                    )}
                    {linkNotification && (
                      <div className={styles.linkNotificationBubble}>
                        {linkNotification}
                      </div>
                    )}
                  </div>
                  <Button
                    className={styles.attendanceButton}
                    onClick={() => navigate(`/event/${id}/attendance`)}
                  >
                    Oppmøteregistrering
                  </Button>
                </div>
              </section>
            )}

            {/* ── 3. Sign up / my registration ── */}
            <div className={styles.fadeInDelay1}>
              {isCasual && !isClosed && (
                <p className={styles.casualInfo}>
                  Alle er velkomne, også uten påmelding! Meld deg gjerne på
                  likevel, så vet vi hvor mange som kommer.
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
                !isClosed && (
                  <ManualSignupForm
                    eventId={id}
                    eventData={eventData}
                    setShowPopUpMessage={setShowPopUpMessage}
                    setPopUpMessage={setPopUpMessage}
                    alwaysShowDeckList
                  />
                )
              )}
            </div>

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
