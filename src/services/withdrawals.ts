import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { database, functions } from "../firestoreConfig";
import { getErrorCode, getErrorMessage } from "../utils/errors";
import type { PlayerListName } from "../types";

interface WithdrawRequest {
  eventId: string;
  playerId: string;
}

interface RemovalNotice extends WithdrawRequest {
  fromList: PlayerListName;
}

const withdrawCallable = httpsCallable<WithdrawRequest, unknown>(functions, "withdrawFromEvent");
const notifyProfessorRemovalCallable = httpsCallable<RemovalNotice, unknown>(functions, "notifyProfessorRemoval");

/**
 * Tell the professors' Discord that a professor removed a player.
 * Fire-and-forget: a failed message never blocks the removal.
 */
export const notifyProfessorRemoval = (
  eventId: string,
  playerId: string,
  fromList: PlayerListName,
) =>
  notifyProfessorRemovalCallable({ eventId, playerId, fromList }).catch((error) =>
    console.error("Could not send Discord message:", error),
  );

/**
 * A logged-in user withdraws themselves or a family member from an event.
 * Runs on the server (Cloud Function), which also notifies the professors
 * in Discord. Throws an Error with a Norwegian message on failure.
 */
export const withdrawFromEvent = async (eventId: string, playerId: string) => {
  try {
    const result = await withdrawCallable({ eventId, playerId });
    return result.data;
  } catch (error) {
    // Messages from the function are already in Norwegian
    const code = getErrorCode(error);
    const message =
      code && code !== "functions/internal"
        ? getErrorMessage(error)
        : "Noe gikk galt. Prøv igjen, eller kontakt en professor.";
    throw new Error(message);
  }
};

/** Log a removal done by a professor, so it counts in the statistics */
export const logAdminRemoval = (
  eventId: string,
  playerId: string,
  fromList: PlayerListName,
  adminUid: string,
) =>
  addDoc(collection(database, "withdrawals"), {
    playerId,
    eventId,
    fromList,
    by: "admin",
    byUid: adminUid,
    at: serverTimestamp(),
  });
