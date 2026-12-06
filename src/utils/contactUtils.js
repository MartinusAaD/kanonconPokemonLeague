import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { database } from "../firestoreConfig";

/**
 * Contact details (email + mobile) live in `playerContacts/{playerId}`.
 * Anyone may write their own contact info when signing up, but only admins
 * can read it — unlike `players`, which is public.
 */
const CONTACTS = "playerContacts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (value) => EMAIL_RE.test(String(value ?? "").trim());

/** At least 8 digits; may start with + and contain spaces or dashes */
export const isValidPhone = (value) => {
  const trimmed = String(value ?? "").trim();
  if (!/^\+?[\d\s-]+$/.test(trimmed)) return false;
  return trimmed.replace(/\D/g, "").length >= 8;
};

export const normalizePhone = (value) =>
  String(value ?? "").trim().replace(/[\s-]+/g, " ");

/**
 * Validation messages (Norwegian) for email + phone, keyed by field name.
 * Returns an empty object when both are valid.
 */
export const validateContact = ({ email, phoneNumber }) => {
  const errors = {};
  if (!String(email ?? "").trim()) errors.email = "E-post er påkrevd";
  else if (!isValidEmail(email)) errors.email = "Ugyldig e-postadresse";

  if (!String(phoneNumber ?? "").trim()) errors.phoneNumber = "Mobilnummer er påkrevd";
  else if (!isValidPhone(phoneNumber))
    errors.phoneNumber = "Ugyldig mobilnummer (minst 8 siffer)";
  return errors;
};

/**
 * Split the old combined "Epost og/eller Mobil" text into its parts.
 * Whatever can't be recognised is left empty so the user is asked for it.
 */
export const splitLegacyContact = (value) => {
  const text = String(value ?? "");
  const emailMatch = text.match(/[^\s@,;/]+@[^\s@,;/]+\.[^\s@,;/]+/);
  const email = emailMatch ? emailMatch[0] : "";
  const rest = email ? text.replace(email, " ") : text;
  const phoneMatch = rest.match(/\+?\d[\d\s-]{6,}\d/);
  const phoneNumber = phoneMatch && isValidPhone(phoneMatch[0])
    ? normalizePhone(phoneMatch[0])
    : "";
  return { email, phoneNumber };
};

/** Create or overwrite the contact info for a player ID */
export const saveContact = (playerId, { email, phoneNumber }) => {
  if (!playerId) return Promise.resolve();
  return setDoc(doc(database, CONTACTS, String(playerId).trim()), {
    email: String(email ?? "").trim(),
    phoneNumber: normalizePhone(phoneNumber),
    updatedAt: serverTimestamp(),
  });
};

/** Admin only — returns { email, phoneNumber } or null */
export const getContact = async (playerId) => {
  if (!playerId) return null;
  const snap = await getDoc(doc(database, CONTACTS, String(playerId).trim()));
  return snap.exists() ? snap.data() : null;
};
