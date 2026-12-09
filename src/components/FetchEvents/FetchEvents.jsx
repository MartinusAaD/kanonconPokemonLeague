import React, { useEffect, useState, memo, useRef } from "react";
import styles from "./FetchEvents.module.css";
import { collection, doc, getCountFromServer, getDocs, getDoc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { database } from "../../firestoreConfig";
import { Link, useNavigate } from "react-router-dom";
import DeleteButton from "../DeleteButton/DeleteButton";
import EditButton from "../EditButton/EditButton";
import Button from "../Button/Button";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleCheck, faEye, faEyeSlash, faUsers } from "@fortawesome/free-solid-svg-icons";
import { getAuthContext } from "../../context/authContext";
import LoadingTimeout from "../LoadingTimeout/LoadingTimeout";
import { isEventDeleted } from "../../utils/eventDeletion";
import { isCasualEvent } from "../../utils/eventRegistration";

const LOADING_TIMEOUT_MS = 10000;

// 🔧 Parse date in either YYYY-MM-DD or DD-MM-YYYY
const parseDate = (str) => {
  if (!str) return null;
  const parts = str.split("-");
  if (parts.length !== 3) return null;

  // Handle YYYY-MM-DD
  if (parts[0].length === 4) {
    const [year, month, day] = parts;
    return new Date(`${year}-${month}-${day}`);
  }

  // Handle DD-MM-YYYY
  const [day, month, year] = parts;
  return new Date(`${year}-${month}-${day}`);
};

// 🔧 Format date to DD-MM-YYYY for display
const formatDate = (dateString) => {
  const date = parseDate(dateString);
  if (!date || isNaN(date)) return dateString || "Ukjent dato";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();

  return `${day}.${month}.${year}`;
};



const DECK_LIST_EVENT_TYPES = ["leagueChallenge", "leagueCup"];
const REGULAR_TIME_EVENT_TYPES = ["casual", "casualTrade", "tradeDay"];
const REGISTRATION_TIME_EVENT_TYPES = [
  "preRelease",
  "leagueChallenge",
  "leagueCup",
  "casualTournament",
];

// 🔧 Format event start/end (or registration/start) time for display
const formatTimeInfo = (data) => {
  if (!data) return "";
  if (REGULAR_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
    if (!data.startTime || !data.endTime) return "";
    return `Event Tid: ${data.startTime} - ${data.endTime}`;
  }
  if (REGISTRATION_TIME_EVENT_TYPES.includes(data.typeOfEvent)) {
    if (!data.registrationTime || !data.startTime) return "";
    return `Registrering: ${data.registrationTime} · Start: ${data.startTime}`;
  }
  return "";
};

const chunkArray = (array, size) => {
  const result = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
};

