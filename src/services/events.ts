import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { database } from "../firestoreConfig";
import type {
  EventData,
  EventDoc,
  EventWithId,
  GuestInfo,
  PlayerListEntry,
  PlayerListName,
} from "../types";

/** Events (`events/{id}`), their sign-up lists and short links */

/** A sign-up together with its document ID */
export type ListEntryWithId = PlayerListEntry & { docId: string };

const PLAYER_LISTS: PlayerListName[] = ["activePlayersList", "waitListedPlayers", "removedPlayers"];

const eventRef = (eventId: string) => doc(database, "events", eventId);
const listRef = (eventId: string, listName: PlayerListName) =>
  collection(eventRef(eventId), listName);

// ── Event documents ─────────────────────────────────────────────────────────

/** The event, or null when it doesn't exist */
export const getEvent = async (eventId: string): Promise<EventDoc | null> => {
  const snap = await getDoc(eventRef(eventId));
  return snap.exists() ? (snap.data() as EventDoc) : null;
};

/** Live updates of one event (null = it doesn't exist). Returns the unsubscribe function. */
export const subscribeEvent = (
  eventId: string,
  onChange: (event: EventWithId | null) => void,
  onError?: (error: Error) => void,
) =>
  onSnapshot(
    eventRef(eventId),
    (snap) => onChange(snap.exists() ? { id: snap.id, ...(snap.data() as EventDoc) } : null),
    onError,
  );

/** Live updates of all events. Returns the unsubscribe function. */
export const subscribeEvents = (
  onChange: (events: EventWithId[]) => void,
  onError: (error: Error) => void,
) =>
  onSnapshot(
    collection(database, "events"),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...(d.data() as EventDoc) }))),
    onError,
  );

/**
 * Live updates of the soft-deleted events. `fromServer` is false while the
 * list only comes from the local cache.
 */
export const subscribeDeletedEvents = (
  onChange: (events: EventWithId[], fromServer: boolean) => void,
  onError: (error: Error) => void,
) =>
  onSnapshot(
    query(collection(database, "events"), where("deletedAt", "!=", null)),
    (snap) =>
      onChange(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as EventDoc) })),
        !snap.metadata.fromCache,
      ),
    onError,
  );

export const createEvent = (eventData: EventData) =>
  addDoc(collection(database, "events"), { eventData, createdAt: serverTimestamp() });

export const updateEventData = (eventId: string, eventData: EventData) =>
  updateDoc(eventRef(eventId), { eventData });

export const setEventHidden = (eventId: string, hidden: boolean) =>
  updateDoc(eventRef(eventId), { "eventData.isEventHidden": hidden });

/** Save the professors' deck check state (picked and checked players) */
export const saveDeckCheck = (
  eventId: string,
  state: { picks?: string[]; done?: string[] },
) =>
  updateDoc(eventRef(eventId), {
    ...(state.picks && { deckCheckPicks: state.picks }),
    ...(state.done && { deckCheckDone: state.done }),
  });

// ── Short links (kcpl.no/abc12) ─────────────────────────────────────────────

const SHORT_LINK_BASE = "https://kcpl.no/";

/** Create a short link for the event and store it on the event; returns the URL */
export const createShortLink = async (eventId: string) => {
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

  await setDoc(doc(database, "shortLinks", slug), { eventId });
  const url = `${SHORT_LINK_BASE}${slug}`;
  await updateDoc(eventRef(eventId), { shortUrl: url });
  return url;
};

/** The event a short link points to, or null */
export const resolveShortLink = async (slug: string) => {
  const snap = await getDoc(doc(database, "shortLinks", slug));
  return snap.exists() ? (snap.data().eventId as string) : null;
};

// ── Sign-up lists ───────────────────────────────────────────────────────────

/** Number of active players, without downloading the sign-ups */
export const countActivePlayers = async (eventId: string) => {
  const snap = await getCountFromServer(listRef(eventId, "activePlayersList"));
  return snap.data().count;
};

