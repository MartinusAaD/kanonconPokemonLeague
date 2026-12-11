import styles from "./EventForm.module.css";
import Button from "../../components/Button/Button";
import BackButton from "../BackButton/BackButton";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { database } from "../../firestoreConfig";
import { useEventCreateValidation } from "../../hooks/useEventCreateValidation";
import { lazy, Suspense, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { ChangeEvent, FormEvent } from "react";
import type { EventData, RichTextValue } from "../../types";
import { isCasualEvent } from "../../utils/eventRegistration";

// The rich-text editor is only needed here, so load it on demand
const DescriptionEditor = lazy(() =>
  import("../DescriptionEditor/DescriptionEditor"),
);

const defaultEventData: EventData = {
  eventTitle: "",
  typeOfEvent: "",
  eventDate: "",
  startTime: "",
  endTime: "",
  registrationTime: "",
  maxPlayerCount: "",
  description: "",
  isEventHidden: false,
};

const DESCRIPTION_MAX_LENGTH = 2000;

const REGULAR_TIME_EVENT_TYPES: string[] = ["casual", "casualTrade", "tradeDay"];
const REGISTRATION_TIME_EVENT_TYPES: string[] = [
  "preRelease",
  "leagueChallenge",
  "leagueCup",
  "casualTournament",
];

const EventForm = () => {
  const { id } = useParams(); // If editing, this will be set
  const [loading, setLoading] = useState(true);
  const [eventData, setEventData] = useState(defaultEventData);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [descriptionLength, setDescriptionLength] = useState(0);
  const [descriptionError, setDescriptionError] = useState("");
  // Casual days: the player limit is optional (empty = no limit)
  const isCasual = isCasualEvent(eventData.typeOfEvent);
  const isRegularTimeEvent = REGULAR_TIME_EVENT_TYPES.includes(
    eventData.typeOfEvent,
  );
  const isRegistrationTimeEvent = REGISTRATION_TIME_EVENT_TYPES.includes(
    eventData.typeOfEvent,
  );

  const { validationErrors, setValidationErrors, validate } =
    useEventCreateValidation();

  // Fetch event if editing
  useEffect(() => {
    const fetchEvent = async () => {
      if (id) {
        try {
          const docRef = doc(database, "events", id);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            setEventData({ ...defaultEventData, ...(docSnap.data().eventData as Partial<EventData>) });
          } else {
            console.error("Event not found");
          }
        } catch (error) {
          console.error("Error fetching event:", error);
        }
      }
      setLoading(false);
    };

    fetchEvent();
  }, [id]);

  // Reset feedback message after 5 seconds
  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    const checked = (e.target as HTMLInputElement).checked;
    setEventData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const resetForm = () => {
    setEventData(defaultEventData);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const errors = validate(eventData, { optionalMaxPlayers: isCasual });
    const descriptionTooLong = descriptionLength > DESCRIPTION_MAX_LENGTH;
    setDescriptionError(
      descriptionTooLong
        ? `Beskrivelsen er for lang (maks ${DESCRIPTION_MAX_LENGTH} tegn).`
        : "",
    );
    if (errors.length > 0 || descriptionTooLong) {
      console.log("Form is not valid!");
      return;
    }

    try {
      if (!id) {
        // Create new event
        await addDoc(collection(database, "events"), {
          eventData,
          createdAt: serverTimestamp(),
        });
        setFeedbackMessage("Nytt event er lagt til i registeret!");
        resetForm();
      } else {
        // Update existing event
        await updateDoc(doc(database, "events", id), { eventData });
        setFeedbackMessage("Eventet har blitt oppdatert!");
      }
    } catch (error) {
      console.error(id ? "Error editing event" : "Error creating event", error);
      setFeedbackMessage("Noe gikk galt, prøv igjen.");
    }
  };

  if (loading) return <div>Laster event...</div>;
  if (
    id &&
    !eventData.eventTitle &&
    !eventData.typeOfEvent &&
    !eventData.eventDate
  )
    return <div>Eventet finnes ikke.</div>;

  return (
    <div className={styles.createEventWrapper}>
      <div className={styles.formContainer}>
        <div className={styles.backRow}>
          <BackButton fallback={id ? `/event/${id}` : "/events"} />
        </div>
        <form className={styles.form} noValidate onSubmit={handleSubmit}>
          <fieldset className={styles.fieldset}>
            <div className={styles.groupContainer}>
              <h1 className={styles.header}>
                {id ? "Rediger Event" : "Nytt Event"}
              </h1>
            </div>

            {/* Event Title */}
            <div className={styles.groupContainer}>
              <label htmlFor="eventTitle" className={styles.label}>
                Event Tittel *
              </label>
              <input
                type="text"
                className={styles.input}
                name="eventTitle"
                id="eventTitle"
                placeholder="Pre-Release, Mega Evolution"
                onChange={handleChange}
                value={eventData.eventTitle}
              />
              <p className={styles.errorMessage}>
                {validationErrors.eventTitle}
              </p>
            </div>

            {/* Type of Event */}
            <div className={styles.groupContainer}>
              <label htmlFor="typeOfEvent" className={styles.label}>
                Event Type *
              </label>
              <select
                name="typeOfEvent"
                id="typeOfEvent"
                onChange={handleChange}
                value={eventData.typeOfEvent}
              >
                <option value="">Velg event</option>
                <option value="casual">Casual</option>
                <option value="tradeDay">Trade Day</option>
                <option value="casualTrade">Casual & Trade Day</option>
                <option value="casualTournament">Casual Turnering</option>
                <option value="preRelease">Pre-Release</option>
                <option value="leagueChallenge">League Challenge</option>
                <option value="leagueCup">League Cup</option>
              </select>
              <p className={styles.errorMessage}>
                {validationErrors.typeOfEvent}
              </p>
            </div>

            {/* Event Date */}
            <div className={styles.groupContainer}>
              <label htmlFor="eventDate" className={styles.label}>
                Event Dato *
              </label>
              <input
                type="date"
                className={styles.input}
                name="eventDate"
                id="eventDate"
                onChange={handleChange}
                value={eventData.eventDate}
              />
              <p className={styles.errorMessage}>
                {validationErrors.eventDate}
              </p>
            </div>

            {/* Regular Start/End Time */}
            {isRegularTimeEvent && (
              <>
                <div className={styles.groupContainer}>
                  <label htmlFor="startTime" className={styles.label}>
                    Fra Klokkeslett *
                  </label>
                  <input
                    type="time"
                    className={styles.input}
                    name="startTime"
                    id="startTime"
                    onChange={handleChange}
                    value={eventData.startTime}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.startTime}
                  </p>
                </div>

                <div className={styles.groupContainer}>
                  <label htmlFor="endTime" className={styles.label}>
                    Til Klokkeslett *
                  </label>
                  <input
                    type="time"
                    className={styles.input}
                    name="endTime"
                    id="endTime"
                    onChange={handleChange}
                    value={eventData.endTime}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.endTime}
                  </p>
                </div>
              </>
            )}

            {/* Registration/Event Start Time */}
            {isRegistrationTimeEvent && (
              <>
                <div className={styles.groupContainer}>
                  <label htmlFor="registrationTime" className={styles.label}>
                    Registrering Åpner *
                  </label>
                  <input
                    type="time"
                    className={styles.input}
                    name="registrationTime"
                    id="registrationTime"
                    onChange={handleChange}
                    value={eventData.registrationTime}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.registrationTime}
                  </p>
                </div>

                <div className={styles.groupContainer}>
                  <label htmlFor="startTime" className={styles.label}>
                    Event Starter *
                  </label>
                  <input
                    type="time"
                    className={styles.input}
                    name="startTime"
                    id="startTime"
                    onChange={handleChange}
                    value={eventData.startTime}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.startTime}
                  </p>
                </div>
              </>
            )}

            {/* Max Player Count */}
            {eventData.typeOfEvent && (
              <div className={styles.groupContainer}>
                <label htmlFor="maxPlayerCount" className={styles.label}>
                  {isCasual
                    ? "Maksimum Antall Spillere (valgfritt)"
                    : "Maksimum Antall Spillere *"}
                </label>
                <input
                  type="number"
                  className={styles.input}
                  placeholder={isCasual ? "Tomt = ingen grense" : "00"}
                  name="maxPlayerCount"
                  id="maxPlayerCount"
                  onChange={handleChange}
                  value={eventData.maxPlayerCount}
                />
                <p className={styles.errorMessage}>
                  {validationErrors.maxPlayerCount}
                </p>
              </div>
            )}

            {/* Description */}
            <div className={styles.groupContainer}>
              <label htmlFor="description" className={styles.label}>
                Beskrivelse
              </label>
              <Suspense
                fallback={<div className={styles.editorLoading}>Laster editor…</div>}
              >
                <DescriptionEditor
                  id="description"
                  value={eventData.description}
                  onChange={(description: RichTextValue, length: number) => {
                    setEventData((prev) => ({ ...prev, description }));
                    setDescriptionLength(length);
                  }}
                  maxLength={DESCRIPTION_MAX_LENGTH}
                  placeholder="Fortell spillerne om eventet: format, premier, hva de må ta med... 🎉"
                />
              </Suspense>
              <p className={styles.errorMessage}>{descriptionError}</p>
            </div>

            {/* Hidden Checkbox */}
            <div className={styles.checkboxContainer}>
              <input
                type="checkbox"
                name="isEventHidden"
                id="isEventHidden"
                checked={eventData.isEventHidden}
                onChange={handleChange}
              />
              <label htmlFor="isEventHidden">
                Huk av for å skjule eventet for spillere.
              </label>
            </div>

            <div className={styles.groupContainer}>
              <Button type="submit" className={styles.submitButton}>
                Fullfør
              </Button>
            </div>

            {feedbackMessage && (
              <div className={styles.groupContainer}>
                <h2 className={styles.feedbackMessage}>{feedbackMessage}</h2>
              </div>
            )}
          </fieldset>
        </form>
        <div className={`${styles.backRow} ${styles.backRowBottom}`}>
          <BackButton fallback={id ? `/event/${id}` : "/events"} />
        </div>
      </div>
    </div>
  );
};

export default EventForm;
