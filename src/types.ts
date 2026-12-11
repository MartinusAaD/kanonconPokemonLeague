/**
 * Shared shapes for the data stored in Firestore and fetched from TCGdex.
 *
 * Firestore does not enforce a schema, so older documents can miss fields
 * that newer code always writes. Fields that may be absent are optional.
 */
import type { FieldValue, Timestamp } from "firebase/firestore";

/** A Firestore time: a Timestamp when read, a sentinel/Date when written */
export type FirestoreTime = Timestamp | FieldValue | Date | null;

// ── Events ──────────────────────────────────────────────────────────────────

export type EventType =
  | "casual"
  | "tradeDay"
  | "casualTrade"
  | "casualTournament"
  | "preRelease"
  | "leagueChallenge"
  | "leagueCup";

/** The form fields of an event, stored under `events/{id}.eventData` */
export interface EventData {
  eventTitle: string;
  /** Empty while the form has no type selected */
  typeOfEvent: EventType | "";
  /** yyyy-mm-dd */
  eventDate: string;
  /** hh:mm */
  startTime: string;
  endTime: string;
  registrationTime: string;
  /** Empty string = no limit (casual days only) */
  maxPlayerCount: string | number;
  description: RichTextValue;
  isEventHidden: boolean;
}

/** `events/{id}` */
export interface EventDoc {
  eventData: EventData;
  createdAt?: FirestoreTime;
  /** Present (even as null while pending) when the event is soft-deleted */
  deletedAt?: FirestoreTime;
  shortUrl?: string;
  deckCheckPicks?: string[];
  deckCheckDone?: string[];
}

export type EventWithId = EventDoc & { id: string };

/** `shortLinks/{slug}` */
export interface ShortLink {
  eventId: string;
}

export type PlayerListName =
  | "activePlayersList"
  | "waitListedPlayers"
  | "removedPlayers";

export interface GuestInfo {
  firstName: string;
  lastName: string;
  birthYear: string;
}

export type DeckListSubmission =
  | {
      type: "text";
      text: string;
      source?: "deckBuilder" | "manual";
      uploadedAt?: FirestoreTime;
    }
  | {
      type: "file";
      filePath: string;
      fileName: string;
      fileType: string;
      /** Download URL: stored on older submissions, otherwise fetched on demand */
      fileUrl?: string;
      uploadedAt?: FirestoreTime;
    };

/** A sign-up in one of an event's player lists */
export interface PlayerListEntry {
  playerId: string;
  joinedAt?: FirestoreTime;
  guest?: GuestInfo;
  claimedByUid?: string | null;
  arrived?: boolean;
  deckListReceived?: boolean;
  deckList?: DeckListSubmission;
  removedBy?: string;
  removedByUid?: string | null;
}

/** A player on an event's attendance list (professor view) */
export interface AttendancePlayer {
  docId: string;
  playerId: string;
  joinedAt: number;
  arrived: boolean;
  deckListReceived: boolean;
  deckList: DeckListSubmission | null;
  firstName: string;
  lastName: string;
  birthYear?: string;
  claimedByUid?: string | null;
  isGuest?: boolean;
}

/** The deck list shown in a modal, with a download URL for files */
export interface DeckListModal {
  firstName: string;
  lastName: string;
  deckList: DeckListSubmission;
}

// ── Players and users ───────────────────────────────────────────────────────

/** `players/{autoId}`: the public player register */
export interface PlayerDoc {
  playerId: string;
  firstName: string;
  lastName: string;
  birthYear: string;
  joinedAt?: FirestoreTime;
  claimedByUid?: string | null;
  claimedByFamilyMemberId?: string | null;
}

export type Role = "admin" | "player";

/** `users/{uid}` */
export interface UserDoc {
  firstName?: string;
  lastName?: string;
  playerId?: string;
  birthYear?: string;
  email?: string;
  phoneNumber?: string;
  role?: Role;
  createdAt?: FirestoreTime;
}

