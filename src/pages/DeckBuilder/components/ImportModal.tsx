import { useState } from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faSpinner } from "@fortawesome/free-solid-svg-icons";
import styles from "../DeckBuilder.module.css";
import { importDeckList } from "../deckImport";
import type { TcgSetsState } from "../useTcgSets";
import type { DeckCard } from "../../../types";

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  tcg: TcgSetsState;
  /** Replaces the current deck with the imported cards */
  onImported: (deck: DeckCard[]) => void;
}

/**
 * Paste a deck list to load it. Stays mounted while closed, so the pasted
 * text is still there when the dialog is opened again.
 */
const ImportModal = ({ isOpen, onClose, tcg, onImported }: ImportModalProps) => {
  const [importText, setImportText] = useState("");
  const [importing, setImporting] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);

  if (!isOpen) return null;

  const closeAndReset = () => {
    onClose();
    setImportErrors([]);
    setImportWarnings([]);
  };

  const handleImport = async () => {
    if (!importText.trim()) return;
    setImporting(true);
    setImportErrors([]);

    const result = await importDeckList(importText, tcg);
    setImporting(false);
    if (!result.ok) {
      setImportErrors(result.errors);
      return;
    }

    onImported(result.deck);
    setImportErrors(result.errors);
    setImportWarnings(result.warnings);
    if (result.errors.length === 0 && result.warnings.length === 0) onClose();
  };

  return (
    <div
      className={styles.modalOverlay}
      onClick={() => !importing && onClose()}
    >
      <div
        className={styles.modalDialog}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className={styles.modalTitle}>Importer Dekkliste</h2>
        <p className={styles.modalHint}>
          Lim inn dekklisten din. Forventet format per linje:
          <br />
          <code>4 Charizard ex PFL 54</code>
          <br />
          <span className={styles.modalHintSmall}>
            Kategori-overskrifter (Pokémon, Trainer, Energy) hoppes over automatisk.
          </span>
        </p>
        <textarea
          className={styles.importTextarea}
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder={
            "Pokémon\n4 Charizard ex sv3 54\n2 Pidgey sv1 42\n\nTrainer\n4 Professor's Research sv1 189\n\nEnergy\n10 Fire Energy sve 3"
          }
          rows={12}
          disabled={importing}
        />
        {importWarnings.length > 0 && (
          <div className={styles.importWarnings}>
            <p className={styles.importErrorTitle}>Merk følgende:</p>
            <ul>
              {importWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}
        {importErrors.length > 0 && (
          <div className={styles.importErrors}>
            <p className={styles.importErrorTitle}>
              Disse kortene ble ikke funnet i TCGdex (lagt til uten bilde):
            </p>
            <ul>
              {importErrors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <div className={styles.modalButtons}>
          <button
            className={styles.modalCancel}
            onClick={closeAndReset}
            disabled={importing}
          >
            Avbryt
          </button>
          {importWarnings.length > 0 || importErrors.length > 0 ? (
            <button className={styles.modalConfirm} onClick={closeAndReset}>
              Forstått
            </button>
          ) : (
            <button
              className={styles.modalConfirm}
              onClick={handleImport}
              disabled={importing || !importText.trim()}
            >
              {importing ? (
                <><FontAwesomeIcon icon={faSpinner} spin /> Importerer…</>
              ) : (
                "Importer"
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ImportModal;
