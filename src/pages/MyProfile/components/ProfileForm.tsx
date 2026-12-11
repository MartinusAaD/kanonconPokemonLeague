import styles from "../MyProfile.module.css";
import Button from "../../../components/Button/Button";
import type { ChangeEvent, FormEvent, InputHTMLAttributes } from "react";
import type { ProfileFields } from "../../../services/profile";
import type { FieldErrors } from "../../../types";

interface FieldConfig {
  name: keyof ProfileFields;
  label: string;
  placeholder: string;
  maxLength: number;
  inputProps?: InputHTMLAttributes<HTMLInputElement>;
}

const FIELDS: FieldConfig[] = [
  { name: "firstName", label: "Fornavn *", placeholder: "Skriv inn fornavnet ditt", maxLength: 50 },
  { name: "lastName", label: "Etternavn *", placeholder: "Skriv inn etternavnet ditt", maxLength: 50 },
  { name: "playerId", label: "Player ID", placeholder: "Skriv inn Player ID", maxLength: 20 },
  {
    name: "email",
    label: "E-post *",
    placeholder: "Skriv inn e-post",
    maxLength: 100,
    inputProps: { type: "email", autoComplete: "email" },
  },
  {
    name: "phoneNumber",
    label: "Mobilnummer *",
    placeholder: "Skriv inn mobilnummer",
    maxLength: 20,
    inputProps: { type: "tel", autoComplete: "tel", inputMode: "tel" },
  },
  { name: "birthYear", label: "Fødselsår", placeholder: "Skriv inn fødselsår", maxLength: 4 },
];

interface ProfileFormProps {
  values: ProfileFields;
  errors: FieldErrors<keyof ProfileFields>;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  /** Ask the user to fill in the e-mail / mobile that is now required */
  contactMissing: boolean;
  feedback: { message: string; type: "success" | "error" };
}

/** Edit form on the "Min Profil" tab */
const ProfileForm = ({
  values,
  errors,
  onChange,
  onSubmit,
  onCancel,
  contactMissing,
  feedback,
}: ProfileFormProps) => {
  const isError = feedback.type === "error";
  return (
    <div className={styles.tabContent}>
      <form className={styles.editForm} noValidate onSubmit={onSubmit}>
        <h2 className={styles.formHeader}>Rediger Profil</h2>

        {contactMissing && (
          <p className={styles.contactNotice}>
            Vi trenger nå både e-post og mobilnummer. Fyll inn det som
            mangler og trykk Lagre for å kunne melde deg på eventer.
          </p>
        )}

        {FIELDS.map(({ name, label, placeholder, maxLength, inputProps }) => (
          <div key={name} className={styles.formGroup}>
            <label htmlFor={name} className={styles.label}>
              {label}
            </label>
            <input
              type="text"
              {...inputProps}
              name={name}
              id={name}
              className={styles.input}
              placeholder={placeholder}
              maxLength={maxLength}
              value={values[name]}
              onChange={onChange}
            />
            {errors[name] && <p className={styles.errorMessage}>{errors[name]}</p>}
          </div>
        ))}

        {feedback.message && (
          <div className={`${styles.feedbackContainer} ${isError ? styles.feedbackContainerError : ""}`}>
            <p className={`${styles.feedbackMessage} ${isError ? styles.feedbackMessageError : ""}`}>
              {feedback.message}
            </p>
          </div>
        )}

        <div className={styles.formButtonGroup}>
          <Button className={styles.submitButton} type="submit">
            Lagre
          </Button>
          <Button className={styles.cancelButton} type="button" onClick={onCancel}>
            Avbryt
          </Button>
        </div>
      </form>
    </div>
  );
};

export default ProfileForm;
