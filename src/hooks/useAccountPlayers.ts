import { useState, useEffect } from "react";
import { getUser, listFamilyMembers } from "../services/users";
import type { User } from "firebase/auth";
import type { AccountPlayer, Contact, UserDoc } from "../types";

export interface AccountProfile {
  players: AccountPlayer[];
  contact: Contact;
}

export type AccountProfileState = AccountProfile & { loading: boolean };

type PersonFields = Pick<UserDoc, "playerId" | "firstName" | "lastName" | "birthYear">;

/**
 * Loads the account holder + all family members, plus the account's contact
 * info. Every person is included, also those without a Player ID
 * (flagged `missingPlayerId`), so the UI can tell them to add one.
 */
export const fetchAccountProfile = async (
  uid: string,
  fallbackEmail: string | null = "",
): Promise<AccountProfile> => {
  const userData: UserDoc = (await getUser(uid)) ?? {};
  const toPlayer = (data: PersonFields, familyMemberId: string | null): AccountPlayer => ({
    playerId: data.playerId?.trim() || "",
    firstName: data.firstName || "",
    lastName: data.lastName || "",
    birthYear: data.birthYear || "",
    familyMemberId,
    missingPlayerId: !data.playerId?.trim(),
  });

  const family = await listFamilyMembers(uid);
  const players = [
    toPlayer(userData, null),
    ...family.map((member) => toPlayer(member, member.id)),
  ];

  return {
    players,
    contact: {
      email: userData.email || fallbackEmail || "",
      phoneNumber: userData.phoneNumber ?? "",
    },
  };
};

// Fetches the user's own player + all family member players that have a
// Player ID. Exported as a standalone async function so callers that manage
// their own loading state (e.g. DeckListSubmit) can await it directly.
export const fetchAccountPlayers = async (uid: string) => {
  const { players } = await fetchAccountProfile(uid);
  return players.filter((p) => !p.missingPlayerId);
};

/** React hook around fetchAccountProfile: { players, contact, loading } */
export const useAccountProfile = (user: User | null) => {
  const [profile, setProfile] = useState<AccountProfileState>({
    players: [],
    contact: { email: "", phoneNumber: "" },
    loading: Boolean(user),
  });

  useEffect(() => {
    if (!user) {
      setProfile({ players: [], contact: { email: "", phoneNumber: "" }, loading: false });
      return;
    }
    let cancelled = false;
    setProfile((prev) => ({ ...prev, loading: true }));
    fetchAccountProfile(user.uid, user.email)
      .then((result) => {
        if (!cancelled) setProfile({ ...result, loading: false });
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setProfile((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return profile;
};

// React hook wrapper around fetchAccountPlayers.
const useAccountPlayers = (user: User | null) => {
  const [accountPlayers, setAccountPlayers] = useState<AccountPlayer[]>([]);

  useEffect(() => {
    if (!user) { setAccountPlayers([]); return; }
    fetchAccountPlayers(user.uid)
      .then(setAccountPlayers)
      .catch(console.error);
  }, [user]);

  return accountPlayers;
};

export default useAccountPlayers;
