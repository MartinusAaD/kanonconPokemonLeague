import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { database, functions } from "../firestoreConfig";

const withdrawCallable = httpsCallable(functions, "withdrawFromEvent");
const notifyProfessorRemovalCallable = httpsCallable(functions, "notifyProfessorRemoval");

/**
 * Tell the professors' Discord that a professor removed a player.
 * Fire-and-forget: a failed message never blocks the removal.
 */
export const notifyProfessorRemoval = (eventId, playerId, fromList) =>
  notifyProfessorRemovalCallable({ eventId, playerId, fromList }).catch((error) =>
    console.error("Could not send Discord message:", error),
  );

/**
 * A logged-in user withdraws themselves or a family member from an event.
 * Runs on the server (Cloud Function), which also notifies the professors
 * in Discord. Throws an Error with a Norwegian message on failure.
 */
export const withdrawFromEvent = async (eventId, playerId) => {
  try {
    const result = await withdrawCallable({ eventId, playerId });
    return result.data;
  } catch (error) {
    // Messages from the function are already in Norwegian
    const message =
      error?.code && error.code !== "functions/internal"
        ? error.message
        : "Noe gikk galt. Prøv igjen, eller kontakt en professor.";
    throw new Error(message);
  }
};

/** Log a removal done by a professor, so it counts in the statistics */
export const logAdminRemoval = (eventId, playerId, fromList, adminUid) =>
  addDoc(collection(database, "withdrawals"), {
    playerId,
    eventId,
    fromList,
    by: "admin",
    byUid: adminUid,
    at: serverTimestamp(),
  });
