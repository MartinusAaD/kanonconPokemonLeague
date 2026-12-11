import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { getErrorMessage } from "../../utils/errors";
import type { Contact } from "../../types";
import styles from "./PlayerForm.module.css";
import { useJoinEventFormValidation } from "../../hooks/useJoinEventFormValidation";
import Button from "../Button/Button";
import BackButton from "../BackButton/BackButton";
import {
  addDoc,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { database } from "../../firestoreConfig";
import { useLocation, useParams } from "react-router-dom";
import {
  getContact,
  saveContact,
  validateContact,
} from "../../utils/contactUtils";

const EMPTY_FORM = {
  playerId: "",
  firstName: "",
  lastName: "",
  birthYear: "",
  email: "",
  phoneNumber: "",
};

const PlayerForm = () => {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [isInEditMode, setIsInEditMode] = useState(false);
  const [docId, setDocId] = useState<string | null>(null);
  const [originalPlayerId, setOriginalPlayerId] = useState("");
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { id } = useParams();
  const location = useLocation().pathname;

  const { validationErrors, setValidationErrors, validate } =
    useJoinEventFormValidation();

  //Check ifInEditMode or not
  useEffect(() => {
    const checkFormFunction = () => {
      if (location !== "/add-player") {
        setIsInEditMode(true);
      }
    };
    checkFormFunction();
  }, [location]);

  // For editing players
  useEffect(() => {
    const fetchPlayer = async () => {
      if (!id) return;

      try {
        const playersRef = collection(database, "players");
        const q = query(playersRef, where("playerId", "==", id)); // use correct field name
        const snapshot = await getDocs(q);

        if (snapshot.empty) {
          console.log("No player with this ID was found");
          return;
        }

        const docData = snapshot.docs[0].data(); // <- use this
        setDocId(snapshot.docs[0].id);
        setOriginalPlayerId(docData.playerId ?? "");

        // Contact info lives in the private playerContacts collection
        let contact: Partial<Contact> | null = null;
        try {
          contact = await getContact(docData.playerId);
        } catch (contactError) {
          console.warn("Could not load contact info:", getErrorMessage(contactError));
        }

        setFormData({
          playerId: docData.playerId ?? "",
          firstName: docData.firstName ?? "",
          lastName: docData.lastName ?? "",
          birthYear: docData.birthYear ?? "",
          email: contact?.email ?? "",
          phoneNumber: contact?.phoneNumber ?? "",
        });
      } catch (error) {
        console.log(getErrorMessage(error));
      }
    };

    fetchPlayer();
  }, [id]);

  useEffect(() => {
    if (!feedbackMessage) return;

    const timer = setTimeout(() => setFeedbackMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  const resetForm = () => {
    // Edit mode keeps the saved values on screen; add mode starts fresh
    if (!isInEditMode) setFormData(EMPTY_FORM);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    // Admins may save a player without contact info, but anything typed must be valid
    const errors = validate(formData, { skipContact: true });
    const contactErrors = validateContact(formData);
    if (!formData.email.trim()) delete contactErrors.email;
    if (!formData.phoneNumber.trim()) delete contactErrors.phoneNumber;
    if (errors.length > 0 || Object.keys(contactErrors).length > 0) {
      setValidationErrors((prev) => ({ ...prev, ...contactErrors }));
      return;
    }
    const hasContact = Boolean(formData.email.trim() || formData.phoneNumber.trim());
    const playerFields = {
      playerId: formData.playerId.trim(),
      firstName: formData.firstName,
      lastName: formData.lastName,
      birthYear: formData.birthYear,
    };

    setIsSubmitting(true);
    try {
      if (isInEditMode) {
        const newPlayerId = formData.playerId.trim();
        const playerIdChanged = newPlayerId !== originalPlayerId;

        // Check new ID isn't already taken by a different player doc
        if (playerIdChanged) {
          const existing = await getDocs(
            query(
              collection(database, "players"),
              where("playerId", "==", newPlayerId),
            ),
          );
          if (!existing.empty && existing.docs[0].id !== docId) {
            setFeedbackMessage("Denne Player ID-en er allerede i bruk!");
            return;
          }
        }

        // Cascade first — before touching the player doc so nothing ends up inconsistent
        if (playerIdChanged) {
          const eventsSnap = await getDocs(collection(database, "events"));
          for (const eventDoc of eventsSnap.docs) {
            for (const subName of [
              "activePlayersList",
              "waitListedPlayers",
              "removedPlayers",
            ]) {
              const subRef = collection(
                database,
                "events",
                eventDoc.id,
                subName,
              );
              const snap = await getDocs(
                query(subRef, where("playerId", "==", originalPlayerId)),
              );
              for (const d of snap.docs) {
                await updateDoc(d.ref, { playerId: newPlayerId });
              }
            }
          }

          // Cascade: update playerId in users collection if the old ID was claimed
          const usersSnap = await getDocs(
            query(
              collection(database, "users"),
              where("playerId", "==", originalPlayerId),
            ),
          );
          for (const d of usersSnap.docs) {
            await updateDoc(d.ref, { playerId: newPlayerId });
          }
        }

        // Update the player document only after cascade succeeds
        const playersRef = doc(database, "players", docId!);
        await updateDoc(playersRef, playerFields);
        if (hasContact) await saveContact(newPlayerId, formData);

        if (playerIdChanged) {
          setOriginalPlayerId(newPlayerId);
        }

        setFeedbackMessage("Spiller er oppdatert!");
      } else {
        await addDoc(collection(database, "players"), {
          ...playerFields,
          joinedAt: serverTimestamp(),
        });
        if (hasContact) await saveContact(playerFields.playerId, formData);
        setFeedbackMessage("Spiller er lagt til!");
      }
    } catch (error) {
      console.log(getErrorMessage(error));
      setFeedbackMessage("Noe gikk galt, prøv igjen.");
    } finally {
      setIsSubmitting(false);
    }
    resetForm();
  };

  return (
    <div className={styles.playerFormContainer}>
      <div className={styles.formContainer}>
        <div className={styles.backRow}>
          <BackButton fallback="/player-list" />
        </div>
        <h1 className={styles.header}>
          {isInEditMode ? "Rediger Spiller" : "Legg til Spiller"}
        </h1>
        <form className={styles.form} noValidate onSubmit={handleSubmit}>
          <fieldset className={styles.fieldset}>
            {/* Player ID */}
            <div className={styles.groupContainer}>
              <label
                htmlFor="playerId"
                className={styles.label}
                title="Player ID er tildelt via Pokèmon Play!"
              >
                Player ID *
              </label>
              <div className={styles.searchBarContainer}>
                <input
                  type="text"
                  name="playerId"
                  id="playerId"
                  className={styles.input}
                  placeholder="Kan søke om du har spilt hoss oss før"
                  maxLength={20}
                  value={formData.playerId}
                  onChange={handleChange}
                  title="Kan kun inneholde tall"
                  disabled={false}
                />
              </div>
              <p className={styles.errorMessage}>{validationErrors.playerId}</p>
            </div>

            {/* First Name */}
            <div className={styles.groupContainer}>
              <label
                htmlFor="firstName"
                className={styles.label}
                title="Fornavnet som tilhører Player IDen"
              >
                Fornavn *
              </label>
              <input
                type="text"
                name="firstName"
                id="firstName"
                className={styles.input}
                placeholder="Skriv inn fornavnet ditt"
                maxLength={50}
                value={formData.firstName}
                onChange={handleChange}
                title="Fornavnet som tilhører Player IDen"
              />
              <p className={styles.errorMessage}>
                {validationErrors.firstName}
              </p>
            </div>

            {/* Last Name */}
            <div className={styles.groupContainer}>
              <label
                htmlFor="lastName"
                className={styles.label}
                title="Etternavnet som tilhører Player IDen"
              >
                Etternavn *
              </label>
              <input
                type="text"
                name="lastName"
                id="lastName"
                className={styles.input}
                placeholder="Skriv inn etternavnet ditt"
                maxLength={50}
                value={formData.lastName}
                onChange={handleChange}
                title="Etternavnet som tilhører Player IDen"
              />
              <p className={styles.errorMessage}>{validationErrors.lastName}</p>
            </div>

            {/* Birth Year */}
            <div className={styles.groupContainer}>
              <label
                htmlFor="birthYear"
                className={styles.label}
                title="Fødselsåret som tilhører Player IDen"
              >
                Fødselsår *
              </label>
              <input
                type="text"
                name="birthYear"
                id="birthYear"
                className={styles.input}
                placeholder="Skriv inn fødselsåret ditt"
                maxLength={4}
                value={formData.birthYear}
                onChange={handleChange}
                title="Fødselsåret som tilhører Player IDen"
              />
              <p className={styles.errorMessage}>
                {validationErrors.birthYear}
              </p>
            </div>

            {/* Email + mobile (private — only professors can see these) */}
            <div className={styles.groupContainer}>
              <label htmlFor="email" className={styles.label} title="Brukes ved venteliste.">
                E-post
              </label>
              <input
                type="email"
                name="email"
                id="email"
                className={styles.input}
                placeholder="navn@eksempel.no"
                maxLength={100}
                value={formData.email}
                onChange={handleChange}
              />
              <p className={styles.errorMessage}>{validationErrors.email}</p>
            </div>

            <div className={styles.groupContainer}>
              <label htmlFor="phoneNumber" className={styles.label} title="Brukes ved venteliste.">
                Mobil
              </label>
              <input
                type="tel"
                name="phoneNumber"
                id="phoneNumber"
                inputMode="tel"
                className={styles.input}
                placeholder="f.eks. 412 34 567"
                maxLength={20}
                value={formData.phoneNumber}
                onChange={handleChange}
              />
              <p className={styles.errorMessage}>{validationErrors.phoneNumber}</p>
            </div>

            {/* Submit */}
            <div className={styles.groupContainer}>
              <Button
                className={styles.submitButton}
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <span className={styles.loadingSpinner} />
                ) : (
                  "Send Inn"
                )}
              </Button>
            </div>

            {/* Feedback */}
            {feedbackMessage && (
              <div className={styles.feedbackContainer}>
                <h2 className={styles.feedbackMessage}>{feedbackMessage}</h2>
              </div>
            )}
          </fieldset>
        </form>
        <div className={`${styles.backRow} ${styles.backRowBottom}`}>
          <BackButton fallback="/player-list" />
        </div>
      </div>
    </div>
  );
};

export default PlayerForm;
