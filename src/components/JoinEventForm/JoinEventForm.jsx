import React, { useEffect, useState } from "react";
import styles from "./JoinEventForm.module.css";
import Button from "../Button/Button";
import { database } from "../../firestoreConfig";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDoc,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { useJoinEventFormValidation } from "../../hooks/useJoinEventFormValidation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { faExclamationCircle } from "@fortawesome/free-solid-svg-icons/faExclamationCircle";
import { getAuthContext } from "../../context/authContext";
import { Link } from "react-router-dom";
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

// ─── Shared registration logic ───────────────────────────────────────────────

/**
 * Attempt to register a single player for an event.
 * Returns { success: boolean, message: string, alreadyRegistered?: boolean }
 */
const registerSinglePlayer = async (eventRef, playerData, maxPlayers) => {
  const { playerId, firstName, lastName, birthYear, email, phoneNumber } =
    playerData;

  // Upsert the public player document (name/birth year only — no contact info)
  const playersRef = collection(database, "players");
  const playerQuery = query(playersRef, where("playerId", "==", playerId));
  const playerSnap = await getDocs(playerQuery);

  if (playerSnap.empty) {
    await addDoc(playersRef, {
      playerId,
      firstName,
      lastName,
      birthYear,
      joinedAt: serverTimestamp(),
    });
  } else {
    await updateDoc(playerSnap.docs[0].ref, {
      firstName,
      lastName,
      birthYear,
    });
  }

  // Contact info goes to the private, admin-only collection
  if (email || phoneNumber) {
    await saveContact(playerId, { email, phoneNumber });
  }

  // Check if already registered
  const activeRef = collection(eventRef, "activePlayersList");
  const waitlistRef = collection(eventRef, "waitListedPlayers");
  const [activeSnap, waitSnap] = await Promise.all([
    getDocs(query(activeRef, where("playerId", "==", playerId))),
    getDocs(query(waitlistRef, where("playerId", "==", playerId))),
  ]);

  if (!activeSnap.empty || !waitSnap.empty) {
    return {
      success: false,
      alreadyRegistered: true,
      message: `${firstName} ${lastName} er allerede påmeldt dette eventet.`,
    };
  }

  // Remove from removedPlayers if they were previously removed
  const removedRef = collection(eventRef, "removedPlayers");
  const removedSnap = await getDocs(
    query(removedRef, where("playerId", "==", playerId)),
  );
  for (const removedDoc of removedSnap.docs) {
    await deleteDoc(removedDoc.ref);
  }

  const [activeCountSnap, waitCountSnap] = await Promise.all([
    getDocs(activeRef),
    getDocs(waitlistRef),
  ]);
  const activeCount = activeCountSnap.size;
  const waitlistCount = waitCountSnap.size;
  const goesActive = activeCount < maxPlayers && waitlistCount === 0;

  // Document ID = playerId, so a double-tap or a retry can't create a second
  // entry for the same player (the repeat write is rejected as an update).
  await setDoc(doc(goesActive ? activeRef : waitlistRef, playerId), {
    playerId,
    joinedAt: serverTimestamp(),
  });

  return goesActive
    ? {
        success: true,
        active: true,
        message: `${firstName} ${lastName} er påmeldt som aktiv spiller!`,
      }
    : {
        success: true,
        active: false,
        message: `${firstName} ${lastName} ble lagt til i ventelisten.`,
      };
};

// ─── Component ───────────────────────────────────────────────────────────────

