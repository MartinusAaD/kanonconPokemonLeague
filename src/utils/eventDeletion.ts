import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { deleteObject, listAll, ref } from "firebase/storage";
import { database, storage } from "../firestoreConfig";
import type { EventWithId, PlayerListName } from "../types";

/** How long a deleted event can be restored before it is removed for good */
export const EVENT_RETENTION_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const PLAYER_LISTS: PlayerListName[] = ["activePlayersList", "waitListedPlayers", "removedPlayers"];

// A pending serverTimestamp() reads as null locally, so check for presence
// rather than truthiness — otherwise a just-deleted event flickers back in.
export const isEventDeleted = (event: object | null | undefined) =>
  Boolean(event) && "deletedAt" in event!;

const deletedAtMs = (event: { deletedAt?: unknown } | null | undefined) => {
  const value = event?.deletedAt;
  if (!value) return null;
  if (typeof value === "object" && "toMillis" in value && typeof value.toMillis === "function") {
    return value.toMillis() as number;
  }
  const parsed = new Date(value as string | number | Date).getTime();
  return Number.isNaN(parsed) ? null : parsed;
};

/** Whole days left before the event is purged (0 = purged on next cleanup) */
export const daysUntilPurge = (event: { deletedAt?: unknown } | null | undefined) => {
  const deletedMs = deletedAtMs(event);
  // A just-deleted event can briefly have no server time yet
  if (deletedMs === null) return EVENT_RETENTION_DAYS;
  const remaining = deletedMs + EVENT_RETENTION_DAYS * DAY_MS - Date.now();
  return Math.max(0, Math.ceil(remaining / DAY_MS));
};

/** Move an event to "recently deleted" — everything stays restorable */
export const softDeleteEvent = (eventId: string) =>
  updateDoc(doc(database, "events", eventId), { deletedAt: serverTimestamp() });

export const restoreEvent = (eventId: string) =>
  updateDoc(doc(database, "events", eventId), { deletedAt: deleteField() });

/**
 * Permanently delete an event and everything that belongs to it:
 * player lists, uploaded decklist files, short links and the event itself.
 */
export const purgeEvent = async (eventId: string) => {
  const eventRef = doc(database, "events", eventId);

  for (const listName of PLAYER_LISTS) {
    const snap = await getDocs(collection(eventRef, listName));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
  }

  try {
    const { prefixes } = await listAll(ref(storage, `deckLists/${eventId}`));
    for (const playerFolder of prefixes) {
      const { items } = await listAll(playerFolder);
      await Promise.all(items.map((item) => deleteObject(item)));
    }
  } catch (storageErr) {
    console.error("Storage cleanup failed for event", eventId, storageErr);
  }

  try {
    const linksSnap = await getDocs(
      query(collection(database, "shortLinks"), where("eventId", "==", eventId)),
    );
    await Promise.all(linksSnap.docs.map((d) => deleteDoc(d.ref)));
  } catch (linkErr) {
    console.error("Short link cleanup failed for event", eventId, linkErr);
  }

  await deleteDoc(eventRef);
};

/** Purge every deleted event whose retention period has run out */
export const purgeExpiredEvents = async (events: EventWithId[]) => {
  const expired = events.filter((event) => {
    const deletedMs = deletedAtMs(event);
    return (
      deletedMs !== null &&
      Date.now() - deletedMs > EVENT_RETENTION_DAYS * DAY_MS
    );
  });
  for (const event of expired) {
    try {
      await purgeEvent(event.id);
    } catch (error) {
      console.error("Could not purge expired event", event.id, error);
    }
  }
  return expired.length;
};