export const getListEntries = async (
  eventId: string,
  listName: PlayerListName,
): Promise<ListEntryWithId[]> => {
  const snap = await getDocs(listRef(eventId, listName));
  return snap.docs.map((d) => ({ docId: d.id, ...(d.data() as PlayerListEntry) }));
};

/** This player's sign-up in the list, or null */
export const findListEntry = async (
  eventId: string,
  listName: PlayerListName,
  playerId: string,
): Promise<ListEntryWithId | null> => {
  const snap = await getDocs(query(listRef(eventId, listName), where("playerId", "==", playerId)));
  if (snap.empty) return null;
  return { docId: snap.docs[0].id, ...(snap.docs[0].data() as PlayerListEntry) };
};

/**
 * Live updates of one sign-up list. Pending server times are estimated, so a
 * new sign-up sorts correctly right away. Returns the unsubscribe function.
 */
export const subscribeList = (
  eventId: string,
  listName: PlayerListName,
  onChange: (entries: ListEntryWithId[]) => void,
  onError?: (error: Error) => void,
) =>
  onSnapshot(
    listRef(eventId, listName),
    (snap) =>
      onChange(
        snap.docs.map((d) => ({
          docId: d.id,
          ...(d.data({ serverTimestamps: "estimate" }) as PlayerListEntry),
        })),
      ),
    onError,
  );

/** How many of these players are active, and how many of those handed in a deck list */
export const countSubmittedDeckLists = async (eventId: string, playerIds: string[]) => {
  let total = 0;
  let submitted = 0;
  for (let i = 0; i < playerIds.length; i += 10) {
    const snap = await getDocs(
      query(listRef(eventId, "activePlayersList"), where("playerId", "in", playerIds.slice(i, i + 10))),
    );
    snap.docs.forEach((d) => {
      total++;
      if ((d.data() as PlayerListEntry).deckList) submitted++;
    });
  }
  return { submitted, total };
};

/** Tick "arrived" or "deck list received" on the attendance page */
export const setAttendanceField = (
  eventId: string,
  docId: string,
  field: "arrived" | "deckListReceived",
  value: boolean,
) => updateDoc(doc(listRef(eventId, "activePlayersList"), docId), { [field]: value });

/**
 * Move a player between two lists in one atomic batch, so the player is
 * never in both lists (or neither) if something fails halfway.
 */
export const movePlayerBetweenLists = async (
  eventId: string,
  playerId: string,
  fromName: PlayerListName,
  toName: PlayerListName,
) => {
  const fromRef = listRef(eventId, fromName);
  const toRef = listRef(eventId, toName);
  const [fromSnap, toSnap] = await Promise.all([
    getDocs(query(fromRef, where("playerId", "==", playerId))),
    getDocs(query(toRef, where("playerId", "==", playerId))),
  ]);
  if (fromSnap.empty) return; // player not in the source list

  const batch = writeBatch(database);
  fromSnap.docs.forEach((d) => batch.delete(d.ref));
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

/**
 * A professor removes a player from every list of the event. With
 * `removedByUid` the player is kept in removedPlayers. Returns the list the
 * player was signed up in (null if only in removedPlayers or nowhere).
 */
export const removePlayerFromEvent = async (
  eventId: string,
  playerId: string,
  { moveToRemoved, removedByUid }: { moveToRemoved: boolean; removedByUid: string | null },
) => {
  let fromList: PlayerListName | null = null;
  let guest: GuestInfo | null = null; // name of a sign-up without Player ID, kept when moved
  for (const listName of PLAYER_LISTS) {
    const snap = await getDocs(query(listRef(eventId, listName), where("playerId", "==", playerId)));
    if (!snap.empty && listName !== "removedPlayers" && !fromList) fromList = listName;
    for (const d of snap.docs) {
      guest = guest ?? (d.data() as PlayerListEntry).guest ?? null;
      await deleteDoc(d.ref);
    }
  }

  if (moveToRemoved) {
    await addDoc(listRef(eventId, "removedPlayers"), {
      playerId,
      joinedAt: new Date(),
      removedBy: "admin",
      removedByUid,
      ...(guest && { guest }),
    });
  }
  return fromList;
};
