import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner } from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckListSubmit.module.css";
import type { FormEvent } from "react";

interface PlayerLookupFormProps {
  title: string;
  /** Look the player up; resolves to an error message, or null when found */
  onLookup: (playerId: string) => Promise<string | null>;
  /** Strip everything but digits while typing */
  digitsOnly?: boolean;
}

/** "Type a Player ID and search" box */
const PlayerLookupForm = ({ title, onLookup, digitsOnly = false }: PlayerLookupFormProps) => {
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const id = input.trim();
    if (!id) return;
    setError(null);
    setLoading(true);
    try {
      setError(await onLookup(id));
    } catch (err) {
      console.error(err);
      setError("Noe gikk galt. Prøv igjen.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.adminSection}>
      <p className={styles.adminSectionTitle}>{title}</p>
      <form className={styles.adminInputRow} onSubmit={handleSubmit}>
        <input
          className={styles.adminInput}
          type="text"
          placeholder="Player ID"
          value={input}
          onChange={(e) => {
            setInput(digitsOnly ? e.target.value.replace(/\D/g, "") : e.target.value);
            setError(null);
          }}
        />
        <button
          type="submit"
          className={styles.adminLookupBtn}
          disabled={loading || !input.trim()}
        >
          {loading ? <FontAwesomeIcon icon={faSpinner} spin /> : "Søk"}
        </button>
      </form>
      {error && <p className={styles.adminLookupError}>{error}</p>}
    </div>
  );
};

export default PlayerLookupForm;
