import { initializeApp } from "firebase-admin/app";
import {
  type DocumentReference,
  FieldValue,
  getFirestore,
} from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { defineSecret } from "firebase-functions/params";
import { type CallableRequest, HttpsError, onCall } from "firebase-functions/v2/https";

initializeApp();
const db = getFirestore();

// Webhook link for the private professor channel in Discord.
// Set once with: npx firebase functions:secrets:set DISCORD_WEBHOOK_URL
const discordWebhookUrl = defineSecret("DISCORD_WEBHOOK_URL");

const LIST_LABELS = {
  activePlayersList: "aktiv liste",
  waitListedPlayers: "venteliste",
};
type ListName = keyof typeof LIST_LABELS;
const isListName = (value: string): value is ListName => value in LIST_LABELS;

/** A player document, or a guest's name stored on their sign-up */
type PersonName = { firstName?: string; lastName?: string };

type EventData = {
  eventTitle?: string;
  eventDate?: string;
  maxPlayerCount?: number | string;
};

/** What the browser sends; anything may be missing */
type CallData = { eventId?: unknown; playerId?: unknown; fromList?: unknown } | undefined;

const fullName = (player: PersonName | null | undefined, playerId: string) =>
  `${player?.firstName ?? ""} ${player?.lastName ?? ""}`.trim() || `ID ${playerId}`;

const formatEventDate = (str: string | undefined) => {
  const parts = String(str ?? "").split("-");
  if (parts.length !== 3) return str ?? "";
  return parts[0].length === 4 ? parts.reverse().join(".") : parts.join(".");
};

// Casual-day sign-ups without a Player ID. A logged-in account's members get
// the fixed ID "guest-<uid>" (self) or "guest-<uid>-<familyMemberId>".
const GUEST_ID_PREFIX = "guest-";
const isGuestId = (id: string) => String(id ?? "").startsWith(GUEST_ID_PREFIX);

/** Is this Player ID the account holder's own, or one of their family members'? */
const accountOwnsPlayer = async (uid: string, playerId: string) => {
  if (isGuestId(playerId)) {
    const own = `${GUEST_ID_PREFIX}${uid}`;
    return playerId === own || playerId.startsWith(`${own}-`);
  }
  const userSnap = await db.doc(`users/${uid}`).get();
  if (userSnap.get("playerId")?.trim() === playerId) return true;
  const family = await db
    .collection(`users/${uid}/familyMembers`)
    .where("playerId", "==", playerId)
    .limit(1)
    .get();
  return !family.empty;
};

const getPlayer = async (playerId: string): Promise<PersonName | null> => {
  const snap = await db.collection("players").where("playerId", "==", playerId).limit(1).get();
  return snap.empty ? null : (snap.docs[0].data() as PersonName);
};

const getRemovedGuest = async (
  eventRef: DocumentReference,
  playerId: string,
): Promise<PersonName | null> => {
  const snap = await eventRef
    .collection("removedPlayers")
    .where("playerId", "==", playerId)
    .limit(1)
    .get();
  return snap.empty ? null : (snap.docs[0].get("guest") ?? null);
};

const postToDiscord = async (content: string) => {
  const url = discordWebhookUrl.value();
  if (!url) {
    logger.warn("DISCORD_WEBHOOK_URL is not set — skipping Discord message");
    return;
  }
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Never ping @everyone/@here from user-supplied names
    body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  });
  if (!res.ok) {
    logger.error("Discord webhook failed", res.status, await res.text());
  }
};

/**
 * A logged-in user withdraws themselves or one of their family members from
 * an event. Moves the sign-up to removedPlayers, logs the withdrawal and
 * notifies the professors in Discord. The waitlist is NOT moved up
 * automatically — the professors decide that.
 */
export const withdrawFromEvent = onCall(
  { region: "europe-west1", secrets: [discordWebhookUrl] },
  async (request: CallableRequest<CallData>) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Du må være logget inn for å melde deg av.");
    }

    const eventId = String(request.data?.eventId ?? "").trim();
    const playerId = String(request.data?.playerId ?? "").trim();
    if (!eventId || !playerId) {
      throw new HttpsError("invalid-argument", "Mangler event eller spiller.");
    }

    if (!(await accountOwnsPlayer(uid, playerId))) {
      throw new HttpsError(
        "permission-denied",
        "Du kan bare melde av deg selv eller familiemedlemmene dine.",
      );
    }

    const eventRef = db.doc(`events/${eventId}`);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists || eventSnap.get("deletedAt") !== undefined) {
      throw new HttpsError("not-found", "Eventet finnes ikke.");
    }
    const eventData: EventData = eventSnap.get("eventData") ?? {};

    // Find the sign-up (in either list) and remove it, all in one batch
    const [activeSnap, waitSnap, removedSnap] = await Promise.all([
      eventRef.collection("activePlayersList").where("playerId", "==", playerId).get(),
      eventRef.collection("waitListedPlayers").where("playerId", "==", playerId).get(),
      eventRef.collection("removedPlayers").where("playerId", "==", playerId).get(),
    ]);
    const fromList: ListName | null = !activeSnap.empty
      ? "activePlayersList"
      : !waitSnap.empty
        ? "waitListedPlayers"
        : null;
    if (!fromList) {
      throw new HttpsError("not-found", "Spilleren er ikke påmeldt dette eventet.");
    }

    const now = FieldValue.serverTimestamp();
    // A guest's name lives on the sign-up itself: keep it
    const guest = [...activeSnap.docs, ...waitSnap.docs][0].get("guest") ?? null;
    const batch = db.batch();
    [...activeSnap.docs, ...waitSnap.docs, ...removedSnap.docs].forEach((d) =>
      batch.delete(d.ref),
    );
    batch.set(eventRef.collection("removedPlayers").doc(playerId), {
      playerId,
      joinedAt: now,
      removedBy: "self",
      removedByUid: uid,
      ...(guest && { guest }),
    });
    batch.set(db.collection("withdrawals").doc(), {
      playerId,
      eventId,
      fromList,
      by: "self",
      byUid: uid,
      at: now,
    });
    await batch.commit();

    // Notify the professors. A failed message must not undo the withdrawal.
    await notifyRemoval({ eventRef, eventData, playerId, fromList, removedBy: null });

    return { fromList };
  },
);

