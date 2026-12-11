import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  updateDoc,
} from "firebase/firestore";
import { database } from "../firestoreConfig";
import { toMs } from "../utils/time";
import type { SavedDeck } from "../types";

/** Decks saved from the Deck Builder (`users/{uid}/decklists`) */

export type SavedDeckWithId = SavedDeck & { id: string };

const decksRef = (uid: string) => collection(database, "users", uid, "decklists");

const newestFirst = (decks: SavedDeckWithId[]) =>
  decks.sort((a, b) => (toMs(b.updatedAt) ?? 0) - (toMs(a.updatedAt) ?? 0));

/** The saved deck, or null when it doesn't exist */
export const getSavedDeck = async (uid: string, deckId: string): Promise<SavedDeck | null> => {
  const snap = await getDoc(doc(decksRef(uid), deckId));
  return snap.exists() ? (snap.data() as SavedDeck) : null;
};

/** All saved decks, most recently changed first */
export const listSavedDecks = async (uid: string): Promise<SavedDeckWithId[]> => {
  const snap = await getDocs(decksRef(uid));
  return newestFirst(snap.docs.map((d) => ({ id: d.id, ...(d.data() as SavedDeck) })));
};

/** Live list of saved decks, most recently changed first. Returns the unsubscribe function. */
export const subscribeSavedDecks = (
  uid: string,
  onChange: (decks: SavedDeckWithId[]) => void,
  onError: (error: Error) => void,
) =>
  onSnapshot(
    decksRef(uid),
    (snap) => onChange(newestFirst(snap.docs.map((d) => ({ id: d.id, ...(d.data() as SavedDeck) })))),
    onError,
  );

/** Save a new deck; returns its ID */
export const createSavedDeck = async (uid: string, deck: Omit<SavedDeck, "createdAt">) => {
  const ref = await addDoc(decksRef(uid), { ...deck, createdAt: new Date() });
  return ref.id;
};

export const updateSavedDeck = (uid: string, deckId: string, deck: Omit<SavedDeck, "createdAt">) =>
  updateDoc(doc(decksRef(uid), deckId), deck);

export const deleteSavedDeck = (uid: string, deckId: string) => deleteDoc(doc(decksRef(uid), deckId));
