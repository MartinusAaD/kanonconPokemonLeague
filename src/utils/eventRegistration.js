import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { database } from "../firestoreConfig";
import { saveContact } from "./contactUtils";

/** Event types where active players must hand in a deck list */
export const DECK_LIST_EVENT_TYPES = ["leagueChallenge", "leagueCup"];

/** Deck lists can be handed in until the end of the event day */
export const isDeckListDeadlinePassed = (eventDate) => {
  if (!eventDate) return false;
  const end = new Date(eventDate);
  end.setHours(23, 59, 59, 999);
  return new Date() > end;
};

/**
 * Attempt to register a single player for an event.
 * Returns { success: boolean, message: string, active?: boolean, alreadyRegistered?: boolean }
 */
export const registerSinglePlayer = async (eventRef, playerData, maxPlayers) => {
  const { playerId, firstName, lastName, birthYear, email, phoneNumber } =
    playerData;

  // Upsert the public player document (name/birth year only — no contact info)
  const playersRef = collection(database, "players");
  const playerQuery = query(playersRef, where("playerId", "==", playerId));
  const playerSnap = await getDocs(playerQuery);

  if (playerSnap.empty) {
    await addDoc(playersRef, {
      playerId,
      firstName,
      lastName,
      birthYear,
      joinedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(playerSnap.docs[0].ref, {
      firstName,
      lastName,
      birthYear,
    });
  }

  // Contact info goes to the private, admin-only collection
  if (email || phoneNumber) {
    await saveContact(playerId, { email, phoneNumber });
  }

  // Check if already registered
  const activeRef = collection(eventRef, "activePlayersList");
  const waitlistRef = collection(eventRef, "waitListedPlayers");
  const [activeSnap, waitSnap] = await Promise.all([
    getDocs(query(activeRef, where("playerId", "==", playerId))),
    getDocs(query(waitlistRef, where("playerId", "==", playerId))),
  ]);

  if (!activeSnap.empty || !waitSnap.empty) {
    return {
      success: false,
      alreadyRegistered: true,
      message: `${firstName} ${lastName} er allerede påmeldt dette eventet.`,
    };
  }

  // Remove from removedPlayers if they were previously removed
  const removedRef = collection(eventRef, "removedPlayers");
  const removedSnap = await getDocs(
    query(removedRef, where("playerId", "==", playerId)),
  );
  for (const removedDoc of removedSnap.docs) {
    await deleteDoc(removedDoc.ref);
  }

  const [activeCountSnap, waitCountSnap] = await Promise.all([
    getDocs(activeRef),
    getDocs(waitlistRef),
  ]);
  const activeCount = activeCountSnap.size;
  const waitlistCount = waitCountSnap.size;
  const goesActive = activeCount < maxPlayers && waitlistCount === 0;

  // Document ID = playerId, so a double-tap or a retry can't create a second
  // entry for the same player (the repeat write is rejected as an update).
  await setDoc(doc(goesActive ? activeRef : waitlistRef, playerId), {
    playerId,
    joinedAt: serverTimestamp(),
  });

  return goesActive
    ? {
        success: true,
        active: true,
        message: `${firstName} ${lastName} er påmeldt som aktiv spiller!`,
      }
    : {
        success: true,
        active: false,
        message: `${firstName} ${lastName} ble lagt til i ventelisten.`,
      };
};
