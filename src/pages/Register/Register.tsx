import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { getErrorCode } from "../../utils/errors";
import styles from "./Register.module.css";
import Button from "../../components/Button/Button";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleCheck,
  faCircleXmark,
} from "@fortawesome/free-solid-svg-icons";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth } from "../../firestoreConfig";
import { isPlayerIdTaken } from "../../services/players";
import { setUpAccount, signInWithGoogle } from "../../services/accounts";
import { useLocation, useNavigate } from "react-router-dom";
import { getReturnPath } from "../../utils/returnPath";
import PasswordInput from "../../components/PasswordInput/PasswordInput";
import { useRegisterValidation } from "../../hooks/useRegisterValidation";
import { useAuthContext } from "../../context/authContext";
import GoogleSignInButton, {
  OrDivider,
} from "../../components/GoogleSignInButton/GoogleSignInButton";

const Register = () => {
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    playerId: "",
    birthYear: "",
    email: "",
    phoneNumber: "",
    password: "",
    confirmPassword: "",
  });
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const { validationErrors, setValidationErrors, validate } =
    useRegisterValidation();
  const { refreshProfile } = useAuthContext();
  const navigate = useNavigate();
  // Where the player was before (e.g. the deck builder), passed on by the link
  const { state: routeState } = useLocation();

  const handleGoogle = async () => {
    setIsGoogleLoading(true);
    setFeedbackMessage("");
    const result = await signInWithGoogle();
    setIsGoogleLoading(false);

    if (result.status === "signed-in") {
      // New accounts are sent on to the profile form by ProfileGate once the
      // auth context has caught up; existing accounts simply stay signed in
      navigate(getReturnPath(routeState), { replace: true });
    } else if (result.status === "needs-link") {
      setFeedbackMessage(
        "Du har allerede en konto med denne e-posten. Logg inn med passordet ditt for å koble til Google.",
      );
    } else if (result.status === "error") {
      setFeedbackMessage(result.message);
    }
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const errors = validate(formData);
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    setFeedbackMessage("");

    try {
      // 1. Check if player ID is already claimed
      if (await isPlayerIdTaken(formData.playerId.trim())) {
        setValidationErrors((prev) => ({
          ...prev,
          playerId: "Denne Player ID-en er allerede tatt",
        }));
        setIsSubmitting(false);
        return;
      }

      // 2. Create Firebase Auth account
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        formData.email.trim(),
        formData.password,
      );
      // 3. User document, Player ID claim and private contact info
      await setUpAccount(userCredential.user.uid, formData);

      // 4. Let the app know the profile exists before opening it
      await refreshProfile();
      navigate(getReturnPath(routeState, "/my-profile"), { replace: true });
    } catch (error) {
      const code = getErrorCode(error);
      if (code === "auth/email-already-in-use") {
        setFeedbackMessage("E-postadressen er allerede i bruk.");
      } else if (code === "auth/weak-password") {
        setFeedbackMessage("Passordet er for svakt.");
      } else {
        setFeedbackMessage("Noe gikk galt. Prøv igjen.");
        console.error(error);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.registerWrapper}>
      <form className={styles.registerForm} noValidate onSubmit={handleSubmit}>
        <h1 className={styles.formHeader}>Opprett Konto</h1>

        <div className={styles.groupContainer}>
          <GoogleSignInButton
            onClick={handleGoogle}
            disabled={isGoogleLoading || isSubmitting}
            label={isGoogleLoading ? "Venter på Google..." : "Registrer deg med Google"}
          />
        </div>
        <OrDivider />

        {/* First Name */}
        <div className={styles.groupContainer}>
          <label htmlFor="firstName" className={styles.formLabel}>
            Fornavn *
          </label>
          <input
            type="text"
            name="firstName"
            id="firstName"
            autoComplete="given-name"
            className={styles.formInput}
            placeholder="Skriv inn fornavnet ditt"
            maxLength={50}
            value={formData.firstName}
            onChange={handleChange}
          />
          {validationErrors.firstName && (
            <p className={styles.errorMessage}>{validationErrors.firstName}</p>
          )}
        </div>

        {/* Last Name */}
        <div className={styles.groupContainer}>
          <label htmlFor="lastName" className={styles.formLabel}>
            Etternavn *
          </label>
          <input
            type="text"
            name="lastName"
            id="lastName"
            autoComplete="family-name"
            className={styles.formInput}
            placeholder="Skriv inn etternavnet ditt"
            maxLength={50}
            value={formData.lastName}
            onChange={handleChange}
          />
          {validationErrors.lastName && (
            <p className={styles.errorMessage}>{validationErrors.lastName}</p>
          )}
        </div>

        {/* Player ID */}
        <div className={styles.groupContainer}>
          <label
            htmlFor="playerId"
            className={styles.formLabel}
            title="Player ID er tildelt via Pokèmon Play!"
          >
            Player ID *
          </label>
          <input
            type="text"
            name="playerId"
            id="playerId"
            inputMode="numeric"
            autoComplete="off"
            className={styles.formInput}
            placeholder="Kun tall — tildelt via Pokémon Play"
            maxLength={20}
            value={formData.playerId}
            onChange={handleChange}
          />
          {validationErrors.playerId && (
            <p className={styles.errorMessage}>{validationErrors.playerId}</p>
          )}
        </div>

        {/* Birth Year */}
        <div className={styles.groupContainer}>
          <label htmlFor="birthYear" className={styles.formLabel}>
            Fødselsår *
          </label>
          <input
            type="text"
            name="birthYear"
            id="birthYear"
            inputMode="numeric"
            autoComplete="bday-year"
            className={styles.formInput}
            placeholder="f.eks. 1995"
            maxLength={4}
            value={formData.birthYear}
            onChange={handleChange}
          />
          {validationErrors.birthYear && (
            <p className={styles.errorMessage}>{validationErrors.birthYear}</p>
          )}
        </div>

        {/* Email */}
        <div className={styles.groupContainer}>
          <label htmlFor="email" className={styles.formLabel}>
            E-post *
          </label>
          <input
            type="email"
            name="email"
            id="email"
            autoComplete="email"
            className={styles.formInput}
            placeholder="Skriv inn e-posten din"
            maxLength={100}
            value={formData.email}
            onChange={handleChange}
          />
          {validationErrors.email && (
            <p className={styles.errorMessage}>{validationErrors.email}</p>
          )}
        </div>

        {/* Phone Number */}
        <div className={styles.groupContainer}>
          <label htmlFor="phoneNumber" className={styles.formLabel}>
            Mobilnummer *
          </label>
          <input
            type="tel"
            name="phoneNumber"
            id="phoneNumber"
            autoComplete="tel"
            className={styles.formInput}
            placeholder="Skriv inn telefonnummeret ditt"
            maxLength={20}
            value={formData.phoneNumber}
            onChange={handleChange}
          />
          {validationErrors.phoneNumber && (
            <p className={styles.errorMessage}>
              {validationErrors.phoneNumber}
            </p>
          )}
        </div>

        {/* Password */}
        <div className={styles.groupContainer}>
          <label htmlFor="password" className={styles.formLabel}>
            Passord *
          </label>
          <PasswordInput
            name="password"
            id="password"
            autoComplete="new-password"
            className={`${styles.formInput} ${
              formData.password.length === 0
                ? ""
                : formData.password.length >= 6 &&
                    /[A-Z]/.test(formData.password) &&
                    /[a-z]/.test(formData.password) &&
                    /[^A-Za-z0-9]/.test(formData.password)
                  ? styles.inputValid
                  : styles.inputInvalid
            }`}
            placeholder="Minst 6 tegn"
            value={formData.password}
            onChange={handleChange}
          />
          {formData.password.length > 0 && (
            <ul className={styles.passwordRequirements}>
              {[
                { label: "Minst 6 tegn", met: formData.password.length >= 6 },
                {
                  label: "Minst én stor bokstav",
                  met: /[A-Z]/.test(formData.password),
                },
                {
                  label: "Minst én liten bokstav",
                  met: /[a-z]/.test(formData.password),
                },
                {
                  label: "Minst ett spesialtegn",
                  met: /[^A-Za-z0-9]/.test(formData.password),
                },
              ].map(({ label, met }) => (
                <li
                  key={label}
                  className={
                    met ? styles.requirementMet : styles.requirementUnmet
                  }
                >
                  <FontAwesomeIcon
                    icon={met ? faCircleCheck : faCircleXmark}
                    className={styles.requirementIcon}
                  />
                  {label}
                </li>
              ))}
            </ul>
          )}
          {validationErrors.password && (
            <p className={styles.errorMessage}>{validationErrors.password}</p>
          )}
        </div>

        {/* Confirm Password */}
        <div className={styles.groupContainer}>
          <label htmlFor="confirmPassword" className={styles.formLabel}>
            Bekreft Passord *
          </label>
          <PasswordInput
            name="confirmPassword"
            id="confirmPassword"
            autoComplete="new-password"
            className={`${styles.formInput} ${
              formData.confirmPassword.length === 0
                ? ""
                : formData.confirmPassword === formData.password
                  ? styles.inputValid
                  : styles.inputInvalid
            }`}
            placeholder="Skriv inn passordet på nytt"
            value={formData.confirmPassword}
            onChange={handleChange}
          />
          {validationErrors.confirmPassword && (
            <p className={styles.errorMessage}>
              {validationErrors.confirmPassword}
            </p>
          )}
        </div>

        {feedbackMessage && (
          <div className={styles.groupContainer}>
            <p className={styles.errorMessage}>{feedbackMessage}</p>
          </div>
        )}

        <div className={styles.groupContainer}>
          <Button
            className={styles.submitButton}
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Oppretter konto..." : "Opprett Konto"}
          </Button>
        </div>

        <div className={styles.groupContainer}>
          <p className={styles.loginLink}>
            Har du allerede en konto?{" "}
            <button
              type="button"
              className={styles.loginLinkButton}
              onClick={() => navigate("/login", { state: routeState })}
            >
              Logg inn her
            </button>
          </p>
        </div>
      </form>
    </div>
  );
};

export default Register;