/**
 * Post a "player left the event" message to the professors' Discord.
 * removedBy = name of the professor who removed the player, or null when
 * the player withdrew themselves. Never throws.
 */
const notifyRemoval = async ({
  eventRef,
  eventData,
  playerId,
  fromList,
  removedBy,
}: {
  eventRef: DocumentReference;
  eventData: EventData;
  playerId: string;
  fromList: ListName;
  removedBy: string | null;
}) => {
  try {
    // Guests have no player document; their name is on the removed sign-up
    const player = isGuestId(playerId)
      ? await getRemovedGuest(eventRef, playerId)
      : await getPlayer(playerId);
    const who = isGuestId(playerId)
      ? `**${fullName(player, playerId)}** (uten Player ID)`
      : `**${fullName(player, playerId)}** (${playerId})`;
    const event =
      `**${eventData.eventTitle ?? "et event"}** ${formatEventDate(eventData.eventDate)}` +
      ` (${LIST_LABELS[fromList] ?? "påmeldt"})`;
    const lines = [
      removedBy
        ? `🗑️ ${who} ble meldt av ${event} av professor ${removedBy}.`
        : `🚪 ${who} meldte seg av ${event}.`,
    ];

    if (fromList === "activePlayersList") {
      const [activeCount, waitlist] = await Promise.all([
        eventRef.collection("activePlayersList").count().get(),
        eventRef.collection("waitListedPlayers").orderBy("joinedAt").limit(1).get(),
      ]);
      const max = Number(eventData.maxPlayerCount) || 0;
      const count = activeCount.data().count;
      // Casual days may have no limit, and then no waitlist either
      lines.push(max ? `Aktive spillere nå: ${count}/${max}.` : `Påmeldte nå: ${count}.`);
      if (!waitlist.empty) {
        const nextDoc = waitlist.docs[0];
        const nextId: string = nextDoc.get("playerId");
        const next: PersonName | null = nextDoc.get("guest") ?? (await getPlayer(nextId));
        const nextLabel = isGuestId(nextId) ? "uten Player ID" : nextId;
        lines.push(`Neste på ventelisten: ${fullName(next, nextId)} (${nextLabel}).`);
      } else if (max) {
        lines.push("Ventelisten er tom.");
      }
    }

    await postToDiscord(lines.join("\n"));
  } catch (error) {
    logger.error("Could not send Discord notification", error);
  }
};

/**
 * A professor removed a player with the trash button on the event page.
 * The removal itself is done in the browser; this only sends the Discord
 * message, because the webhook link must stay on the server.
 */
export const notifyProfessorRemoval = onCall(
  { region: "europe-west1", secrets: [discordWebhookUrl] },
  async (request: CallableRequest<CallData>) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError("unauthenticated", "Du må være logget inn.");
    }
    const userSnap = await db.doc(`users/${uid}`).get();
    if (userSnap.get("role") !== "admin") {
      throw new HttpsError("permission-denied", "Kun professorer kan gjøre dette.");
    }

    const eventId = String(request.data?.eventId ?? "").trim();
    const playerId = String(request.data?.playerId ?? "").trim();
    const fromList = String(request.data?.fromList ?? "");
    if (!eventId || !playerId || !isListName(fromList)) {
      throw new HttpsError("invalid-argument", "Mangler event, spiller eller liste.");
    }

    const eventRef = db.doc(`events/${eventId}`);
    const eventSnap = await eventRef.get();
    if (!eventSnap.exists) {
      throw new HttpsError("not-found", "Eventet finnes ikke.");
    }

    const professorName =
      `${userSnap.get("firstName") ?? ""} ${userSnap.get("lastName") ?? ""}`.trim() ||
      "(ukjent)";

    await notifyRemoval({
      eventRef,
      eventData: eventSnap.get("eventData") ?? {},
      playerId,
      fromList,
      removedBy: professorName,
    });
    return { ok: true };
  },
);
