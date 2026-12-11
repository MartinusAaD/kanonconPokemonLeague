import { getErrorMessage } from "../utils/errors";
import { saveContact } from "./contacts";
import {
  claimPlayerId,
  isPlayerIdTaken,
  moveOwnClaim,
  renamePlayerIdInEvents,
  unclaimPlayerId,
  updatePlayerIfExists,
} from "./players";
import {
  addFamilyMember,
  deleteFamilyMember,
  updateFamilyMember,
  updateUser,
} from "./users";
import type { Contact, FamilyMember } from "../types";

/**
 * Saving a profile or family member touches several places: the account,
 * the player register (who owns which Player ID), private contact info and,
 * when a Player ID changes, every event sign-up. This keeps it in one place.
 */

export interface ProfileFields {
  firstName: string;
  lastName: string;
  playerId: string;
  birthYear: string;
  email: string;
  phoneNumber: string;
}

type MemberFields = Omit<FamilyMember, "id">;

/** Update the Player ID on all sign-ups. Never throws: the profile itself is already saved. */
const renameInEventsSafely = async (oldPlayerId: string, newPlayerId: string) => {
  try {
    await renamePlayerIdInEvents(oldPlayerId, newPlayerId);
  } catch (error) {
    console.warn("Event cascade failed:", getErrorMessage(error));
  }
};

/**
 * Save the account holder's own profile. Resolves to "taken" (and saves
 * nothing) when the new Player ID belongs to someone else.
 */
export const saveOwnProfile = async ({
  uid,
  oldPlayerId,
  profile,
  contact,
  familyPlayerIds,
}: {
  uid: string;
  oldPlayerId: string;
  profile: ProfileFields;
  /** Already cleaned up (trimmed e-mail, normalised phone) */
  contact: Contact;
  familyPlayerIds: string[];
}): Promise<"saved" | "taken"> => {
  const newPlayerId = profile.playerId.trim();
  const playerIdChanged = newPlayerId !== oldPlayerId;

  if (playerIdChanged && newPlayerId && (await isPlayerIdTaken(newPlayerId, uid))) {
    return "taken";
  }

  await updateUser(uid, {
    firstName: profile.firstName,
    lastName: profile.lastName,
    playerId: newPlayerId,
    phoneNumber: contact.phoneNumber,
    email: contact.email,
    birthYear: profile.birthYear,
  });

  // Keep the private contact records in sync for this account's players
  // (family members use the account holder's contact info)
  const accountPlayerIds = [newPlayerId, ...familyPlayerIds].filter(Boolean);
  await Promise.all(accountPlayerIds.map((pid) => saveContact(pid, contact)));

  const details = {
    firstName: profile.firstName,
    lastName: profile.lastName,
    birthYear: profile.birthYear,
  };
  if (newPlayerId) {
    if (playerIdChanged && oldPlayerId) {
      await moveOwnClaim(oldPlayerId, newPlayerId, uid, details);
      await renameInEventsSafely(oldPlayerId, newPlayerId);
    } else {
      // Same ID (or first time setting one): claim it and sync the name
      await claimPlayerId(newPlayerId, uid, null, details);
    }
  } else if (playerIdChanged && oldPlayerId) {
    // Player ID was cleared
    await unclaimPlayerId(oldPlayerId);
  }
  return "saved";
};

/**
 * Add a family member, or save changes to one. `contact` is the account
 * holder's contact info (null when incomplete), used for new Player IDs.
 * Resolves to the member's ID.
 */
export const saveFamilyMember = async ({
  uid,
  existing,
  data,
  contact,
}: {
  uid: string;
  /** The member being edited, or null to add a new one */
  existing: FamilyMember | null;
  data: MemberFields;
  contact: Contact | null;
}) => {
  const details = {
    firstName: data.firstName,
    lastName: data.lastName,
    birthYear: data.birthYear,
  };

  if (!existing) {
    const memberId = await addFamilyMember(uid, data);
    await claimPlayerId(data.playerId, uid, memberId, details);
    if (contact) await saveContact(data.playerId, contact);
    return memberId;
  }

  const playerIdChanged = data.playerId !== existing.playerId;
  await updateFamilyMember(uid, existing.id, {
    ...details,
    ...(playerIdChanged && { playerId: data.playerId }),
  });

  if (playerIdChanged) {
    await unclaimPlayerId(existing.playerId);
    await claimPlayerId(data.playerId, uid, existing.id, details);
    if (contact) await saveContact(data.playerId, contact);
    await renameInEventsSafely(existing.playerId, data.playerId);
  } else {
    await updatePlayerIfExists(data.playerId, details);
  }
  return existing.id;
};

/** Delete a family member and release their Player ID */
export const removeFamilyMember = async (uid: string, member: FamilyMember) => {
  await deleteFamilyMember(uid, member.id);
  await unclaimPlayerId(member.playerId);
};
