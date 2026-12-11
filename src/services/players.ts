import {
  addDoc,
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { database } from "../firestoreConfig";
import type { PlayerDoc, PlayerListName } from "../types";

/**
 * The public player register (`players`). Documents have random IDs, so a
 * player is always looked up by its `playerId` field.
 */

export type PlayerWithId = PlayerDoc & { id: string };

/** Everything that may be written to a player document */
export type PlayerFields = Partial<Omit<PlayerDoc, "playerId">>;

const playersRef = () => collection(database, "players");

const EVENT_LISTS: PlayerListName[] = [
  "activePlayersList",
  "waitListedPlayers",
  "removedPlayers",
];

/** Firestore `in` queries accept at most 10 values */
const chunk = <T>(items: T[], size = 10) => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
};

const findPlayerSnap = async (playerId: string) => {
  const snap = await getDocs(query(playersRef(), where("playerId", "==", playerId)));
  return snap.empty ? null : snap.docs[0];
};

/** The player with this Player ID, or null */
export const getPlayer = async (playerId: string): Promise<PlayerWithId | null> => {
  const snap = await findPlayerSnap(playerId);
  return snap ? { id: snap.id, ...(snap.data() as PlayerDoc) } : null;
};

export const listPlayers = async (): Promise<PlayerWithId[]> => {
  const snap = await getDocs(playersRef());
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as PlayerDoc) }));
};

/** All players with these Player IDs (any order; unknown IDs are skipped) */
export const getPlayersByIds = async (playerIds: string[]): Promise<PlayerDoc[]> => {
  const players: PlayerDoc[] = [];
  for (const ids of chunk(playerIds)) {
    const snap = await getDocs(query(playersRef(), where("playerId", "in", ids)));
    players.push(...snap.docs.map((d) => d.data() as PlayerDoc));
  }
  return players;
};

/** Add a new player document */
export const addPlayer = (playerId: string, fields: PlayerFields) =>
  addDoc(playersRef(), { playerId, ...fields, joinedAt: serverTimestamp() });

/** Update a player document by its document ID */
export const updatePlayerDoc = (docId: string, fields: PlayerFields & { playerId?: string }) =>
  updateDoc(doc(database, "players", docId), fields);

export const deletePlayerDoc = (docId: string) => deleteDoc(doc(database, "players", docId));

/**
 * Update the player with this Player ID, or create it when there is none.
 * Exactly the given fields are written, so the security rules see the same
 * changes as before.
 */
export const upsertPlayer = async (playerId: string, fields: PlayerFields) => {
  const existing = await findPlayerSnap(playerId);
  if (existing) await updateDoc(existing.ref, fields);
  else await addPlayer(playerId, fields);
};

/** Update the player with this Player ID, if there is one */
export const updatePlayerIfExists = async (playerId: string, fields: PlayerFields) => {
  const existing = await findPlayerSnap(playerId);
  if (existing) await updateDoc(existing.ref, fields);
};

/** Mark a Player ID as belonging to this account (or one of its family members) */
export const claimPlayerId = (
  playerId: string,
  uid: string,
  familyMemberId: string | null = null,
  details: PlayerFields = {},
) =>
  upsertPlayer(playerId, {
    claimedByUid: uid,
    claimedByFamilyMemberId: familyMemberId,
    ...details,
  });

/** Release a Player ID claim */
export const unclaimPlayerId = (playerId: string) =>
  updatePlayerIfExists(playerId, { claimedByUid: null, claimedByFamilyMemberId: null });

/**
 * Is this Player ID already claimed by someone else? Without `myUid` any
 * claim counts. With it, the account's own main profile doesn't count, but
 * its family members do (one Player ID per person).
 */
export const isPlayerIdTaken = async (playerId: string, myUid?: string) => {
  const snap = await getDocs(query(playersRef(), where("playerId", "==", playerId)));
  return snap.docs.some((d) => {
    const data = d.data() as PlayerDoc;
    if (!data.claimedByUid) return false;
    if (!myUid || data.claimedByUid !== myUid) return true;
    return data.claimedByFamilyMemberId != null;
  });
};

/**
 * Move this account's main claim from one Player ID to another, keeping the
 * player register tidy: an existing document for the new ID is claimed (and
 * the old one released), otherwise the old document is renamed, otherwise a
 * new one is created.
 */
export const moveOwnClaim = async (
  oldPlayerId: string,
  newPlayerId: string,
  uid: string,
  details: PlayerFields,
) => {
  const claim = { claimedByUid: uid, claimedByFamilyMemberId: null, ...details };
  const newSnap = await findPlayerSnap(newPlayerId);
  if (newSnap) {
    await updateDoc(newSnap.ref, claim);
    await unclaimPlayerId(oldPlayerId);
    return;
  }
  const oldSnap = await findPlayerSnap(oldPlayerId);
  if (oldSnap) await updateDoc(oldSnap.ref, { playerId: newPlayerId, ...claim });
  else await addPlayer(newPlayerId, claim);
};

/** Change a Player ID on every event sign-up (active, waitlist and removed) */
export const renamePlayerIdInEvents = async (oldPlayerId: string, newPlayerId: string) => {
  const eventsSnap = await getDocs(collection(database, "events"));
  for (const eventDoc of eventsSnap.docs) {
    for (const listName of EVENT_LISTS) {
      const snap = await getDocs(
        query(collection(eventDoc.ref, listName), where("playerId", "==", oldPlayerId)),
      );
      for (const d of snap.docs) {
        await updateDoc(d.ref, { playerId: newPlayerId });
      }
    }
  }
};

/** Change a Player ID on the user accounts that have it as their own */
export const renamePlayerIdInUsers = async (oldPlayerId: string, newPlayerId: string) => {
  const snap = await getDocs(
    query(collection(database, "users"), where("playerId", "==", oldPlayerId)),
  );
  for (const d of snap.docs) {
    await updateDoc(d.ref, { playerId: newPlayerId });
  }
};

/** Remove a player from the active list and waitlist of every event */
export const removePlayerFromAllEvents = async (playerId: string) => {
  for (const listName of ["activePlayersList", "waitListedPlayers"]) {
    const snap = await getDocs(
      query(collectionGroup(database, listName), where("playerId", "==", playerId)),
    );
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
    }
  }
};
