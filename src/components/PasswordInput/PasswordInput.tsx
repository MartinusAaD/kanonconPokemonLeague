import { useState } from "react";
import type { InputHTMLAttributes } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faEye, faEyeSlash } from "@fortawesome/free-solid-svg-icons";
import styles from "./PasswordInput.module.css";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

/**
 * A password field with an eye button to show what was typed. Takes every
 * normal input prop; `className` styles the input itself, as before.
 */
const PasswordInput = ({ className, ...inputProps }: PasswordInputProps) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className={styles.wrapper}>
      <input
        {...inputProps}
        type={visible ? "text" : "password"}
        className={`${className ?? ""} ${styles.input}`}
      />
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Skjul passord" : "Vis passord"}
        aria-pressed={visible}
        title={visible ? "Skjul passord" : "Vis passord"}
      >
        <FontAwesomeIcon icon={visible ? faEyeSlash : faEye} />
      </button>
    </div>
  );
};

export default PasswordInput;
