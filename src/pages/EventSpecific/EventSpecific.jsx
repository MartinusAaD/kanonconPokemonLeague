import React, { useEffect, useState, useRef, useCallback } from "react";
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
import JoinEventForm from "../../components/JoinEventForm/JoinEventForm";
import Button from "../../components/Button/Button";
import DeleteButton from "../../components/DeleteButton/DeleteButton";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowUp,
  faArrowDown,
  faCircleCheck,
} from "@fortawesome/free-solid-svg-icons";
import EditButton from "../../components/EditButton/EditButton";
import { getAuthContext } from "../../context/authContext";
import PopUpMessage from "../../components/PopUpMessage/PopUpMessage";
import AnnouncementBanner from "../../components/AnnouncementBanner/AnnouncementBanner";
import ConfirmDialog from "../../components/ConfirmDialog/ConfirmDialog";
import LoadingTimeout from "../../components/LoadingTimeout/LoadingTimeout";
import useAccountPlayers from "../../hooks/useAccountPlayers";
import { withdrawFromEvent } from "../../utils/withdrawals";
import {
  daysUntilPurge,
  isEventDeleted,
  restoreEvent,
} from "../../utils/eventDeletion";

const LOADING_TIMEOUT_MS = 10000;

// Helper for batching Firestore `in` queries (limit 10)
const chunkArray = (array, size) => {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
};

const DeckListEntry = ({ eventId, eventDate, navigate }) => {
  const { user } = getAuthContext();
  const [deckStatus, setDeckStatus] = useState({ submitted: 0, total: 0 });

  const deadlinePassed = (() => {
    if (!eventDate) return false;
    const end = new Date(eventDate);
    end.setHours(23, 59, 59, 999);
    return new Date() > end;
  })();

  useEffect(() => {
    if (!user) return;
    const check = async () => {
      try {
        const userSnap = await getDoc(doc(database, "users", user.uid));
        const userData = userSnap.exists() ? userSnap.data() : {};
        const playerIds = [];
        if (userData.playerId) playerIds.push(userData.playerId);
        const familySnap = await getDocs(collection(database, "users", user.uid, "familyMembers"));
        familySnap.forEach((d) => { if (d.data().playerId) playerIds.push(d.data().playerId); });
        if (playerIds.length === 0) return;
        let total = 0, submitted = 0;
        for (const chunk of chunkArray(playerIds, 10)) {
          const snap = await getDocs(query(
            collection(database, "events", eventId, "activePlayersList"),
            where("playerId", "in", chunk)
          ));
          snap.docs.forEach((d) => { total++; if (d.data().deckList) submitted++; });
        }
        setDeckStatus({ submitted, total });
      } catch { /* silent */ }
    };
    check();
  }, [user, eventId]);

  if (deadlinePassed) return null;

  const allSubmitted = deckStatus.total > 0 && deckStatus.submitted === deckStatus.total;
  const someSubmitted = deckStatus.submitted > 0 && deckStatus.submitted < deckStatus.total;

  const bannerClass = [
    styles.deckListBanner,
    allSubmitted ? styles.deckListBannerSubmitted : "",
  ].filter(Boolean).join(" ");

  return (
    <div className={bannerClass}>
      <span className={styles.deckListBannerLegend}>Gjelder påmeldte spillere</span>
      <p className={styles.deckListBannerText}>
        {deckStatus.submitted > 1 ? (
          <><FontAwesomeIcon icon={faCircleCheck} className={styles.deckListCheckIcon} /> {deckStatus.submitted} av {deckStatus.total} Decklister er innlevert</>
        ) : allSubmitted ? (
          <><FontAwesomeIcon icon={faCircleCheck} className={styles.deckListCheckIcon} /> Decklisten er innlevert!</>
        ) : someSubmitted ? (
          <><FontAwesomeIcon icon={faCircleCheck} className={styles.deckListCheckIcon} /> {deckStatus.submitted} av {deckStatus.total} spillere har levert deckliste.</>
        ) : (
          "Dette eventet krever deckliste, denne må sendes inn før eventet starter."
        )}
      </p>
      <button
        className={styles.deckListBannerBtn}
        onClick={() => navigate(`/event/${eventId}/deck-list-submit`)}
      >
        {allSubmitted ? "Erstatt deckliste" : "Lever deckliste"}
      </button>
    </div>
  );
};

