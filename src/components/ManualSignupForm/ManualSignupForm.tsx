import { useEffect, useState } from "react";
import styles from "./ManualSignupForm.module.css";
import Button from "../Button/Button";
import { database } from "../../firestoreConfig";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { useJoinEventFormValidation } from "../../hooks/useJoinEventFormValidation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { faExclamationCircle } from "@fortawesome/free-solid-svg-icons/faExclamationCircle";
import { useAuthContext } from "../../context/authContext";
import { getContact } from "../../utils/contactUtils";
import {
  DECK_LIST_EVENT_TYPES,
  getMaxPlayers,
  isCasualEvent,
  isDeckListDeadlinePassed,
  registerSinglePlayer,
} from "../../utils/eventRegistration";
import { getErrorMessage } from "../../utils/errors";
import type { ChangeEvent, FormEvent, InputHTMLAttributes } from "react";
import type { Contact, EventDoc, PlayerDoc } from "../../types";

interface ManualSignupFormProps {
  eventId: string;
  /** The whole event document */
  eventData: EventDoc;
  setShowPopUpMessage: (show: boolean) => void;
  setPopUpMessage: (message: string) => void;
  embedded?: boolean;
  alwaysShowDeckList?: boolean;
}

const EMPTY_FORM = {
  playerId: "",
  firstName: "",
  lastName: "",
  birthYear: "",
  email: "",
  phoneNumber: "",
};

/**
 * Sign up one player by typing in their details. Used by guests, and inside
 * "Min påmelding" for signing up someone outside your own account.
 * `embedded` drops the outer card so it sits inside another card.
 * `alwaysShowDeckList` keeps the "Lever deckliste" banner on top at all
 * times (guests have no other way back to it); otherwise it only shows
 * right after a signup.
 */
