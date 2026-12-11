import { useState } from "react";
import { useNavigate } from "react-router-dom";
import styles from "../EventSpecific.module.css";
import Button from "../../../components/Button/Button";
import { createShortLink } from "../../../services/events";

interface ProfessorBarProps {
  eventId: string;
  /** Short link already stored on the event, if any */
  savedShortUrl?: string;
}

/** Professor tools on the event page: short link and attendance */
const ProfessorBar = ({ eventId, savedShortUrl }: ProfessorBarProps) => {
  const navigate = useNavigate();
  const [createdShortUrl, setCreatedShortUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [linkNotification, setLinkNotification] = useState<string | null>(null);
  const shortUrl = createdShortUrl ?? savedShortUrl ?? null;

  const notify = (message: string, ms: number) => {
    setLinkNotification(message);
    setTimeout(() => setLinkNotification(null), ms);
  };

  const handleShortUrl = async () => {
    if (shortUrl) {
      await navigator.clipboard.writeText(shortUrl);
      notify("Lenke kopiert!", 2000);
      return;
    }

    setIsGenerating(true);
    try {
      const url = await createShortLink(eventId);
      setCreatedShortUrl(url);
      await navigator.clipboard.writeText(url);
      notify("Kort lenke opprettet og kopiert!", 2500);
    } catch (error) {
      console.error("Error creating short link:", error);
      notify("Noe gikk galt", 2500);
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <section className={`${styles.professorBar} ${styles.fadeInDelay1}`}>
      <span className={styles.professorBarLabel}>Professor</span>
      <div className={styles.professorBarActions}>
        <div className={styles.linkButtonWrapper}>
          {shortUrl ? (
            <div
              className={styles.shortUrlDisplay}
              onClick={handleShortUrl}
              title="Klikk for å kopiere"
            >
              {shortUrl}
            </div>
          ) : (
            <Button
              className={styles.shortenLinkButton}
              onClick={handleShortUrl}
              disabled={isGenerating}
            >
              {isGenerating ? "Lager kort lenke..." : "Lag kort lenke"}
            </Button>
          )}
          {linkNotification && (
            <div className={styles.linkNotificationBubble}>
              {linkNotification}
            </div>
          )}
        </div>
        <Button
          className={styles.attendanceButton}
          onClick={() => navigate(`/event/${eventId}/attendance`)}
        >
          Oppmøteregistrering
        </Button>
      </div>
    </section>
  );
};

export default ProfessorBar;
