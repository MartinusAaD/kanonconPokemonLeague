import { doc, updateDoc } from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { database, storage } from "../firestoreConfig";
import type { DeckListSubmission } from "../types";

/**
 * Deck lists handed in for an event. They live on the player's sign-up in
 * activePlayersList; uploaded files go to Storage under deckLists/.
 */

const signupRef = (eventId: string, signupDocId: string) =>
  doc(database, "events", eventId, "activePlayersList", signupDocId);

const filePathFor = (eventId: string, playerId: string) =>
  `deckLists/${eventId}/${playerId}/decklist`;

export const submitTextDeckList = async (
  eventId: string,
  signupDocId: string,
  { text, fromBuilder }: { text: string; fromBuilder: boolean },
) =>
  updateDoc(signupRef(eventId, signupDocId), {
    deckListReceived: true,
    deckList: {
      type: "text",
      text,
      source: fromBuilder ? "deckBuilder" : "manual",
      uploadedAt: new Date(),
    },
  });

export const submitFileDeckList = async (
  eventId: string,
  signupDocId: string,
  playerId: string,
  file: File,
) => {
  const filePath = filePathFor(eventId, playerId);
  await uploadBytes(ref(storage, filePath), file, { contentType: file.type });
  await updateDoc(signupRef(eventId, signupDocId), {
    deckListReceived: true,
    deckList: {
      type: "file",
      filePath,
      fileName: file.name,
      fileType: file.type,
      uploadedAt: new Date(),
    },
  });
};

/** Delete a previously uploaded deck list file (no error if it is already gone) */
export const deleteDeckListFile = async (eventId: string, playerId: string) => {
  try {
    await deleteObject(ref(storage, filePathFor(eventId, playerId)));
  } catch {
    // The file may already be gone
  }
};

/** Make sure an uploaded deck list has a download link, so it can be shown */
export const withFileUrl = async (deckList: DeckListSubmission): Promise<DeckListSubmission> => {
  if (deckList.type !== "file" || deckList.fileUrl || !deckList.filePath) return deckList;
  return { ...deckList, fileUrl: await getDownloadURL(ref(storage, deckList.filePath)) };
};