const ManualSignupForm = ({
  eventId,
  eventData,
  setShowPopUpMessage,
  setPopUpMessage,
  embedded = false,
  alwaysShowDeckList = false,
}: ManualSignupFormProps) => {
  const { isAdmin } = useAuthContext();
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [justSignedUp, setJustSignedUp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { validationErrors, setValidationErrors, validate } =
    useJoinEventFormValidation();

  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handlePlayerSearch = async () => {
    try {
      const snapshot = await getDocs(
        query(collection(database, "players"), where("playerId", "==", formData.playerId)),
      );
      if (snapshot.empty) {
        setFeedbackMessage("Fant ingen spiller med denne Player ID-en.");
        return;
      }

      const player = snapshot.docs[0].data() as PlayerDoc;

      // Contact info is private: only professors may read it, so only they
      // get email + mobile filled in. Everyone else types it themselves.
      let contact: Partial<Contact> | null = null;
      if (isAdmin) {
        try {
          contact = await getContact(player.playerId);
        } catch (contactError) {
          console.warn("Could not load contact info:", getErrorMessage(contactError));
        }
      }

      setFormData((prev) => ({
        ...prev,
        playerId: player.playerId ?? "",
        firstName: player.firstName ?? "",
        lastName: player.lastName ?? "",
        birthYear: player.birthYear ?? "",
        ...(contact && {
          email: contact.email ?? "",
          phoneNumber: contact.phoneNumber ?? "",
        }),
      }));
      setValidationErrors({});
    } catch (error) {
      console.error(getErrorMessage(error));
    }
  };

  // Casual days only need to know who's coming: Player ID is optional and
  // no contact info is asked for
  const isCasual = isCasualEvent(eventData.eventData?.typeOfEvent);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const options = { optionalPlayerId: isCasual, skipContact: isCasual };
    if (validate(formData, options).length > 0) return;

    setIsSubmitting(true);
    try {
      const eventRef = doc(database, "events", eventId);
      const eventSnap = await getDoc(eventRef);
      if (!eventSnap.exists()) {
        setFeedbackMessage("Eventet finnes ikke.");
        return;
      }

      const maxPlayers = getMaxPlayers(eventSnap.data().eventData);
      const result = await registerSinglePlayer(eventRef, formData, maxPlayers);

      setPopUpMessage(result.message);
      setShowPopUpMessage(true);
      if (result.alreadyRegistered) return;

      if (result.active) setJustSignedUp(true);
      setFormData(EMPTY_FORM);
    } catch (error) {
      console.error("Error joining event:", error);
      setFeedbackMessage("Noe gikk galt, prøv igjen.");
    } finally {
      setIsSubmitting(false);
    }
  };

  type Field = keyof typeof EMPTY_FORM;

  const renderFieldError = (field: Field) => (
    <p className={styles.errorMessage}>
      {validationErrors[field] && (
        <>
          <FontAwesomeIcon icon={faExclamationCircle} className={styles.errorIcon} />{" "}
          {validationErrors[field]}
        </>
      )}
    </p>
  );

  const renderTextField = (
    name: Field,
    label: string,
    props?: InputHTMLAttributes<HTMLInputElement>,
  ) => (
    <div className={styles.groupContainer}>
      <label htmlFor={name} className={styles.label}>
        {label}
      </label>
      <input
        type="text"
        name={name}
        id={name}
        className={styles.input}
        value={formData[name]}
        onChange={handleChange}
        {...props}
      />
      {renderFieldError(name)}
    </div>
  );

  const deckListOpen =
    DECK_LIST_EVENT_TYPES.includes(eventData.eventData?.typeOfEvent ?? "") &&
    !isDeckListDeadlinePassed(eventData.eventData?.eventDate);

  const deckListBanner = (atTop: boolean) => (
    <div
      className={`${styles.deckListLinkBanner} ${atTop ? styles.deckListLinkBannerTop : ""}`}
    >
      <p className={styles.deckListLinkText}>
        {atTop
          ? "Dette eventet krever deckliste. Allerede påmeldt? Lever den her:"
          : "Dette eventet krever deckliste. Lever den her:"}
      </p>
      <a href={`/event/${eventId}/deck-list-submit`} className={styles.deckListLinkBtn}>
        Lever deckliste
      </a>
    </div>
  );

  return (
    <div className={embedded ? styles.embeddedWrapper : styles.wrapper}>
      {deckListOpen && alwaysShowDeckList && deckListBanner(true)}

      <form
        className={embedded ? styles.formEmbedded : styles.form}
        noValidate
        onSubmit={handleSubmit}
      >
        <fieldset className={styles.fieldset}>
          {!embedded && <legend className={styles.legend}>Påmelding</legend>}

          <div className={styles.groupContainer}>
            <label
              htmlFor="playerId"
              className={styles.label}
              title="Player ID er tildelt via Pokèmon Play!"
            >
              {isCasual ? "Player ID (valgfritt)" : "Player ID *"}
            </label>
            <div className={styles.searchBarContainer}>
              <input
                type="text"
                name="playerId"
                id="playerId"
                className={styles.input}
                placeholder={
                  isCasual
                    ? "Fyll gjerne inn om du har en"
                    : "Kan søke om du har spilt hos oss før"
                }
                maxLength={20}
                value={formData.playerId}
                onChange={handleChange}
              />
              <Button
                className={styles.searchButton}
                type="button"
                onClick={handlePlayerSearch}
                ariaLabel="Søk etter spiller"
              >
                <FontAwesomeIcon icon={faMagnifyingGlass} />
              </Button>
            </div>
            {renderFieldError("playerId")}
          </div>

          {renderTextField("firstName", "Fornavn *", { placeholder: "John", maxLength: 50 })}
          {renderTextField("lastName", "Etternavn *", { placeholder: "Doe", maxLength: 50 })}
          {renderTextField("birthYear", "Fødselsår *", { placeholder: "YYYY", maxLength: 4 })}
          {/* Contact info only for tournaments (waitlist etc.) */}
          {!isCasual && (
            <>
          {renderTextField("email", "E-post *", {
            type: "email",
            autoComplete: "email",
            placeholder: "navn@eksempel.no",
            maxLength: 100,
          })}

          <div className={styles.groupContainer}>
            <label htmlFor="phoneNumber" className={styles.label}>
              Mobil *
            </label>
            <input
              type="tel"
              name="phoneNumber"
              id="phoneNumber"
              autoComplete="tel"
              inputMode="tel"
              className={styles.input}
              placeholder="f.eks. 412 34 567"
              maxLength={20}
              value={formData.phoneNumber}
              onChange={handleChange}
            />
            {renderFieldError("phoneNumber")}
            <p className={styles.contactHint}>
              Brukes kun av Kanoncon-professorene, f.eks. ved venteliste. Vises
              ikke offentlig.
            </p>
          </div>
            </>
          )}

          <div className={styles.groupContainer}>
            <Button className={styles.submitButton} type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Melder på..." : "Meld på"}
            </Button>
          </div>

          {feedbackMessage && (
            <div className={styles.feedbackContainer}>
              <p className={styles.feedbackMessage}>{feedbackMessage}</p>
            </div>
          )}
        </fieldset>
      </form>

      {deckListOpen && justSignedUp && !alwaysShowDeckList && deckListBanner(false)}
    </div>
  );
};

export default ManualSignupForm;
