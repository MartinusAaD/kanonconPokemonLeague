import React, { useState } from "react";
import {
  collection,
  collectionGroup,
  deleteField,
  doc,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import styles from "./AdminDashboard.module.css";
import { database } from "../../firestoreConfig";
import {
  saveContact,
  splitLegacyContact,
  validateContact,
} from "../../utils/contactUtils";

/**
 * One-time move of contact info out of the public `players` collection:
 *  1. Account holders (and their family members) get the email + mobile
 *     from their user profile.
 *  2. Remaining players with the old "Epost og/eller Mobil" text get it split
 *     into email + mobile, and the public field is removed.
 * Text that can't be recognised is left in place so nothing is lost.
 * Safe to run more than once.
 */
const ContactMigration = () => {
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  const runMigration = async () => {
    setIsRunning(true);
    setError("");
    setResult(null);
    try {
      const [usersSnap, familySnap, playersSnap] = await Promise.all([
        getDocs(collection(database, "users")),
        getDocs(collectionGroup(database, "familyMembers")),
        getDocs(collection(database, "players")),
      ]);

      // 1. Contact from user profiles (most up to date)
      const accountContacts = new Map(); // uid → { email, phoneNumber }
      usersSnap.docs.forEach((d) => {
        const { email = "", phoneNumber = "" } = d.data();
        if (Object.keys(validateContact({ email, phoneNumber })).length === 0) {
          accountContacts.set(d.id, { email, phoneNumber });
        }
      });

      const fromAccounts = new Map(); // playerId → contact
      usersSnap.docs.forEach((d) => {
        const pid = d.data().playerId?.trim();
        if (pid && accountContacts.has(d.id)) fromAccounts.set(pid, accountContacts.get(d.id));
      });
      familySnap.docs.forEach((d) => {
        const pid = d.data().playerId?.trim();
        const ownerUid = d.ref.parent.parent?.id;
        if (pid && accountContacts.has(ownerUid) && !fromAccounts.has(pid)) {
          fromAccounts.set(pid, accountContacts.get(ownerUid));
        }
      });

      for (const [pid, contact] of fromAccounts) {
        await saveContact(pid, contact);
      }

      // 2. Old combined field on public player docs
      let split = 0;
      let unreadable = 0;
      for (const playerDoc of playersSnap.docs) {
        const data = playerDoc.data();
        if (!("emailPhoneNumber" in data)) continue;
        const pid = data.playerId?.trim();
        const raw = String(data.emailPhoneNumber ?? "").trim();
        const parsed = splitLegacyContact(raw);
        const recognised = Boolean(parsed.email || parsed.phoneNumber);

        if (raw && !recognised && !fromAccounts.has(pid)) {
          unreadable++; // keep the text so a professor can fix it by hand
          continue;
        }
        if (pid && recognised && !fromAccounts.has(pid)) {
          await saveContact(pid, parsed);
          split++;
        }
        await updateDoc(doc(database, "players", playerDoc.id), {
          emailPhoneNumber: deleteField(),
        });
      }

      setResult({ fromAccounts: fromAccounts.size, split, unreadable });
    } catch (err) {
      console.error("Contact migration failed:", err);
      setError("Noe gikk galt under flyttingen. Ingenting er slettet som ikke er lagret.");
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <section className={styles.toolCard}>
      <h3 className={styles.toolTitle}>Flytt kontaktinfo til privat lagring</h3>
      <p className={styles.toolText}>
        Tidligere ble «Epost og/eller Mobil» lagret på spillerne, der alle kunne
        lese det. Dette flytter e-post og mobil til en egen samling som bare
        professorer kan se, og fjerner den offentlige kopien. Trygt å kjøre flere
        ganger.
      </p>
      <button
        type="button"
        className={styles.toolButton}
        onClick={runMigration}
        disabled={isRunning}
      >
        {isRunning ? "Flytter..." : "Flytt kontaktinfo"}
      </button>
      {result && (
        <div className={styles.toolResult}>
          <p>{result.fromAccounts} spillere fikk kontaktinfo fra brukerprofilen.</p>
          <p>{result.split} spillere fikk gammel kontaktinfo delt i e-post og mobil.</p>
          {result.unreadable > 0 && (
            <p>
              {result.unreadable} spillere har kontaktinfo som ikke kunne tolkes.
              Den er ikke slettet; åpne spilleren i spillerlisten og rett den opp.
            </p>
          )}
        </div>
      )}
      {error && <p className={styles.toolError}>{error}</p>}
    </section>
  );
};

export default ContactMigration;
