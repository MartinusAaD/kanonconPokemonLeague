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
import type { DocumentReference } from "firebase/firestore";
import type { EventData, PlayerListEntry } from "../types";

/** What the sign-up forms collect for one person */
export interface SignupPlayer {
  playerId?: string | null;
  firstName: string;
  lastName: string;
  birthYear: string;
  email?: string;
  phoneNumber?: string;
}

export interface RegisterResult {
  success: boolean;
  message: string;
  active?: boolean;
  alreadyRegistered?: boolean;
}

/** Event types where active players must hand in a deck list */
export const DECK_LIST_EVENT_TYPES: string[] = ["leagueChallenge", "leagueCup"];

/**
 * Casual days: signing up only shows who is coming. Email and mobile are
 * optional, and the player limit is optional (none = no waitlist).
 */
export const CASUAL_EVENT_TYPES: string[] = ["casual", "casualTrade", "tradeDay"];

export const isCasualEvent = (typeOfEvent: string | null | undefined) =>
  CASUAL_EVENT_TYPES.includes(typeOfEvent ?? "");

/** The event's player limit, or Infinity when none is set */
export const getMaxPlayers = (
  eventData: Pick<EventData, "maxPlayerCount"> | null | undefined,
) => {
  const max = Number(eventData?.maxPlayerCount);
  return max > 0 ? max : Infinity;
};

/**
 * On casual days you can sign up without a Player ID. Such a sign-up gets a
 * list ID starting with "guest-" and keeps the name on the sign-up itself
 * (`guest: { firstName, lastName, birthYear }`), so the public player
 * register only ever holds real Player IDs.
 */
export const GUEST_ID_PREFIX = "guest-";

export const isGuestId = (id: string | null | undefined) => String(id ?? "").startsWith(GUEST_ID_PREFIX);

/**
 * Fixed list ID for someone on a logged-in account without a Player ID, so
 * they can't be signed up twice and the account can withdraw them again.
 */
export const accountGuestId = (uid: string, familyMemberId?: string | null) =>
  `${GUEST_ID_PREFIX}${uid}${familyMemberId ? `-${familyMemberId}` : ""}`;

const newGuestId = () =>
  GUEST_ID_PREFIX + crypto.randomUUID().replace(/-/g, "").slice(0, 16);

const sameText = (a: unknown, b: unknown) =>
  String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();

/** Deck lists can be handed in until the end of the event day */
export const isDeckListDeadlinePassed = (eventDate: string | null | undefined) => {
  if (!eventDate) return false;
  const end = new Date(eventDate);
  end.setHours(23, 59, 59, 999);
  return new Date() > end;
};

/**
 * Attempt to register a single player for an event.
 * Returns { success: boolean, message: string, active?: boolean, alreadyRegistered?: boolean }
 */
export const registerSinglePlayer = async (
  eventRef: DocumentReference,
  playerData: SignupPlayer,
  maxPlayers: number,
): Promise<RegisterResult> => {
  const { firstName, lastName, birthYear, email, phoneNumber } = playerData;
  const enteredId = String(playerData.playerId ?? "").trim();
  // No Player ID (only allowed on casual days): a guest sign-up
  const isGuest = !enteredId || isGuestId(enteredId);
  const playerId = enteredId || newGuestId();

  if (!isGuest) {
    await savePlayer({ playerId, firstName, lastName, birthYear, email, phoneNumber });
  }

  const activeRef = collection(eventRef, "activePlayersList");
  const waitlistRef = collection(eventRef, "waitListedPlayers");
  const [activeSnap, waitSnap] = await Promise.all([
    getDocs(activeRef),
    getDocs(waitlistRef),
  ]);

  // Already signed up? Guests have no Player ID, so match on name + birth year
  const entries = [...activeSnap.docs, ...waitSnap.docs].map((d) => d.data() as PlayerListEntry);
  const alreadyRegistered = entries.some(
    (entry) =>
      entry.playerId === playerId ||
      (isGuest &&
        entry.guest &&
        sameText(entry.guest.firstName, firstName) &&
        sameText(entry.guest.lastName, lastName) &&
        sameText(entry.guest.birthYear, birthYear)),
  );
  if (alreadyRegistered) {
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

  const goesActive = activeSnap.size < maxPlayers && waitSnap.size === 0;

  // Document ID = playerId, so a double-tap or a retry can't create a second
  // entry for the same player (the repeat write is rejected as an update).
  await setDoc(doc(goesActive ? activeRef : waitlistRef, playerId), {
    playerId,
    joinedAt: serverTimestamp(),
    ...(isGuest && {
      guest: {
        firstName: String(firstName ?? "").trim(),
        lastName: String(lastName ?? "").trim(),
        birthYear: String(birthYear ?? "").trim(),
      },
    }),
  });

  return goesActive
    ? {
        success: true,
        active: true,
        message:
          maxPlayers === Infinity
            ? `${firstName} ${lastName} er påmeldt!`
            : `${firstName} ${lastName} er påmeldt som aktiv spiller!`,
      }
    : {
        success: true,
        active: false,
        message: `${firstName} ${lastName} ble lagt til i ventelisten.`,
      };
};

/** Create or update the public player document, plus private contact info */
const savePlayer = async ({
  playerId,
  firstName,
  lastName,
  birthYear,
  email,
  phoneNumber,
}: SignupPlayer & { playerId: string }) => {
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

  // Contact info goes to the private, admin-only collection. Only what was
  // filled in is written, so a blank field never wipes earlier contact info.
  if (email || phoneNumber) {
    await saveContact(playerId, { email, phoneNumber }, { keepExisting: true });
  }
};
