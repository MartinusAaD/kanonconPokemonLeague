import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft } from "@fortawesome/free-solid-svg-icons";
import styles from "./BackButton.module.css";

// Picks a label that matches where the button leads
const labelFor = (path) => {
  if (path.startsWith("/event/")) return "Tilbake til event";
  if (path.startsWith("/events")) return "Tilbake til eventer";
  if (path.startsWith("/player-list")) return "Tilbake til spillerliste";
  return "Tilbake";
};

/**
 * Back link for form pages. Goes to the page the user came from when it was
 * passed in router state ({ from }), otherwise to `fallback`.
 */
const BackButton = ({ fallback = "/", label }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const target = location.state?.from ?? fallback;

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