const JoinEventForm = ({
  id,
  eventData,
  setShowPopUpMessage,
  setPopUpMessage,
}) => {
  const { user, isAdmin } = getAuthContext();
  const isLoggedIn = !!user;

  // ── Manual form state (guests / admins) ──
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [deckListLink, setDeckListLink] = useState(null);
  const { validationErrors, setValidationErrors, validate } =
    useJoinEventFormValidation();

  const DECK_LIST_EVENT_TYPES = ["leagueChallenge", "leagueCup"];

  // ── Player selector state (logged-in players) ──
  const [accountPlayers, setAccountPlayers] = useState([]); // [{...userData}, ...familyMembers]
  // The account holder's contact info — used for themselves and family members
  const [accountContact, setAccountContact] = useState({ email: "", phoneNumber: "" });
  const [loadingPlayers, setLoadingPlayers] = useState(true);
  const [selectedPlayers, setSelectedPlayers] = useState([]); // ordered selection
  const [isSubmittingSelector, setIsSubmittingSelector] = useState(false);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);

  useEffect(() => {
    if (!feedbackMessage) return;
    const timer = setTimeout(() => setFeedbackMessage(""), 5000);
    return () => clearTimeout(timer);
  }, [feedbackMessage]);

  // Fetch account players when logged in as player
  useEffect(() => {
    if (!isLoggedIn || !user?.uid) return;

    const fetchAccountPlayers = async () => {
      try {
        // Fetch user profile
        const userDocSnap = await getDoc(doc(database, "users", user.uid));
        const userData = userDocSnap.exists() ? userDocSnap.data() : {};

        setAccountContact({
          email: userData.email || user.email || "",
          phoneNumber: userData.phoneNumber ?? "",
        });

        const list = [
          {
            id: "self",
            firstName: userData.firstName ?? "",
            lastName: userData.lastName ?? "",
            playerId: userData.playerId ?? "",
            birthYear: userData.birthYear ?? "",
            isSelf: true,
          },
        ];

        // Fetch family members
        const fmSnap = await getDocs(
          collection(database, "users", user.uid, "familyMembers"),
        );
        fmSnap.docs.forEach((d) => {
          const fm = d.data();
          list.push({
            id: d.id,
            firstName: fm.firstName ?? "",
            lastName: fm.lastName ?? "",
            playerId: fm.playerId ?? "",
            birthYear: fm.birthYear ?? "",
            isSelf: false,
          });
        });

        setAccountPlayers(list);
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingPlayers(false);
      }
    };

    fetchAccountPlayers();
  }, [isLoggedIn, user?.uid, user?.email]);

  // Logged-in sign-ups use the profile's contact info, so it must be complete
  const accountContactMissing =
    isLoggedIn &&
    !loadingPlayers &&
    Object.keys(validateContact(accountContact)).length > 0;

  // ─── Manual form handlers ─────────────────────────────────────────────────

  const resetForm = () => {
    setFormData(EMPTY_FORM);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handlePlayerSearch = async () => {
    try {
      const playersRef = collection(database, "players");
      const q = query(playersRef, where("playerId", "==", formData.playerId));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        console.log("No player with said ID found");
        return;
      }

      const player = snapshot.docs[0].data();

      // Contact info is private: only professors may read it, so only they
      // get email + mobile filled in. Everyone else types it themselves.
      let contact = null;
      if (isAdmin) {
        try {
          contact = await getContact(player.playerId);
        } catch (contactError) {
          console.warn("Could not load contact info:", contactError.message);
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
      console.error(error.message);
    }
  };

  const handleManualSubmit = async (e) => {
    e.preventDefault();
    if (validate(formData).length > 0) return;

    setIsSubmittingManual(true);
    try {
      const eventRef = doc(database, "events", id);
      const eventSnap = await getDoc(eventRef);

      if (!eventSnap.exists()) {
        setFeedbackMessage("Eventet finnes ikke.");
        return;
      }

      const eventDataFromDB = eventSnap.data().eventData;
      const maxPlayers = Number(eventDataFromDB.maxPlayerCount);

      const result = await registerSinglePlayer(eventRef, formData, maxPlayers);

      if (result.alreadyRegistered) {
        setPopUpMessage(result.message);
        setShowPopUpMessage(true);
        return;
      }

      setPopUpMessage(result.message);
      setShowPopUpMessage(true);
      if (result.active && DECK_LIST_EVENT_TYPES.includes(eventData.eventData?.typeOfEvent)) {
        setDeckListLink(`/event/${id}/deck-list-submit`);
      }
      resetForm();
    } catch (error) {
      console.error("Error joining event:", error);
      setFeedbackMessage("Noe gikk galt, prøv igjen.");
    } finally {
      setIsSubmittingManual(false);
    }
  };

  // ─── Selector handlers ────────────────────────────────────────────────────

  const togglePlayerSelection = (player) => {
    setSelectedPlayers((prev) => {
      const alreadySelected = prev.some((p) => p.id === player.id);
      if (alreadySelected) {
        return prev.filter((p) => p.id !== player.id);
      }
      return [...prev, player];
    });
  };

  const getSelectionOrder = (playerId) => {
    const idx = selectedPlayers.findIndex((p) => p.id === playerId);
    return idx === -1 ? null : idx + 1;
  };

  const handleSelectorSubmit = async (e) => {
    e.preventDefault();
    if (selectedPlayers.length === 0 || accountContactMissing) return;

    setIsSubmittingSelector(true);
    const messages = [];

    try {
      const eventRef = doc(database, "events", id);
      const eventSnap = await getDoc(eventRef);

      if (!eventSnap.exists()) {
        setPopUpMessage("Eventet finnes ikke.");
        setShowPopUpMessage(true);
        return;
      }

      const eventDataFromDB = eventSnap.data().eventData;
      const maxPlayers = Number(eventDataFromDB.maxPlayerCount);

      for (const player of selectedPlayers) {
        const result = await registerSinglePlayer(
          eventRef,
          { ...player, ...accountContact },
          maxPlayers,
        );
        messages.push(result.message);
      }

      setPopUpMessage(messages.join("\n"));
      setShowPopUpMessage(true);
      setSelectedPlayers([]);
    } catch (error) {
      console.error("Error joining event:", error);
      setFeedbackMessage("Noe gikk galt, prøv igjen.");
    } finally {
      setIsSubmittingSelector(false);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  const renderFieldError = (field) => (
    <p className={styles.errorMessage}>
      {validationErrors[field] && (
        <>
          <FontAwesomeIcon icon={faExclamationCircle} className={styles.errorIcon} />{" "}
          {validationErrors[field]}
        </>
      )}
    </p>
  );

  // Email + mobile, shared by the guest form and "Legg til andre"
  const renderContactFields = () => (
    <>
      <div className={styles.groupContainer}>
        <label htmlFor="email" className={styles.label}>
          E-post *
        </label>
        <input
          type="email"
          name="email"
          id="email"
          autoComplete="email"
          className={styles.input}
          placeholder="navn@eksempel.no"
          maxLength={100}
          value={formData.email}
          onChange={handleChange}
        />
        {renderFieldError("email")}
      </div>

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
          Brukes kun av Kanoncon-professorene, f.eks. ved venteliste. Vises ikke
          offentlig.
        </p>
      </div>
    </>
  );

  // Logged-in player: show selector UI
  if (isLoggedIn) {
    return (
      <div className={styles.createEventWrapper}>
        <div className={styles.formContainer}>
          {/* ── Card selector ── */}
          <form
            className={styles.form}
            noValidate
            onSubmit={handleSelectorSubmit}
          >
            <fieldset className={styles.fieldset}>
              <legend className={styles.selectorLegend}>
                Velg hvem som skal melde seg på
              </legend>
              <p className={styles.selectorHint}>
                Trykk på et kort for å velge. Nummeret viser
                påmeldingsrekkefølgen.
              </p>

              {loadingPlayers ? (
                <div className={styles.playerCardGrid}>
                  {[1].map((i) => (
                    <div key={i} className={styles.skeletonPlayerCard}>
                      <div className={styles.skeletonBadge} />
                      <div className={styles.skeletonCardInfo}>
                        <div
                          className={`${styles.skeletonLine} ${styles.skeletonName}`}
                        />
                        <div
                          className={`${styles.skeletonLine} ${styles.skeletonMeta}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className={`${styles.playerCardGrid} ${styles.fadeIn}`}>
                  {accountPlayers.map((player) => {
                    const order = getSelectionOrder(player.id);
                    const isSelected = order !== null;
                    return (
                      <div
                        key={player.id}
                        className={`${styles.playerCard} ${isSelected ? styles.playerCardSelected : ""}`}
                        onClick={() => togglePlayerSelection(player)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ")
                            togglePlayerSelection(player);
                        }}
                      >
                        <div className={styles.playerCardBadge}>
                          {isSelected ? order : ""}
                        </div>
                        <div className={styles.playerCardInfo}>
                          <p className={styles.playerCardName}>
                            {player.firstName} {player.lastName}
                          </p>
                          <div className={styles.playerCardMeta}>
                            <span>ID: {player.playerId || "Ikke satt"}</span>
                            <span className={styles.playerCardMetaDash}>·</span>
                            <span>Født: {player.birthYear}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {accountContactMissing && (
                <div className={styles.contactMissingBanner}>
                  <FontAwesomeIcon icon={faExclamationCircle} />
                  <p>
                    Vi trenger både e-post og mobilnummer for påmelding.{" "}
                    <Link to="/my-profile" className={styles.contactMissingLink}>
                      Oppdater profilen din
                    </Link>{" "}
                    og kom tilbake hit.
                  </p>
                </div>
              )}

              {feedbackMessage && (
                <div className={styles.feedbackContainer}>
                  <h2 className={styles.feedbackMessage}>{feedbackMessage}</h2>
                </div>
              )}

              <div className={styles.groupContainer}>
                <Button
                  className={styles.submitButton}
                  type="submit"
                  disabled={
                    selectedPlayers.length === 0 ||
                    isSubmittingSelector ||
                    accountContactMissing
                  }
                >
                  {isSubmittingSelector
                    ? "Melder på..."
                    : `Meld på (${selectedPlayers.length} valgt)`}
                </Button>
              </div>
            </fieldset>
          </form>

          {/* ── Legg til andre ── */}
          <div className={styles.addOtherSection}>
            <button
              type="button"
              className={styles.addOtherButton}
              onClick={() => setShowManualForm((prev) => !prev)}
            >
              {showManualForm ? "Lukk" : "+ Legg til andre"}
            </button>
          </div>

          {showManualForm && (
            <form
              className={styles.form}
              noValidate
              onSubmit={handleManualSubmit}
            >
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
                    />
                    <Button
                      className={styles.searchButton}
                      type="button"
                      onClick={handlePlayerSearch}
                    >
                      <FontAwesomeIcon icon={faMagnifyingGlass} />
                    </Button>
                  </div>
                  <p className={styles.errorMessage}>
                    {validationErrors.playerId && (
                      <>
                        <FontAwesomeIcon
                          icon={faExclamationCircle}
                          className={styles.errorIcon}
                        />{" "}
                        {validationErrors.playerId}
                      </>
                    )}
                  </p>
                </div>

                {/* First Name */}
                <div className={styles.groupContainer}>
                  <label htmlFor="firstName" className={styles.label}>
                    Fornavn *
                  </label>
                  <input
                    type="text"
                    name="firstName"
                    id="firstName"
                    className={styles.input}
                    placeholder="John"
                    maxLength={50}
                    value={formData.firstName}
                    onChange={handleChange}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.firstName && (
                      <>
                        <FontAwesomeIcon
                          icon={faExclamationCircle}
                          className={styles.errorIcon}
                        />{" "}
                        {validationErrors.firstName}
                      </>
                    )}
                  </p>
                </div>

                {/* Last Name */}
                <div className={styles.groupContainer}>
                  <label htmlFor="lastName" className={styles.label}>
                    Etternavn *
                  </label>
                  <input
                    type="text"
                    name="lastName"
                    id="lastName"
                    className={styles.input}
                    placeholder="Doe"
                    maxLength={50}
                    value={formData.lastName}
                    onChange={handleChange}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.lastName && (
                      <>
                        <FontAwesomeIcon
                          icon={faExclamationCircle}
                          className={styles.errorIcon}
                        />{" "}
                        {validationErrors.lastName}
                      </>
                    )}
                  </p>
                </div>

                {/* Birth Year */}
                <div className={styles.groupContainer}>
                  <label htmlFor="birthYear" className={styles.label}>
                    Fødselsår *
                  </label>
                  <input
                    type="text"
                    name="birthYear"
                    id="birthYear"
                    className={styles.input}
                    placeholder="YYYY"
                    maxLength={4}
                    value={formData.birthYear}
                    onChange={handleChange}
                  />
                  <p className={styles.errorMessage}>
                    {validationErrors.birthYear && (
                      <>
                        <FontAwesomeIcon
                          icon={faExclamationCircle}
                          className={styles.errorIcon}
                        />{" "}
                        {validationErrors.birthYear}
                      </>
                    )}
                  </p>
                </div>

                {renderContactFields()}

                {/* Submit */}
                <div className={styles.groupContainer}>
                  <Button className={styles.submitButton} type="submit" disabled={isSubmittingManual}>
                    {isSubmittingManual ? "Melder på..." : "Send Inn"}
                  </Button>
                </div>

                {feedbackMessage && (
                  <div className={styles.feedbackContainer}>
                    <h2 className={styles.feedbackMessage}>
                      {feedbackMessage}
                    </h2>
                  </div>
                )}
              </fieldset>
            </form>
          )}
        </div>
      </div>
    );
  }

  // Guest / admin: show manual form
  return (
    <div className={styles.createEventWrapper}>
      <div className={styles.formContainer}>
        <form className={styles.form} noValidate onSubmit={handleManualSubmit}>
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
                />
                <Button
                  className={styles.searchButton}
                  type="button"
                  onClick={handlePlayerSearch}
                >
                  <FontAwesomeIcon icon={faMagnifyingGlass} />
                </Button>
              </div>
              <p className={styles.errorMessage}>
                {validationErrors.playerId && (
                  <>
                    <FontAwesomeIcon
                      icon={faExclamationCircle}
                      className={styles.errorIcon}
                    />{" "}
                    {validationErrors.playerId}
                  </>
                )}
              </p>
            </div>

            {/* First Name */}
            <div className={styles.groupContainer}>
              <label htmlFor="firstName" className={styles.label}>
                Fornavn *
              </label>
              <input
                type="text"
                name="firstName"
                id="firstName"
                className={styles.input}
                placeholder="John"
                maxLength={50}
                value={formData.firstName}
                onChange={handleChange}
              />
              <p className={styles.errorMessage}>
                {validationErrors.firstName && (
                  <>
                    <FontAwesomeIcon
                      icon={faExclamationCircle}
                      className={styles.errorIcon}
                    />{" "}
                    {validationErrors.firstName}
                  </>
                )}
              </p>
            </div>

            {/* Last Name */}
            <div className={styles.groupContainer}>
              <label htmlFor="lastName" className={styles.label}>
                Etternavn *
              </label>
              <input
                type="text"
                name="lastName"
                id="lastName"
                className={styles.input}
                placeholder="Doe"
                maxLength={50}
                value={formData.lastName}
                onChange={handleChange}
              />
              <p className={styles.errorMessage}>
                {validationErrors.lastName && (
                  <>
                    <FontAwesomeIcon
                      icon={faExclamationCircle}
                      className={styles.errorIcon}
                    />{" "}
                    {validationErrors.lastName}
                  </>
                )}
              </p>
            </div>

            {/* Birth Year */}
            <div className={styles.groupContainer}>
              <label htmlFor="birthYear" className={styles.label}>
                Fødselsår *
              </label>
              <input
                type="text"
                name="birthYear"
                id="birthYear"
                className={styles.input}
                placeholder="YYYY"
                maxLength={4}
                value={formData.birthYear}
                onChange={handleChange}
              />
              <p className={styles.errorMessage}>
                {validationErrors.birthYear && (
                  <>
                    <FontAwesomeIcon
                      icon={faExclamationCircle}
                      className={styles.errorIcon}
                    />{" "}
                    {validationErrors.birthYear}
                  </>
                )}
              </p>
            </div>

            {renderContactFields()}

            {/* Submit */}
            <div className={styles.groupContainer}>
              <Button className={styles.submitButton} type="submit" disabled={isSubmittingManual}>
                {isSubmittingManual ? "Melder på..." : "Send Inn"}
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
      </div>
      {deckListLink && (
        <div className={styles.deckListLinkBanner}>
          <p className={styles.deckListLinkText}>
            Dette eventet krever decsliste. Lever din her:
          </p>
          <a href={deckListLink} className={styles.deckListLinkBtn}>
            Lever deckliste
          </a>
        </div>
      )}
    </div>
  );
};

export default JoinEventForm;