const EventSpecific = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [eventData, setEventData] = useState(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [activePlayers, setActivePlayers] = useState([]);
  const [waitListPlayers, setWaitListPlayers] = useState([]);
  const [removedPlayers, setRemovedPlayers] = useState([]);
  const [fullEventMessage, setFullEventMessage] = useState(null);
  const [isEventActive, setIsEventActive] = useState(true);
  const [showPopUpMessage, setShowPopUpMessage] = useState(false);
  const [popUpMessage, setPopUpMessage] = useState("");
  const [playersLoading, setPlayersLoading] = useState(true);
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [shortUrl, setShortUrl] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [linkNotification, setLinkNotification] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    message: "",
    onConfirm: null,
  });

  const { user, isAdmin, loading } = getAuthContext();
  // Players on this account (self + family) — the ones the user may withdraw
  const accountPlayers = useAccountPlayers(user);
  const ownPlayerIds = new Set(accountPlayers.map((p) => p.playerId));
  const [withdrawingId, setWithdrawingId] = useState(null);
  const DECK_LIST_EVENT_TYPES = ["leagueChallenge", "leagueCup"];
  const NO_SIGNUP_EVENT_TYPES = ["casual", "casualTrade", "tradeDay"];
  const REGULAR_TIME_EVENT_TYPES = ["casual", "casualTrade", "tradeDay"];
  const REGISTRATION_TIME_EVENT_TYPES = [
    "preRelease",
    "leagueChallenge",
    "leagueCup",
    "casualTournament",
  ];
  const isNoSignupEvent = NO_SIGNUP_EVENT_TYPES.includes(
    eventData?.eventData?.typeOfEvent,
  );
  const isDeleted = isEventDeleted(eventData);

  // Intersection Observer for scroll animations
  const observerRef = useRef(null);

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

  const playerRef = useCallback((node) => {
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
          const data = { id: snapshot.id, ...snapshot.data() };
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

    const fetchFullPlayers = async (playerDocs) => {
      const playerIds = playerDocs.map((p) => p.playerId);
      if (playerIds.length === 0) return [];

      const fullPlayers = [];
      for (const chunk of chunkArray(playerIds, 10)) {
        const q = query(playersRef, where("playerId", "in", chunk));
        const snapshot = await getDocs(q);
        fullPlayers.push(...snapshot.docs.map((doc) => doc.data()));
      }

      // preserve order based on joinedAt
      return playerDocs
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => {
          const fp = fullPlayers.find((f) => f.playerId === p.playerId);
          // Keep who removed the player (only set in removedPlayers)
          return fp ? { ...fp, removedBy: p.removedBy ?? null } : null;
        })
        .filter(Boolean);
    };

    const listenToList = (subName, setList) => {
      let initialized = false;
      // Snapshots arrive in order, but the async player lookup for each one can
      // finish out of order (e.g. a stale cached snapshot resolving after the
      // fresh server one). Only the newest snapshot is allowed to update state.
      let latestSnapshot = 0;
      const subRef = collection(database, "events", id, subName);
      return onSnapshot(
        subRef,
        async (snap) => {
          const snapshotNumber = ++latestSnapshot;
          try {
            // One entry per player, keeping the earliest join if duplicates exist
            const byPlayer = new Map();
            snap.docs.forEach((d) => {
              const data = d.data({ serverTimestamps: "estimate" });
              if (!data.playerId) return;
              const joinedAt = data.joinedAt?.toMillis?.() ?? 0;
              const existing = byPlayer.get(data.playerId);
              if (!existing || joinedAt < existing.joinedAt) {
                byPlayer.set(data.playerId, {
                  playerId: data.playerId,
                  joinedAt,
                  removedBy: data.removedBy,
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

  const fixEventTypeName = (type) => {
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

  const fixDateInTitle = (date) => {
    const formattedDate = date.split("-").reverse().join(".");
    return formattedDate;
  };

  const fixTimeInfo = (data) => {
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
  const movePlayerBetweenLists = async (playerId, fromName, toName) => {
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
      batch.set(doc(toRef, playerId), { playerId, joinedAt: new Date() });
    }
    await batch.commit();
  };

  // Handle moving from waitlist to active
  const handleMoveToActive = async (playerId) => {
    if (!eventData) return;

    const maxCount = Number(eventData.eventData.maxPlayerCount);
    const activeCount = activePlayers.length;

    if (activeCount >= maxCount) {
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
  const handleMoveToWaitlist = async (playerId) => {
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

    setIsGenerating(true);
    try {
      const { customAlphabet } = await import("nanoid");
      const nanoid = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 5);

      let slug;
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
  // Professors use their own remove button instead
  const canWithdraw = (player) =>
    Boolean(user) &&
    !isAdmin &&
    isEventActive &&
    !isDeleted &&
    ownPlayerIds.has(player.playerId);

  const handleWithdraw = async (player) => {
    closeConfirmDialog();
    setWithdrawingId(player.playerId);
    try {
      await withdrawFromEvent(id, player.playerId);
      setPopUpMessage(`${player.firstName} ${player.lastName} er meldt av eventet.`);
    } catch (error) {
      setPopUpMessage(error.message);
    } finally {
      setWithdrawingId(null);
      setShowPopUpMessage(true);
    }
  };

  const renderWithdrawButton = (player) =>
    canWithdraw(player) && (
      <button
        type="button"
        className={styles.withdrawButton}
        disabled={withdrawingId === player.playerId}
        onClick={() =>
          setConfirmDialog({
            isOpen: true,
            message: `Vil du melde ${player.firstName} ${player.lastName} av dette eventet?`,
            onConfirm: () => handleWithdraw(player),
          })
        }
      >
        {withdrawingId === player.playerId ? "Melder av..." : "Meld av"}
      </button>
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

  return (
    <div className={styles.eventWrapper}>
      <div className={styles.eventContainer}>
        <h1 className={`${styles.header} ${styles.fadeIn}`}>
          {isEventActive && !isDeleted ? "Event Påmelding" : "Påmelding er stengt"}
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
            <div
              className={`${styles.eventInfoContainer} ${styles.fadeInDelay1}`}
            >
              <h2 className={styles.eventTitle}>
                {eventData.eventData?.eventTitle}
              </h2>
              <p>{fixEventTypeName(eventData.eventData?.typeOfEvent)}</p>
              <p>{fixDateInTitle(eventData.eventData?.eventDate)}</p>
              {fixTimeInfo(eventData.eventData) && (
                <p>{fixTimeInfo(eventData.eventData)}</p>
              )}

              {isAdmin && (
                <div className={styles.adminActionsContainer}>
                  <p className={styles.shortUrlLabel}>Del lenke til eventet:</p>
                  {shortUrl ? (
                    <div className={styles.linkButtonWrapper}>
                      <div
                        className={styles.shortUrlDisplay}
                        onClick={handleGenerateShortUrl}
                        title="Klikk for å kopiere"
                      >
                        {shortUrl}
                      </div>
                      {linkNotification && (
                        <div className={styles.linkNotificationBubble}>
                          {linkNotification}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={styles.linkButtonWrapper}>
                      <Button
                        className={styles.shortenLinkButton}
                        onClick={handleGenerateShortUrl}
                        disabled={isGenerating}
                      >
                        {isGenerating
                          ? "Lager kort lenke..."
                          : "Lag kort lenke"}
                      </Button>
                      {linkNotification && (
                        <div className={styles.linkNotificationBubble}>
                          {linkNotification}
                        </div>
                      )}
                    </div>
                  )}
                  <div className={styles.attendanceDivider} />
                  <Button
                    className={styles.attendanceButton}
                    onClick={() => navigate(`/event/${id}/attendance`)}
                  >
                    Oppmøteregistrering
                  </Button>
                </div>
              )}
            </div>

            <div className={styles.fadeInDelay1}>
              {DECK_LIST_EVENT_TYPES.includes(eventData.eventData?.typeOfEvent) && !isDeleted && (
                <DeckListEntry
                  eventId={id}
                  eventDate={eventData.eventData?.eventDate}
                  navigate={navigate}
                />
              )}

              {isNoSignupEvent && (
                <section className={styles.errorInfoContainer}>
                  <span className={styles.errorInfo}>
                    Dette er eit event uten påmelding – alle er
                    velkomne til å møte opp!
                  </span>
                </section>
              )}

              {!isNoSignupEvent && isEventActive && !isDeleted && (
                <JoinEventForm
                  id={id}
                  eventData={eventData}
                  setShowPopUpMessage={setShowPopUpMessage}
                  setPopUpMessage={setPopUpMessage}
                />
              )}

              {!isNoSignupEvent && (
                <section className={styles.errorInfoContainer}>
                  <span className={styles.errorInfo}>
                    Om du har problemer med påmeldingen, venligst gi beskjed til
                    en av Kanoncons Professorer, eller send epost til "
                    <a
                      href="mailTo:kanonconpokemonleague@gmail.com"
                      className={styles.emailLink}
                    >
                      Kanonconpokemonleague@gmail.com
                    </a>
                    ", så skal vi ordne det!
                  </span>
                </section>
              )}
            </div>

            {!isNoSignupEvent && (
            <div
              className={`${styles.playerRoosterWrapper} ${styles.fadeInDelay2}`}
            >
              {/* Active Players */}
              <div className={styles.playerRoosterContainer}>
                <div className={styles.sectionHeader}>
                  <h1 className={styles.playerRoosterHeading}>
                    Aktive Spillere ({activePlayers.length}/
                    {eventData.eventData?.maxPlayerCount || 0})
                  </h1>
                  <div className={styles.progressBarContainer}>
                    <div
                      className={styles.progressBar}
                      style={{
                        width: `${(activePlayers.length / (eventData.eventData?.maxPlayerCount || 1)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
                <ul className={styles.list}>
                  {activePlayers.length > 0 ? (
                    activePlayers.map((player, index) => (
                      <li
                        key={player.playerId}
                        ref={playerRef}
                        className={styles.playerRoosterListElementActive}
                      >
                        <div className={styles.playerCardContent}>
                          <div className={styles.positionBadge}>
                            {index + 1}
                          </div>
                          {user ? (
                            <div className={styles.playerInfo}>
                              <p className={styles.playerName}>
                                {player.firstName} {player.lastName}
                                {player.claimedByUid && (
                                  <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className={styles.verifiedBadge}
                                    title="Verifisert konto"
                                  />
                                )}
                              </p>
                              <div className={styles.playerInfoContainer}>
                                <p className={styles.playerInfoId}>
                                  {player.playerId}
                                </p>
                                <p className={styles.playerInfoDash}> - </p>
                                <p className={styles.playerInfoBirthYear}>
                                  {player.birthYear}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className={styles.playerInfo}>
                              <p className={styles.playerName}>
                                {player.firstName}{" "}
                                {`${player.lastName.charAt(0)}.`}
                                {player.claimedByUid && (
                                  <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className={styles.verifiedBadge}
                                    title="Verifisert konto"
                                  />
                                )}
                              </p>
                            </div>
                          )}
                        </div>

                        {renderWithdrawButton(player)}

                        {isAdmin && (
                          <div className={styles.buttonContainer}>
                            <Button
                              className={styles.featureButton}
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
                            <EditButton
                              id={player.playerId}
                              documentType={"PLAYER"}
                            />
                            <DeleteButton
                              collectionName={"events"}
                              id={id}
                              playerData={player.playerId}
                              playerName={`${player.firstName} ${player.lastName}`}
                              isDocument={false}
                              moveToRemoved={true}
                            />
                          </div>
                        )}
                      </li>
                    ))
                  ) : (
                    <li
                      ref={playerRef}
                      className={styles.playerRoosterListElementActive}
                    >
                      Ingen spillere er påmeldt enda
                    </li>
                  )}
                </ul>
              </div>

              {/* Waiting List */}
              <div className={styles.playerRoosterContainer}>
                <div className={styles.sectionHeader}>
                  <h1 className={styles.playerRoosterHeading}>Venteliste</h1>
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
                      <li
                        key={player.playerId}
                        ref={playerRef}
                        className={styles.playerRoosterListElementWaitList}
                      >
                        <div className={styles.playerCardContent}>
                          <div className={styles.positionBadge}>
                            {activePlayers.length + index + 1}
                          </div>
                          {user ? (
                            <div className={styles.playerInfo}>
                              <p className={styles.playerName}>
                                {player.firstName} {player.lastName}
                                {player.claimedByUid && (
                                  <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className={styles.verifiedBadge}
                                    title="Verifisert konto"
                                  />
                                )}
                              </p>
                              <div className={styles.playerInfoContainer}>
                                <p className={styles.playerInfoId}>
                                  {player.playerId}
                                </p>
                                <p className={styles.playerInfoDash}> - </p>
                                <p className={styles.playerInfoBirthYear}>
                                  {player.birthYear}
                                </p>
                              </div>
                            </div>
                          ) : (
                            <div className={styles.playerInfo}>
                              <p className={styles.playerName}>
                                {player.firstName}{" "}
                                {`${player.lastName.charAt(0)}.`}
                                {player.claimedByUid && (
                                  <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className={styles.verifiedBadge}
                                    title="Verifisert konto"
                                  />
                                )}
                              </p>
                            </div>
                          )}
                        </div>

                        {renderWithdrawButton(player)}

                        {isAdmin && (
                          <div className={styles.buttonContainer}>
                            <Button
                              className={styles.featureButton}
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

                            <EditButton
                              id={player.playerId}
                              documentType={"PLAYER"}
                            />
                            <DeleteButton
                              collectionName={"events"}
                              id={id}
                              playerData={player.playerId}
                              playerName={`${player.firstName} ${player.lastName}`}
                              isDocument={false}
                              moveToRemoved={true}
                            />
                          </div>
                        )}
                      </li>
                    ))
                  ) : (
                    <li
                      ref={playerRef}
                      className={styles.playerRoosterListElementWaitList}
                    >
                      Ingen spillere i ventelisten
                    </li>
                  )}
                </ul>
              </div>

              {/* Removed Players — admin only */}
              {isAdmin && (
                <div className={styles.playerRoosterContainer}>
                  <div className={styles.sectionHeader}>
                    <h1 className={styles.playerRoosterHeading}>
                      Avmeldte Spillere
                    </h1>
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
                        <li
                          key={player.playerId}
                          ref={playerRef}
                          className={styles.playerRoosterListElementRemoved}
                        >
                          <div className={styles.playerCardContent}>
                            <div className={styles.positionBadge}>
                              {index + 1}
                            </div>
                            <div className={styles.playerInfo}>
                              <p className={styles.playerName}>
                                {player.firstName} {player.lastName}
                                {player.claimedByUid && (
                                  <FontAwesomeIcon
                                    icon={faCircleCheck}
                                    className={styles.verifiedBadge}
                                    title="Verifisert konto"
                                  />
                                )}
                              </p>
                              <div className={styles.playerInfoContainer}>
                                <p className={styles.playerInfoId}>
                                  {player.playerId}
                                </p>
                                <p className={styles.playerInfoDash}> - </p>
                                <p className={styles.playerInfoBirthYear}>
                                  {player.birthYear}
                                </p>
                              </div>
                              {player.removedBy === "self" && (
                                <span className={styles.removedByTag}>
                                  Meldte seg av selv
                                </span>
                              )}
                              {player.removedBy === "admin" && (
                                <span className={styles.removedByTag}>
                                  Avmeldt av professor
                                </span>
                              )}
                            </div>
                          </div>
                          <div className={styles.buttonContainer}>
                            <EditButton
                              id={player.playerId}
                              documentType={"PLAYER"}
                            />
                            <DeleteButton
                              collectionName={"events"}
                              id={id}
                              playerData={player.playerId}
                              playerName={`${player.firstName} ${player.lastName}`}
                              isDocument={false}
                              moveToRemoved={false}
                            />
                          </div>
                        </li>
                      ))
                    ) : (
                      <li
                        ref={playerRef}
                        className={styles.playerRoosterListElementRemoved}
                      >
                        Ingen spillere er fjernet
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
            )}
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
        onConfirm={confirmDialog.onConfirm}
        onCancel={closeConfirmDialog}
      />
    </div>
  );
};

export default EventSpecific;
