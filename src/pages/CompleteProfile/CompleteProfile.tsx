import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { signOut } from "firebase/auth";
import { useNavigate } from "react-router-dom";
import styles from "../Register/Register.module.css";
import Button from "../../components/Button/Button";
import { auth } from "../../firestoreConfig";
import { useAuthContext } from "../../context/authContext";
import { useRegisterValidation } from "../../hooks/useRegisterValidation";
import { isPlayerIdTaken } from "../../services/players";
import { setUpAccount } from "../../services/accounts";

/** "Ola Nordmann Hansen" → ["Ola", "Nordmann Hansen"] */
const splitName = (displayName: string | null) => {
  const parts = (displayName ?? "").trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? "", parts.slice(1).join(" ")];
};

type FieldName = "firstName" | "lastName" | "playerId" | "birthYear" | "email" | "phoneNumber";

type FieldSpec = {
  name: FieldName;
  label: string;
  placeholder: string;
  maxLength: number;
  type?: string;
  /** Lets browsers and password managers fill the field in */
  autoComplete: string;
  /** "numeric" opens the number keypad on phones */
  inputMode?: "numeric";
};

const FIELDS: FieldSpec[] = [
  { name: "firstName", label: "Fornavn *", placeholder: "Skriv inn fornavnet ditt", maxLength: 50, autoComplete: "given-name" },
  { name: "lastName", label: "Etternavn *", placeholder: "Skriv inn etternavnet ditt", maxLength: 50, autoComplete: "family-name" },
  { name: "playerId", label: "Player ID *", placeholder: "Kun tall — tildelt via Pokémon Play", maxLength: 20, autoComplete: "off", inputMode: "numeric" },
  { name: "birthYear", label: "Fødselsår *", placeholder: "f.eks. 1995", maxLength: 4, autoComplete: "bday-year", inputMode: "numeric" },
  { name: "email", label: "E-post *", placeholder: "Skriv inn e-posten din", maxLength: 100, type: "email", autoComplete: "email" },
  { name: "phoneNumber", label: "Mobilnummer *", placeholder: "Skriv inn telefonnummeret ditt", maxLength: 20, type: "tel", autoComplete: "tel" },
];

/**
 * The second half of signing up with Google: Google gives us a name and an
 * email, but a Kanoncon account also needs a Player ID, birth year and phone.
 */
const CompleteProfile = () => {
  const { user, refreshProfile } = useAuthContext();
  const navigate = useNavigate();
  const [firstName, lastName] = splitName(user?.displayName ?? null);
  const [formData, setFormData] = useState({
    firstName,
    lastName,
    playerId: "",
    birthYear: "",
    email: user?.email ?? "",
    phoneNumber: "",
    password: "",
    confirmPassword: "",
  });
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { validationErrors, setValidationErrors, validate } = useRegisterValidation();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setValidationErrors((prev) => ({ ...prev, [name]: "" }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;

    const errors = validate(formData, { requirePassword: false });
    if (Object.keys(errors).length > 0) return;

    setIsSubmitting(true);
    setFeedbackMessage("");

    try {
      if (await isPlayerIdTaken(formData.playerId.trim())) {
        setValidationErrors((prev) => ({
          ...prev,
          playerId: "Denne Player ID-en er allerede tatt",
        }));
        return;
      }

      await setUpAccount(user.uid, formData);
      await refreshProfile();
      navigate("/my-profile");
    } catch (error) {
      console.error(error);
      setFeedbackMessage("Noe gikk galt. Prøv igjen.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancel = async () => {
    await signOut(auth);
    navigate("/");
  };

  return (
    <div className={styles.registerWrapper}>
      <form className={styles.registerForm} noValidate onSubmit={handleSubmit}>
        <h1 className={styles.formHeader}>Fullfør Kontoen</h1>
        <p>
          Du er logget inn med Google. Fyll inn resten av opplysningene for å
          bli med på eventer.
        </p>

        {FIELDS.map(({ name, label, placeholder, maxLength, type = "text", autoComplete, inputMode }) => (
          <div className={styles.groupContainer} key={name}>
            <label htmlFor={name} className={styles.formLabel}>
              {label}
            </label>
            <input
              type={type}
              name={name}
              id={name}
              autoComplete={autoComplete}
              inputMode={inputMode}
              className={styles.formInput}
              placeholder={placeholder}
              maxLength={maxLength}
              value={formData[name]}
              onChange={handleChange}
            />
            {validationErrors[name] && (
              <p className={styles.errorMessage}>{validationErrors[name]}</p>
            )}
          </div>
        ))}

        {feedbackMessage && (
          <div className={styles.groupContainer}>
            <p className={styles.errorMessage}>{feedbackMessage}</p>
          </div>
        )}

        <div className={styles.groupContainer}>
          <Button className={styles.submitButton} type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Lagrer..." : "Fullfør Konto"}
          </Button>
        </div>

        <div className={styles.groupContainer}>
          <p className={styles.loginLink}>
            Vil du ikke fortsette?{" "}
            <button type="button" className={styles.loginLinkButton} onClick={handleCancel}>
              Avbryt og logg ut
            </button>
          </p>
        </div>
      </form>
    </div>
  );
};

export default CompleteProfile;