const DeckListCardStatus = ({ eventId, navigate }) => {
  const { user } = getAuthContext();
  const [deckStatus, setDeckStatus] = useState({ submitted: 0, total: 0 });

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

  const allSubmitted = deckStatus.total > 0 && deckStatus.submitted === deckStatus.total;

  return (
    <button
      className={`${styles.deckListBtn}${allSubmitted ? ` ${styles.deckListBtnSubmitted}` : ""}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        navigate(`/event/${eventId}/deck-list-submit`);
      }}
    >
      {allSubmitted ? (
        <><FontAwesomeIcon icon={faCircleCheck} /> {deckStatus.total > 1 ? "Decklister er innlevert" : "Deckliste er innlevert"}</>
      ) : (
        "Lever Deckliste"
      )}
    </button>
  );
};

// Active players out of max, e.g. "12/32 spillere", or "5 påmeldt" when the
// event has no limit. Uses a count query so no player documents are downloaded.
const PlayerCount = ({ eventId, maxPlayerCount }) => {
  const [count, setCount] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getCountFromServer(collection(database, "events", eventId, "activePlayersList"))
      .then((snap) => { if (!cancelled) setCount(snap.data().count); })
      .catch(() => { /* silent */ });
    return () => { cancelled = true; };
  }, [eventId]);

  if (count === null) return null;

  if (!maxPlayerCount) {
    if (count === 0) return null;
    return (
      <p className={styles.playerCount}>
        <FontAwesomeIcon icon={faUsers} /> {count} påmeldt
      </p>
    );
  }

  const isFull = count >= maxPlayerCount;

  return (
    <p className={`${styles.playerCount}${isFull ? ` ${styles.playerCountFull}` : ""}`}>
      <FontAwesomeIcon icon={faUsers} /> {count}/{maxPlayerCount} spillere
      {isFull && (
        <span className={styles.waitlistAvailable}>· Venteliste tilgjengelig</span>
      )}
    </p>
  );
};

// 🧠 Memoized subcomponent for performance

const PAST_EVENTS_PAGE_SIZE = 10;

/** Page numbers to show, with "…" gaps: e.g. 1 … 4 5 6 … 12 */
const getPageItems = (current, total) => {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const items = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) items.push(`gap-${p}`);
    items.push(p);
  });
  return items;
};

const Pagination = ({ page, totalPages, onChange }) => (
  <nav className={styles.pagination} aria-label="Sidenavigasjon">
    <button
      className={styles.pageNavButton}
      onClick={() => onChange(page - 1)}
      disabled={page === 1}
    >
      ‹ Forrige
    </button>
    <div className={styles.pageNumbers}>
      {getPageItems(page, totalPages).map((item) =>
        typeof item === "string" ? (
          <span key={item} className={styles.pageGap}>
            …
          </span>
        ) : (
          <button
            key={item}
            className={`${styles.pageNumber} ${item === page ? styles.pageNumberActive : ""}`}
            onClick={() => onChange(item)}
            aria-current={item === page ? "page" : undefined}
          >
            {item}
          </button>
        ),
      )}
    </div>
    <button
      className={styles.pageNavButton}
      onClick={() => onChange(page + 1)}
      disabled={page === totalPages}
    >
      Neste ›
    </button>
  </nav>
);

const EventList = memo(({ events, status, isAdmin, limit }) => {
  const [visibilityNotification, setVisibilityNotification] = useState(null);
  const [page, setPage] = useState(1);
  const navigate = useNavigate();
  const notificationTimeoutRef = useRef(null);
  const listTopRef = useRef(null);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (notificationTimeoutRef.current) {
        clearTimeout(notificationTimeoutRef.current);
      }
    };
  }, []);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const filteredAndSorted = events
    .filter((item) => {
      // Soft-deleted events only show up under "Nylig slettet"
      if (isEventDeleted(item)) return false;

      const eventDateStr = item.eventData?.eventDate;
      const eventDate = parseDate(eventDateStr);
      if (!eventDate) return false;

      eventDate.setHours(0, 0, 0, 0);

      if (!isAdmin && item.eventData?.isEventHidden) {
        return false;
      }

      return status === "active" ? eventDate >= today : eventDate < today;
    })
    .sort((a, b) => {
      const dateA = parseDate(a.eventData?.eventDate);
      const dateB = parseDate(b.eventData?.eventDate);
      if (!dateA || !dateB) return 0;
      return status === "active" ? dateA - dateB : dateB - dateA;
    });

  // Past events are paginated; active events use the optional `limit`
  const isPaginated = status === "inactive";
  const totalPages = isPaginated
    ? Math.max(1, Math.ceil(filteredAndSorted.length / PAST_EVENTS_PAGE_SIZE))
    : 1;
  const currentPage = Math.min(page, totalPages); // stay valid if events are deleted
  const visibleEvents = isPaginated
    ? filteredAndSorted.slice(
        (currentPage - 1) * PAST_EVENTS_PAGE_SIZE,
        currentPage * PAST_EVENTS_PAGE_SIZE,
      )
    : filteredAndSorted.slice(0, limit);

  const handlePageChange = (newPage) => {
    setPage(newPage);
    listTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (visibleEvents.length === 0) {
    return (
      <p className={styles.noEvents}>
        Ingen {status === "active" ? "aktive" : "tidligere"} eventer funnet.
      </p>
    );
  }

  const handleVisibility = async (e, id, currentValue) => {
    e.preventDefault();
    try {
      const eventRef = doc(database, "events", id);
      await updateDoc(eventRef, {
        "eventData.isEventHidden": !currentValue,
      });

      // Clear existing timeout if it exists
      if (notificationTimeoutRef.current) {
        clearTimeout(notificationTimeoutRef.current);
      }

      setVisibilityNotification(id);
      notificationTimeoutRef.current = setTimeout(() => {
        setVisibilityNotification(null);
        notificationTimeoutRef.current = null;
      }, 2500);
    } catch (error) {
      console.log(error.message);
    }
  };

  return (
    <>
    <ul className={styles.list} ref={listTopRef}>
      {visibleEvents.map((item, index) => {
        const data = item.eventData || {};
        const maxPlayerCount = Number(data.maxPlayerCount) || 0;
        return (
          <Link
            to={`/event/${item.id}`}
            key={item.id}
            className={`${
              status === "active" ? styles.linkActive : styles.linkInactive
            } ${styles.fadeInItem}`}
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <li
              className={
                status === "active"
                  ? styles.listElementActive
                  : styles.listElementInactive
              }
            >
              <div className={styles.eventInfoContainer}>
                <p className={styles.listElementTitle}>{data.eventTitle}</p>
                <div className={styles.eventInfoSubContainer}>
                  {/* <p className={styles.listElementType}>
                    {formatEventType(data.typeOfEvent)}
                  </p> */}
                  <p>{formatDate(data.eventDate)}</p>
                  {formatTimeInfo(data) && <p>{formatTimeInfo(data)}</p>}
                </div>
                {(maxPlayerCount > 0 || isCasualEvent(data.typeOfEvent)) && (
                  <PlayerCount eventId={item.id} maxPlayerCount={maxPlayerCount} />
                )}
              </div>
              <div className={`${styles.listElementDate} `}>
                {status === "active" && DECK_LIST_EVENT_TYPES.includes(data.typeOfEvent) && (
                  <DeckListCardStatus eventId={item.id} navigate={navigate} />
                )}
                {/* Admin Buttons */}
                {isAdmin && (
                  <div className={styles.dateFeaturesContainer}>
                    <div className={styles.visibilityButtonWrapper}>
                      <Button
                        className={`${styles.visibilityButton} ${
                          data.isEventHidden ? styles.hiddenEvent : ""
                        }`}
                        onClick={(e) =>
                          handleVisibility(e, item.id, data.isEventHidden)
                        }
                      >
                        {data.isEventHidden ? (
                          <FontAwesomeIcon icon={faEyeSlash} />
                        ) : (
                          <FontAwesomeIcon icon={faEye} />
                        )}
                      </Button>
                      {visibilityNotification === item.id && (
                        <div className={styles.notificationBubble}>
                          {data.isEventHidden ? "Skjult" : "Synlig"}
                        </div>
                      )}
                    </div>
                    <EditButton id={item.id} documentType={"EVENT"} />
                    <DeleteButton
                      collectionName="events"
                      id={item.id}
                      isDocument={true}
                      itemName={data.eventTitle}
                    />
                  </div>
                )}
              </div>
            </li>
          </Link>
        );
      })}
    </ul>
    {isPaginated && totalPages > 1 && (
      <Pagination
        page={currentPage}
        totalPages={totalPages}
        onChange={handlePageChange}
      />
    )}
    </>
  );
});

// 💀 Skeleton placeholder while loading
const SkeletonList = ({ status }) => (
  <ul className={styles.list}>
    {[1, 2, 3].map((i) => (
      <li
        key={i}
        className={`${
          status === "active"
            ? styles.listElementActive
            : styles.listElementInactive
        } ${styles.skeletonItem}`}
      >
        <div className={styles.eventInfoContainer}>
          <div className={`${styles.skeletonLine} ${styles.skeletonTitle}`} />
          <div className={styles.eventInfoSubContainer}>
            <div className={`${styles.skeletonLine} ${styles.skeletonDate}`} />
          </div>
        </div>
      </li>
    ))}
  </ul>
);

// 🧩 Main component
const FetchEvents = ({ status = "active", limit, hideAdminControls = false }) => {
  const [eventsData, setEventsData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [timedOut, setTimedOut] = useState(false);

  const { isAdmin } = getAuthContext();

  useEffect(() => {
    // Mobile connections can stall without Firestore ever reporting an error,
    // so stop showing the skeleton forever and offer a retry instead.
    const timeout = setTimeout(() => setTimedOut(true), LOADING_TIMEOUT_MS);
    const eventsCollection = collection(database, "events");

    const unsubscribe = onSnapshot(
      eventsCollection,
      (snapshot) => {
        const events = snapshot.docs.map((doc) => ({
          id: doc.id,
          ...doc.data(),
        }));
        clearTimeout(timeout);
        setEventsData(events);
        setLoading(false);
      },
      (error) => {
        console.error("Error fetching events:", error);
        clearTimeout(timeout);
        setLoading(false);
      },
    );

    return () => {
      clearTimeout(timeout);
      unsubscribe();
    };
  }, []);

  if (loading) {
    return timedOut ? <LoadingTimeout /> : <SkeletonList status={status} />;
  }

  return <EventList events={eventsData} status={status} isAdmin={isAdmin && !hideAdminControls} limit={limit} />;
};

export default FetchEvents;
