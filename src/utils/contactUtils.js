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
