
import { useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import styles from "./BackButton.module.css";

// Picks a label that matches where the button leads
const labelFor = (path: string) => {
  if (path.startsWith("/event/")) return "Tilbake til event";
  if (path.startsWith("/events")) return "Tilbake til eventer";
  if (path.startsWith("/player-list")) return "Tilbake til spillerliste";
  return "Tilbake";
};

/**
 * Back link for form pages. Goes to the page the user came from when it was
 * passed in router state ({ from }), otherwise to `fallback`.
 */
interface BackButtonProps {
  fallback?: string;
  label?: string;
}

const BackButton = ({ fallback = "/", label }: BackButtonProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const target: string = (location.state as { from?: string } | null)?.from ?? fallback;

  return (
    <button
      type="button"
      className={styles.backButton}
      onClick={() => navigate(target)}
    >
      <FontAwesomeIcon icon={faArrowLeft} /> {label ?? labelFor(target)}
    </button>
  );
};

export default BackButton;
