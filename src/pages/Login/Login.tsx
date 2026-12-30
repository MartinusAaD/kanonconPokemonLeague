import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import styles from "./Login.module.css";
import Button from "../../components/Button/Button";
import { signInWithEmailAndPassword } from "firebase/auth";
import type { AuthCredential } from "firebase/auth";
import { useLocation, useNavigate } from "react-router-dom";
import { auth } from "../../firestoreConfig";
import ResetPassword from "../../components/ResetPassword/ResetPassword";
import GoogleSignInButton, {
  OrDivider,
} from "../../components/GoogleSignInButton/GoogleSignInButton";
import { linkGoogle, signInWithGoogle } from "../../services/accounts";
import { getErrorCode } from "../../utils/errors";
import { getReturnPath } from "../../utils/returnPath";
import PasswordInput from "../../components/PasswordInput/PasswordInput";

/**
 * What went wrong, in words the player can act on. Firebase reports a wrong
 * email and a wrong password the same way (so nobody can probe which emails
 * have accounts), so those share one message.
 */
const loginErrorMessage = (code: string | undefined) => {
  switch (code) {
    case "auth/invalid-email":
      return "E-postadressen ser ikke riktig ut.";
    case "auth/missing-password":
      return "Skriv inn passordet ditt.";
    case "auth/too-many-requests":
      return "For mange forsøk. Vent litt, eller nullstill passordet ditt.";
    case "auth/network-request-failed":
      return "Ingen kontakt med serveren. Sjekk internettforbindelsen og prøv igjen.";
    case "auth/user-disabled":
      return "Denne kontoen er deaktivert. Ta kontakt med oss.";
    default:
      return "Feil e-post eller passord. Prøv igjen.";
  }
};

// Guidance, not an error: shown in the neutral style
const LINK_GOOGLE_MESSAGE =
  "Du har allerede en konto med denne e-posten. Logg inn med passordet ditt én gang, så kobles Google til kontoen.";

const Login = () => {
  const [userData, setUserData] = useState({ email: "", password: "" });
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  // Set when Google sign-in hit an existing password account: linked after the password login
  const [pendingGoogle, setPendingGoogle] = useState<AuthCredential | null>(null);
  const navigate = useNavigate();
  const { pathname: location, state: routeState } = useLocation();
  // Where the player was before opening the login page
  const returnTo = getReturnPath(routeState);

  useEffect(() => {
    // Allows for previous/next page shortcut to default to the correct modal
    if (location === "/login") {
      setShowPasswordModal(false);
    } else {
      setShowPasswordModal(true);
    }
  }, [location]);

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setUserData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!userData.email.trim()) {
      setFeedbackMessage("Skriv inn e-posten din.");
      return;
    }

    setIsSubmitting(true);
    setFeedbackMessage("");

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        userData.email.trim(),
        userData.password,
      );
      if (pendingGoogle) {
        // From now on this account can also be opened with "Fortsett med Google"
        await linkGoogle(credential.user, pendingGoogle);
        setPendingGoogle(null);
      }
      navigate(returnTo, { replace: true });
    } catch (error) {
      setFeedbackMessage(loginErrorMessage(getErrorCode(error)));
      setIsSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setIsGoogleLoading(true);
    setFeedbackMessage("");
    const result = await signInWithGoogle();
    setIsGoogleLoading(false);

    if (result.status === "signed-in") {
      // First-time Google users are sent on to the profile form by ProfileGate
      navigate(returnTo, { replace: true });
    } else if (result.status === "needs-link") {
      setPendingGoogle(result.credential);
      setUserData((prev) => ({ ...prev, email: result.email, password: "" }));
      setFeedbackMessage(LINK_GOOGLE_MESSAGE);
    } else if (result.status === "error") {
      setFeedbackMessage(result.message);
    }
  };

  const toggleResetPassword = () => {
    setShowPasswordModal(true);
    navigate("/reset-password", { state: routeState });
  };

  return (
    <div className={styles.loginWrapper}>
      {!showPasswordModal && (
        <form className={styles.loginForm} noValidate onSubmit={handleSubmit}>
          <h1 className={styles.formHeader}>Logg Inn</h1>
          {!pendingGoogle && (
            <>
              <div className={styles.groupContainer}>
                <GoogleSignInButton
                  onClick={handleGoogle}
                  disabled={isGoogleLoading}
                  label={isGoogleLoading ? "Venter på Google..." : "Fortsett med Google"}
                />
              </div>
              <OrDivider />
            </>
          )}
          <div className={styles.groupContainer}>
            <label htmlFor="email" className={styles.formLabel}>
              E-post
            </label>
            <input
              type="email"
              name="email"
              id="email"
              autoComplete="email"
              className={styles.formInput}
              placeholder="Skriv inn e-posten din"
              onChange={handleChange}
              value={userData.email}
            />
          </div>
          <div className={styles.groupContainer}>
            <label htmlFor="password" className={styles.formLabel}>
              Passord
            </label>
            <PasswordInput
              name="password"
              id="password"
              autoComplete="current-password"
              className={styles.formInput}
              placeholder="Skriv inn passordet ditt"
              onChange={handleChange}
              value={userData.password}
            />
          </div>
          {feedbackMessage && (
            <div className={styles.groupContainer}>
              <p
                className={
                  feedbackMessage === LINK_GOOGLE_MESSAGE ? styles.infoMessage : styles.errorMessage
                }
                role={feedbackMessage === LINK_GOOGLE_MESSAGE ? "status" : "alert"}
              >
                {feedbackMessage}
              </p>
            </div>
          )}

          <div className={styles.groupContainer}>
            <Button
              className={styles.submitButton}
              type={"submit"}
              disabled={isSubmitting || isGoogleLoading}
            >
              {isSubmitting ? "Logger inn..." : "Logg Inn"}
            </Button>
          </div>
          <div className={styles.groupContainer}>
            <p className={styles.registerLink}>
              Har du ikke konto?{" "}
              <button
                type="button"
                className={styles.passwordResetButton}
                onClick={() => navigate("/register", { state: routeState })}
              >
                Registrer deg her!
              </button>
            </p>
          </div>
          <div className={styles.groupContainer}>
            <p>
              Glemt passord? Nullstill{" "}
              <Button
                className={styles.passwordResetButton}
                type={"button"}
                onClick={toggleResetPassword}
              >
                her!
              </Button>
            </p>
          </div>
        </form>
      )}

      {showPasswordModal && (
        <>
          <ResetPassword
            setShowPasswordModal={setShowPasswordModal}
            setFeedbackMessage={setFeedbackMessage}
          />
        </>
      )}
    </div>
  );
};

export default Login;
