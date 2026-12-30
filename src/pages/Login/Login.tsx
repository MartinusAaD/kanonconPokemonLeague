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

const Login = () => {
  const [userData, setUserData] = useState({ email: "", password: "" });
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  // Set when Google sign-in hit an existing password account: linked after the password login
  const [pendingGoogle, setPendingGoogle] = useState<AuthCredential | null>(null);
  const navigate = useNavigate();
  const location = useLocation().pathname;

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

    try {
      const credential = await signInWithEmailAndPassword(
        auth,
        userData.email,
        userData.password,
      );
      if (pendingGoogle) {
        // From now on this account can also be opened with "Fortsett med Google"
        await linkGoogle(credential.user, pendingGoogle);
        setPendingGoogle(null);
      }
      navigate("/");
    } catch {
      setFeedbackMessage("Fant ikke brukeren, prøv igjen!");
    }
  };

  const handleGoogle = async () => {
    setIsGoogleLoading(true);
    setFeedbackMessage("");
    const result = await signInWithGoogle();
    setIsGoogleLoading(false);

    if (result.status === "signed-in") {
      // First-time Google users are sent on to the profile form by ProfileGate
      navigate("/");
    } else if (result.status === "needs-link") {
      setPendingGoogle(result.credential);
      setUserData((prev) => ({ ...prev, email: result.email, password: "" }));
      setFeedbackMessage(
        "Du har allerede en konto med denne e-posten. Logg inn med passordet ditt én gang, så kobles Google til kontoen.",
      );
    } else if (result.status === "error") {
      setFeedbackMessage(result.message);
    }
  };

  const toggleResetPassword = () => {
    setShowPasswordModal(true);
    navigate("/reset-password");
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
              Email
            </label>
            <input
              type="email"
              name="email"
              id="email"
              className={styles.formInput}
              placeholder="Skriv inn eposten din"
              onChange={handleChange}
              value={userData.email}
            />
          </div>
          <div className={styles.groupContainer}>
            <label htmlFor="password" className={styles.formLabel}>
              Passord
            </label>
            <input
              type="password"
              name="password"
              id="password"
              className={styles.formInput}
              placeholder="Skriv inn passordet ditt"
              onChange={handleChange}
              value={userData.password}
            />
          </div>
          {feedbackMessage && (
            <div className={styles.groupContainer}>
              <p className={pendingGoogle ? styles.infoMessage : styles.errorMessage}>
                {feedbackMessage}
              </p>
            </div>
          )}

          <div className={styles.groupContainer}>
            <Button className={styles.submitButton} type={"submit"}>
              Logg Inn
            </Button>
          </div>
          <div className={styles.groupContainer}>
            <p className={styles.registerLink}>
              Har du ikke konto?{" "}
              <button
                type="button"
                className={styles.passwordResetButton}
                onClick={() => navigate("/register")}
              >
                Registrer deg her!
              </button>
            </p>
          </div>
          <div className={styles.groupContainer}>
            <p>
              Glømt passord? Nullstill{" "}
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
