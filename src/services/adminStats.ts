import { collection, collectionGroup, getDocs } from "firebase/firestore";
import { database } from "../firestoreConfig";
import { isEventDeleted } from "./eventDeletion";
import { toMs } from "../utils/time";
import type {
  EventDoc,
  PlayerDoc,
  PlayerListEntry,
  SavedDeck,
  UserDoc,
  Withdrawal,
  WithdrawalCounts,
} from "../types";

export interface StatRow {
  label: string;
  value: number;
  sublabel?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// Event types without sign-up lists don't say anything about attendance
const NO_SIGNUP_EVENT_TYPES: string[] = ["casual", "casualTrade", "tradeDay"];

/** Event dates are stored as YYYY-MM-DD (older ones DD-MM-YYYY) */
const parseEventDate = (str: string | null | undefined) => {
  const parts = String(str ?? "").split("-");
  if (parts.length !== 3) return null;
  const [a, b, c] = parts;
  const iso = a.length === 4 ? `${a}-${b}-${c}` : `${c}-${b}-${a}`;
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const topN = (counts: Map<string, number>, n: number): StatRow[] =>
  [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "nb"))
    .slice(0, n)
    .map(([label, value]) => ({ label, value }));

/**
 * Load everything the admin statistics view needs, in a handful of queries.
 * Requires admin rights (collection-group reads are admin-only in the rules).
 */
export const loadAdminStats = async () => {
  const [
    usersSnap,
    familySnap,
    playersSnap,
    eventsSnap,
    entriesSnap,
    decksSnap,
    withdrawalsSnap,
  ] = await Promise.all([
    getDocs(collection(database, "users")),
    getDocs(collectionGroup(database, "familyMembers")),
    getDocs(collection(database, "players")),
    getDocs(collection(database, "events")),
    getDocs(collectionGroup(database, "activePlayersList")),
    getDocs(collectionGroup(database, "decklists")),
    getDocs(collection(database, "withdrawals")),
  ]);

  const now = Date.now();
  const since30 = now - 30 * DAY_MS;
  const since90 = now - 90 * DAY_MS;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // ── Accounts ──────────────────────────────────────────────────────────
  const users = usersSnap.docs.map((d) => d.data() as UserDoc);
  const familyOwners = new Set(familySnap.docs.map((d) => d.ref.parent.parent?.id));
  const accounts = {
    total: users.length,
    new30: users.filter((u) => (toMs(u.createdAt) ?? 0) >= since30).length,
    admins: users.filter((u) => u.role === "admin").length,
    withFamily: familyOwners.size,
    familyMembers: familySnap.size,
  };

  // ── Players ───────────────────────────────────────────────────────────
  const players = playersSnap.docs.map((d) => d.data() as PlayerDoc);
  const playerNames = new Map(
    players.map((p) => [p.playerId, `${p.firstName ?? ""} ${p.lastName ?? ""}`.trim()]),
  );
  const playerStats = {
    total: players.length,
    verified: players.filter((p) => p.claimedByUid).length,
    new30: players.filter((p) => (toMs(p.joinedAt) ?? 0) >= since30).length,
  };

  // ── Events & attendance ───────────────────────────────────────────────
  const entriesByEvent = new Map<string, PlayerListEntry[]>();
  const submissions = { deckBuilder: 0, manual: 0, file: 0, unknown: 0 };
  entriesSnap.docs.forEach((d) => {
    const eventId = d.ref.parent.parent?.id;
    if (!eventId) return;
    const data = d.data() as PlayerListEntry;
    const list = entriesByEvent.get(eventId) ?? [];
    list.push(data);
    entriesByEvent.set(eventId, list);
  });

  const pastEvents = eventsSnap.docs
    .map((d) => ({ id: d.id, ...(d.data() as EventDoc) }))
    .filter((e) => !isEventDeleted(e))
    .filter((e) => !NO_SIGNUP_EVENT_TYPES.includes(e.eventData?.typeOfEvent))
    .map((e) => ({ ...e, date: parseEventDate(e.eventData?.eventDate) }))
    .filter((e): e is typeof e & { date: Date } => e.date !== null && e.date <= today)
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const firstSeen = new Map<string, number>(); // playerId → time of first event attended
  const eventsAttended = new Map<string, number>(); // playerId → number of events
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
  const firstTimers = [...uniqueRecent].filter((pid) => (firstSeen.get(pid) ?? 0) >= since90);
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
  const decks = decksSnap.docs.map((d) => ({
    owner: d.ref.parent.parent?.id,
    ...(d.data() as Partial<SavedDeck>),
  }));
  const deckOwners = new Set(decks.map((d) => d.owner).filter(Boolean));
  const pokemonUse = new Map<string, number>();
  const trainerUse = new Map<string, number>();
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

  // ── Withdrawals ───────────────────────────────────────────────────────
  // Professors often use themselves as test players — leave them out
  const professorPlayerIds = new Set(
    users
      .filter((u) => u.role === "admin" && u.playerId)
      .map((u) => String(u.playerId).trim()),
  );
  const withdrawals = withdrawalsSnap.docs
    .map((d) => d.data() as Withdrawal)
    .filter((w) => !professorPlayerIds.has(w.playerId));
  const withdrawalStats = summarizeWithdrawals(withdrawals);
  const withdrawalsByPlayer = new Map(
    [...withdrawalStats.byPlayer.entries()].map(([pid, c]) => [pid, c.total]),
  );
  const withdrawalStatsOut = {
    total: withdrawals.length,
    self: withdrawals.filter((w) => w.by === "self").length,
    admin: withdrawals.filter((w) => w.by === "admin").length,
    last90: withdrawals.filter((w) => (toMs(w.at) ?? 0) >= since90).length,
    fromActive: withdrawals.filter((w) => w.fromList === "activePlayersList").length,
    topPlayers: topN(withdrawalsByPlayer, 10).map((row) => {
      const counts = withdrawalStats.byPlayer.get(row.label);
      return {
        ...row,
        label: playerNames.get(row.label) || `ID ${row.label}`,
        sublabel: `${counts?.self ?? 0} selv`,
      };
    }),
  };

  return {
    accounts,
    players: playerStats,
    activity,
    decks: deckStats,
    withdrawals: withdrawalStatsOut,
  };
};

export type AdminStats = Awaited<ReturnType<typeof loadAdminStats>>;

/** Per-player withdrawal counts: playerId → { total, self, admin } */
export const summarizeWithdrawals = (withdrawals: Withdrawal[]) => {
  const byPlayer = new Map<string, WithdrawalCounts>();
  withdrawals.forEach((w) => {
    if (!w.playerId) return;
    const counts = byPlayer.get(w.playerId) ?? { total: 0, self: 0, admin: 0 };
    counts.total++;
    if (w.by === "self") counts.self++;
    else counts.admin++;
    byPlayer.set(w.playerId, counts);
  });
  return { byPlayer };
};

/** Withdrawal counts for every player — used by the admin player list */
export const loadWithdrawalCounts = async () => {
  const snap = await getDocs(collection(database, "withdrawals"));
  return summarizeWithdrawals(snap.docs.map((d) => d.data() as Withdrawal)).byPlayer;
};
