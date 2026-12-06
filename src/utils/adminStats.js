import { collection, collectionGroup, getDocs } from "firebase/firestore";
import { database } from "../firestoreConfig";
import { isEventDeleted } from "./eventDeletion";

const DAY_MS = 24 * 60 * 60 * 1000;
// Event types without sign-up lists don't say anything about attendance
const NO_SIGNUP_EVENT_TYPES = ["casual", "casualTrade", "tradeDay"];

/** Firestore Timestamp | Date | string | number → milliseconds (or null) */
const toMs = (value) => {
  if (!value) return null;
  if (typeof value.toMillis === "function") return value.toMillis();
  if (typeof value.seconds === "number") return value.seconds * 1000;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** Event dates are stored as YYYY-MM-DD (older ones DD-MM-YYYY) */
const parseEventDate = (str) => {
  const parts = String(str ?? "").split("-");
  if (parts.length !== 3) return null;
  const [a, b, c] = parts;
  const iso = a.length === 4 ? `${a}-${b}-${c}` : `${c}-${b}-${a}`;
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const topN = (counts, n) =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "nb"))
    .slice(0, n)
    .map(([label, value]) => ({ label, value }));

/**
 * Load everything the admin statistics view needs, in a handful of queries.
 * Requires admin rights (collection-group reads are admin-only in the rules).
 */
