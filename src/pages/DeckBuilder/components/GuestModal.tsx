import { Link, useLocation } from "react-router-dom";
import styles from "../DeckBuilder.module.css";

/** Tells visitors without an account what they can do, and that saving needs one */
const GuestModal = ({ onClose }: { onClose: () => void }) => {
  // Come back to the deck builder after signing up
  const { pathname } = useLocation();

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div className={styles.modalDialog} onClick={(e) => e.stopPropagation()}>
        <h2 className={styles.modalTitle}>Bygg ditt deck</h2>
        <p className={styles.modalHint}>
          Du kan bygge, importere, kopiere og printe eit deck uten konto.
          <br /><br />
          For å <strong>lagre</strong> decket til nettsiden trenger du en bruker.
        </p>
        <div className={styles.modalButtons}>
          <button className={styles.modalCancel} onClick={onClose}>
            Fortsett uten konto
          </button>
          <Link to="/register" state={{ from: pathname }} className={styles.modalConfirm}>
            Opprett bruker
          </Link>
        </div>
      </div>
    </div>
  );
};

export default GuestModal;
