import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { getErrorMessage } from "../../utils/errors";

interface ResetPasswordProps {
  setShowPasswordModal: (show: boolean) => void;
  setFeedbackMessage: (message: string) => void;
}
import styles from "./ResetPassword.module.css";
import Button from "../Button/Button";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faXmark } from "@fortawesome/free-solid-svg-icons";
import { useLocation, useNavigate } from "react-router-dom";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "../../firestoreConfig";

const ResetPassword = ({ setShowPasswordModal, setFeedbackMessage }: ResetPasswordProps) => {
  const [userData, setUserData] = useState({ email: "" });

  const navigate = useNavigate();
  // Keep "where to go after logging in" when going back to the login form
  const { state: routeState } = useLocation();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setUserData((prev) => ({ ...prev, [name]: value }));
  };

  const handleExit = () => {
    setShowPasswordModal(false);
    navigate("/login", { state: routeState });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    try {
      await sendPasswordResetEmail(auth, userData.email);
      setFeedbackMessage("Epost sendt! Husk å sjekk søppelpost...");
    } catch (error) {
      console.log("Error sending password reset", getErrorMessage(error));
      setFeedbackMessage(`Error: ${getErrorMessage(error)}`);
    }

    navigate("/login", { state: routeState });
  };
  return (
    <div className={styles.outerWrapper}>
      <form className={styles.form} noValidate onSubmit={handleSubmit}>
        <h1 className={styles.header}>Nullstill Passord</h1>
        <div className={styles.groupContainer}>
          <label htmlFor="email" className={styles.label}>
            E-post
          </label>
          <input
            type="email"
            name="email"
            id="email"
            autoComplete="email"
            className={styles.input}
            placeholder="Skriv inn e-posten din"
            onChange={handleChange}
            value={userData.email}
          />
        </div>

        <div className={styles.groupContainer}>
          <p className={styles.paragraph}>
            Om e-posten er gyldig, får du tilsendt en e-post med videre info.
          </p>
        </div>

        <div className={styles.groupContainer}>
          <Button className={styles.submitButton} type={"submit"}>
            Logg Inn
          </Button>
        </div>

        <Button className={styles.exitButton} onClick={handleExit}>
          <FontAwesomeIcon icon={faXmark} />
        </Button>
      </form>
    </div>
  );
};

export default ResetPassword;