export const loadAdminStats = async () => {
  const [usersSnap, familySnap, playersSnap, eventsSnap, entriesSnap, decksSnap] =
    await Promise.all([
      getDocs(collection(database, "users")),
      getDocs(collectionGroup(database, "familyMembers")),
      getDocs(collection(database, "players")),
      getDocs(collection(database, "events")),
      getDocs(collectionGroup(database, "activePlayersList")),
      getDocs(collectionGroup(database, "decklists")),
    ]);

  const now = Date.now();
  const since30 = now - 30 * DAY_MS;
  const since90 = now - 90 * DAY_MS;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // ── Accounts ──────────────────────────────────────────────────────────
  const users = usersSnap.docs.map((d) => d.data());
  const familyOwners = new Set(familySnap.docs.map((d) => d.ref.parent.parent?.id));
  const accounts = {
    total: users.length,
    new30: users.filter((u) => (toMs(u.createdAt) ?? 0) >= since30).length,
    admins: users.filter((u) => u.role === "admin").length,
    withFamily: familyOwners.size,
    familyMembers: familySnap.size,
  };

  // ── Players ───────────────────────────────────────────────────────────
  const players = playersSnap.docs.map((d) => d.data());
  const playerNames = new Map(
    players.map((p) => [p.playerId, `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim()]),
  );
  const playerStats = {
    total: players.length,
    verified: players.filter((p) => p.claimedByUid).length,
    new30: players.filter((p) => (toMs(p.joinedAt) ?? 0) >= since30).length,
  };

  // ── Events & attendance ───────────────────────────────────────────────
  const entriesByEvent = new Map();
  const submissions = { deckBuilder: 0, manual: 0, file: 0, unknown: 0 };
  entriesSnap.docs.forEach((d) => {
    const eventId = d.ref.parent.parent?.id;
    if (!eventId) return;
    const data = d.data();
    if (!entriesByEvent.has(eventId)) entriesByEvent.set(eventId, []);
    entriesByEvent.get(eventId).push(data);
  });

  const pastEvents = eventsSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => !isEventDeleted(e))
    .filter((e) => !NO_SIGNUP_EVENT_TYPES.includes(e.eventData?.typeOfEvent))
    .map((e) => ({ ...e, date: parseEventDate(e.eventData?.eventDate) }))
    .filter((e) => e.date && e.date <= today)
    .sort((a, b) => a.date - b.date);

  const firstSeen = new Map(); // playerId → time of first event attended
  const eventsAttended = new Map(); // playerId → number of events
  let eventsWithAttendanceMarked = 0;

  const attendanceByEvent = pastEvents.map((event) => {
    const entries = entriesByEvent.get(event.id) ?? [];
    const arrived = entries.filter((e) => e.arrived);
    // Use check-ins when they were taken, otherwise everyone on the active list
    const attendees = arrived.length > 0 ? arrived : entries;
    if (arrived.length > 0) eventsWithAttendanceMarked++;

    const ids = new Set(attendees.map((e) => e.playerId).filter(Boolean));
    ids.forEach((pid) => {
      if (!firstSeen.has(pid)) firstSeen.set(pid, event.date.getTime());
      eventsAttended.set(pid, (eventsAttended.get(pid) ?? 0) + 1);
    });

    entries.forEach((e) => {
      const deckList = e.deckList;
      if (!deckList) return;
      if (deckList.type === "file") submissions.file++;
      else if (deckList.source === "deckBuilder") submissions.deckBuilder++;
      else if (deckList.source === "manual") submissions.manual++;
      else submissions.unknown++;
    });

    return {
      id: event.id,
      title: event.eventData?.eventTitle || "(uten tittel)",
      time: event.date.getTime(),
      playerIds: ids,
      count: ids.size,
    };
  });

  const recent90 = attendanceByEvent.filter((e) => e.time >= since90);
  const uniqueRecent = new Set(recent90.flatMap((e) => [...e.playerIds]));
  const firstTimers = [...uniqueRecent].filter((pid) => firstSeen.get(pid) >= since90);
  const withPlayers = recent90.filter((e) => e.count > 0);

  const activity = {
    events30: attendanceByEvent.filter((e) => e.time >= since30).length,
    events90: recent90.length,
    uniquePlayers90: uniqueRecent.size,
    firstTimers90: firstTimers.length,
    returning90: uniqueRecent.size - firstTimers.length,
    avgAttendance90: withPlayers.length
      ? Math.round((withPlayers.reduce((sum, e) => sum + e.count, 0) / withPlayers.length) * 10) / 10
      : 0,
    eventsWithAttendanceMarked,
    totalPastEvents: attendanceByEvent.length,
    lastEvents: attendanceByEvent.slice(-12).map((e) => ({
      label: e.title,
      sublabel: new Date(e.time).toLocaleDateString("nb-NO", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
      }),
      value: e.count,
    })),
    topPlayers: topN(eventsAttended, 10).map((row) => ({
      ...row,
      label: playerNames.get(row.label) || `ID ${row.label}`,
    })),
  };

  // ── Deckbuilder ───────────────────────────────────────────────────────
  const decks = decksSnap.docs.map((d) => ({ owner: d.ref.parent.parent?.id, ...d.data() }));
  const deckOwners = new Set(decks.map((d) => d.owner).filter(Boolean));
  const pokemonUse = new Map();
  const trainerUse = new Map();
  let totalCards = 0;

  decks.forEach((deck) => {
    const cards = Array.isArray(deck.cards) ? deck.cards : [];
    totalCards += cards.reduce((sum, c) => sum + (Number(c.count) || 0), 0);
    // Count each card name once per deck: "in how many decks is it used?"
    const pokemon = new Set(cards.filter((c) => c.category === "Pokemon").map((c) => c.name));
    const trainers = new Set(cards.filter((c) => c.category === "Trainer").map((c) => c.name));
    pokemon.forEach((name) => pokemonUse.set(name, (pokemonUse.get(name) ?? 0) + 1));
    trainers.forEach((name) => trainerUse.set(name, (trainerUse.get(name) ?? 0) + 1));
  });

  const deckStats = {
    total: decks.length,
    owners: deckOwners.size,
    ownerShare: users.length ? Math.round((deckOwners.size / users.length) * 100) : 0,
    created30: decks.filter((d) => (toMs(d.createdAt) ?? 0) >= since30).length,
    updated30: decks.filter((d) => (toMs(d.updatedAt) ?? 0) >= since30).length,
    avgSize: decks.length ? Math.round(totalCards / decks.length) : 0,
    topPokemon: topN(pokemonUse, 10),
    topTrainers: topN(trainerUse, 10),
    submissions,
  };

  return { accounts, players: playerStats, activity, decks: deckStats };
};
