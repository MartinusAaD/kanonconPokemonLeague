import { useEffect, useRef, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faChevronUp,
  faRotateLeft,
  faTrash,
} from "@fortawesome/free-solid-svg-icons";
import styles from "./DeletedEvents.module.css";
import { database } from "../../firestoreConfig";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog";
import {
  EVENT_RETENTION_DAYS,
  daysUntilPurge,
  purgeEvent,
  purgeExpiredEvents,
  restoreEvent,
} from "../../utils/eventDeletion";
import type { EventDoc, EventWithId } from "../../types";

const formatEventDate = (str: string | undefined) => {
  if (!str) return "Ukjent dato";
  const parts = str.split("-");
  if (parts.length !== 3) return str;
  return parts[0].length === 4 ? parts.reverse().join(".") : parts.join(".");
};

/**
 * Admin-only list of soft-deleted events. Events can be restored for
 * EVENT_RETENTION_DAYS days; expired ones are purged when this list loads.
 */
const DeletedEvents = () => {
  const [events, setEvents] = useState<EventWithId[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toPurge, setToPurge] = useState<EventWithId | null>(null);
  const [error, setError] = useState("");
  const hasRunCleanup = useRef(false);

  useEffect(() => {
    const deletedQuery = query(
      collection(database, "events"),
      where("deletedAt", "!=", null),
    );
    const unsubscribe = onSnapshot(
      deletedQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as EventDoc) }));
        setEvents(list);

        // Remove events whose 7 days are up — once per page load
        if (!hasRunCleanup.current && !snapshot.metadata.fromCache) {
          hasRunCleanup.current = true;
          purgeExpiredEvents(list);
        }
      },
      (err) => console.error("Could not load deleted events:", err),
    );
    return () => unsubscribe();
  }, []);

  const handleRestore = async (eventId: string) => {
    setBusyId(eventId);
    setError("");
    try {
      await restoreEvent(eventId);
    } catch (err) {
      console.error(err);
      setError("Kunne ikke gjenopprette eventet.");
    } finally {
      setBusyId(null);
    }
  };

  const handlePurge = async () => {
    const event = toPurge;
    setToPurge(null);
    if (!event) return;
    setBusyId(event.id);
    setError("");
    try {
      await purgeEvent(event.id);
    } catch (err) {
      console.error(err);
      setError("Kunne ikke slette eventet permanent.");
    } finally {
      setBusyId(null);
    }
  };

  if (events.length === 0) return null;

  const sorted = [...events].sort((a, b) => daysUntilPurge(a) - daysUntilPurge(b));

  return (
    <section className={styles.wrapper}>
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
      >
        <span>
          Nylig slettet <span className={styles.count}>{events.length}</span>
        </span>
        <FontAwesomeIcon icon={isOpen ? faChevronUp : faChevronDown} />
      </button>

      {isOpen && (
        <>
          <p className={styles.hint}>
            Slettede eventer kan gjenopprettes i {EVENT_RETENTION_DAYS} dager.
            Deretter slettes de permanent sammen med påmeldinger og decklister.
          </p>
          {error && <p className={styles.error}>{error}</p>}
          <ul className={styles.list}>
            {sorted.map((event) => {
              const days = daysUntilPurge(event);
              const isBusy = busyId === event.id;
              return (
                <li key={event.id} className={styles.item}>
                  <div className={styles.info}>
                    <p className={styles.title}>
                      {event.eventData?.eventTitle || "(uten tittel)"}
                    </p>
                    <p className={styles.meta}>
                      {formatEventDate(event.eventData?.eventDate)} ·{" "}
                      {days === 0
                        ? "slettes snart"
                        : `${days} ${days === 1 ? "dag" : "dager"} igjen`}
                    </p>
                  </div>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.restoreBtn}
                      onClick={() => handleRestore(event.id)}
                      disabled={isBusy}
                    >
                      <FontAwesomeIcon icon={faRotateLeft} /> Gjenopprett
                    </button>
                    <button
                      type="button"
                      className={styles.purgeBtn}
                      onClick={() => setToPurge(event)}
                      disabled={isBusy}
                      title="Slett permanent"
                      aria-label="Slett permanent"
                    >
                      <FontAwesomeIcon icon={faTrash} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ConfirmDialog
        isOpen={toPurge !== null}
        message={`Slette "${toPurge?.eventData?.eventTitle ?? "eventet"}" permanent? Påmeldinger og decklister slettes også, og dette kan ikke angres.`}
        onConfirm={handlePurge}
        onCancel={() => setToPurge(null)}
        countdownSeconds={3}
        danger
      />
    </section>
  );
};

export default DeletedEvents;