/** `users/{uid}/familyMembers/{id}` */
export interface FamilyMember {
  id: string;
  firstName: string;
  lastName: string;
  playerId: string;
  birthYear: string;
}

/** One person on an account: the holder (familyMemberId null) or a family member */
export interface AccountPlayer {
  playerId: string;
  firstName: string;
  lastName: string;
  birthYear: string;
  familyMemberId: string | null;
  missingPlayerId: boolean;
  /** Casual days: signed up under the account's guest ID */
  isGuest?: boolean;
}

/** A person as shown in an event's active / waitlist / removed list */
export interface EventPlayer {
  playerId: string;
  firstName: string;
  lastName: string;
  birthYear: string;
  claimedByUid?: string | null;
  isGuest?: boolean;
  removedBy?: string | null;
  hasDeckList?: boolean;
}

export interface Contact {
  email: string;
  phoneNumber: string;
}

// ── Cards and decks ─────────────────────────────────────────────────────────

export type CardCategory = "Pokemon" | "Trainer" | "Energy";

/** A card as returned by TCGdex (list stubs carry only a few of these) */
export interface TcgCard {
  id: string;
  localId?: string;
  name: string;
  image?: string;
  category?: CardCategory | string;
  trainerType?: string;
  energyType?: string;
  stage?: string;
  types?: string[];
  regulationMark?: string;
  legal?: { standard?: boolean; expanded?: boolean };
  /** A plain ID in list responses, an object on full cards */
  set?: string | { id: string; name: string; [key: string]: unknown };
  [key: string]: unknown;
}

/** A TCGdex card with the legality flags this app works out */
export interface SearchCard extends TcgCard {
  isStandardLegal: boolean;
  isExpandedLegal: boolean;
}

/** A card in a saved deck */
export interface DeckCard {
  /** TCGdex card ID, e.g. "sv06-130" (a guess for imported cards without a match) */
  tcgdexId: string;
  name: string;
  count: number;
  category: string;
  stage?: string | null;
  /** Official set code (e.g. "TWM") when known, otherwise the TCGdex set ID */
  setId: string;
  setName?: string;
  number: string;
  isBasicEnergy?: boolean;
  isStandardLegal: boolean;
  isExpandedLegal?: boolean;
  imageUrl?: string | null;
}

/** `users/{uid}/decklists/{id}` */
export interface SavedDeck {
  deckName: string;
  linkedPlayerId: string | null;
  linkedFamilyMemberId: string | null;
  cards: DeckCard[];
  createdAt?: FirestoreTime;
  updatedAt?: FirestoreTime;
}

export interface TcgSet {
  id: string;
  name: string;
  releaseDate?: string;
  abbreviation?: { official?: string };
  [key: string]: unknown;
}

/** TCGdex set ID → official set code (e.g. "sv06" → "TWM"), null when it has none */
export type SetsLegality = Record<string, { officialCode: string | null }>;

// ── Rich text (TipTap JSON) ─────────────────────────────────────────────────

export interface RichTextMark {
  type: string;
}

export interface RichTextNode {
  type: string;
  text?: string;
  marks?: RichTextMark[];
  content?: RichTextNode[];
  [key: string]: unknown;
}

/** TipTap JSON, or a plain string from before rich text */
export type RichTextValue = RichTextNode | string | null | undefined;

// ── Withdrawals ─────────────────────────────────────────────────────────────

/** `withdrawals/{id}`: one entry per withdrawal or professor removal */
export interface Withdrawal {
  playerId: string;
  eventId: string;
  fromList?: PlayerListName;
  by: "self" | "admin";
  byUid?: string;
  at?: FirestoreTime;
}

export interface WithdrawalCounts {
  total: number;
  self: number;
  admin: number;
}

// ── Misc ────────────────────────────────────────────────────────────────────

/** Validation messages keyed by field name */
export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;
