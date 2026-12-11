import { useEffect, useState } from "react";
import { subscribeList } from "../../services/events";
import { getPlayersByIds } from "../../services/players";
import { toMs } from "../../utils/time";
import type { ListEntryWithId } from "../../services/events";
import type { EventPlayer, GuestInfo, PlayerListName } from "../../types";

/** A sign-up entry boiled down to what the lists need */
interface ListEntry {
  playerId: string;
  joinedAt: number;
  removedBy?: string;
  hasDeckList: boolean;
  guest: GuestInfo | null;
}

/** One entry per player, keeping the earliest join if duplicates exist */
const dedupe = (entries: ListEntryWithId[]) => {
  const byPlayer = new Map<string, ListEntry>();
  entries.forEach((data) => {
    if (!data.playerId) return;
    const joinedAt = toMs(data.joinedAt) ?? 0;
    const existing = byPlayer.get(data.playerId);
    if (!existing || joinedAt < existing.joinedAt) {
      byPlayer.set(data.playerId, {
        playerId: data.playerId,
        joinedAt,
        removedBy: data.removedBy,
        hasDeckList: Boolean(data.deckList),
        guest: data.guest ?? null,
      });
    }
  });
  return [...byPlayer.values()];
};

/** Sign-ups → full players (names from the register), in sign-up order */
const toEventPlayers = async (entries: ListEntry[]): Promise<EventPlayer[]> => {
  if (entries.length === 0) return [];
  // Guests (no Player ID) carry their name on the sign-up itself
  const fullPlayers = await getPlayersByIds(
    entries.filter((p) => !p.guest).map((p) => p.playerId),
  );

  return entries
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p): EventPlayer | null => {
      const fp: EventPlayer | undefined = p.guest
        ? { ...p.guest, playerId: p.playerId, isGuest: true }
        : fullPlayers.find((f) => f.playerId === p.playerId);
      // Keep who removed the player (only set in removedPlayers) and
      // whether a deck list is handed in (only set in activePlayersList)
      return fp
        ? { ...fp, removedBy: p.removedBy ?? null, hasDeckList: p.hasDeckList }
        : null;
    })
    .filter((p): p is EventPlayer => p !== null);
};

/** Live active list, waitlist and removed list of an event */
export const useEventPlayerLists = (eventId: string) => {
  const [activePlayers, setActivePlayers] = useState<EventPlayer[]>([]);
  const [waitListPlayers, setWaitListPlayers] = useState<EventPlayer[]>([]);
  const [removedPlayers, setRemovedPlayers] = useState<EventPlayer[]>([]);
  const [playersLoading, setPlayersLoading] = useState(true);

  useEffect(() => {
    if (!eventId) return;
    setPlayersLoading(true);

    let listsInitialized = 0;
    const markInitialized = () => {
      listsInitialized++;
      if (listsInitialized >= 3) setPlayersLoading(false);
    };

    const listenToList = (
      listName: PlayerListName,
      setList: (players: EventPlayer[]) => void,
    ) => {
      let initialized = false;
      const initOnce = () => {
        if (!initialized) {
          initialized = true;
          markInitialized();
        }
      };
      // Snapshots arrive in order, but the async player lookup for each one can
      // finish out of order (e.g. a stale cached snapshot resolving after the
      // fresh server one). Only the newest snapshot is allowed to update state.
      let latestSnapshot = 0;
      return subscribeList(
        eventId,
        listName,
        async (entries) => {
          const snapshotNumber = ++latestSnapshot;
          try {
            const players = await toEventPlayers(dedupe(entries));
            if (snapshotNumber !== latestSnapshot) return;
            setList(players);
          } catch (err) {
            console.error(`Error loading ${listName}:`, err);
          } finally {
            initOnce();
          }
        },
        (err) => {
          console.error(`Snapshot error for ${listName}:`, err);
          initOnce();
        },
      );
    };

    const unsubscribers = [
      listenToList("activePlayersList", setActivePlayers),
      listenToList("waitListedPlayers", setWaitListPlayers),
      listenToList("removedPlayers", setRemovedPlayers),
    ];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [eventId]);

  return { activePlayers, waitListPlayers, removedPlayers, playersLoading };
};
