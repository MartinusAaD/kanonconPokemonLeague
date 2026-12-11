import styles from "../DeckBuilder.module.css";

/** "How to use the Deck Builder" dialog */
const HelpModal = ({ onClose }: { onClose: () => void }) => (
  <div className={styles.modalOverlay} onClick={onClose}>
    <div className={styles.helpDialog} onClick={(e) => e.stopPropagation()}>
      <h2 className={styles.modalTitle}>Slik bruker du Deck Builder</h2>

      <div className={styles.helpSection}>
        <h3 className={styles.helpSectionTitle}>Søk og filtrering</h3>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Søkefelt:</strong> Skriv inn kortnavnet du leter etter. Du kan kombinere navn og sett i samme søk — f.eks. <em>"Charizard Phantasmal"</em> eller <em>"Boss MEG 114"</em>.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Sett-filter:</strong> Klikk på "Filtrer sett…" for å begrense søket til ett sett. Støtter settnavn (f.eks. "Surging Sparks"), sett-ID (f.eks. "sv08") og offisiell kode (f.eks. "SSP").
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Standard / Expanded:</strong> Velg format. Standard viser (for det meste) kun kort som er gyldige i gjeldende turneringssesong.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Korttype-filter:</strong> Filtrer på kategori — Pokémon, Trainer, Item, Supporter, Stadium, Tool, Energy eller Special Energy.
          </p>
        </div>
      </div>

      <div className={styles.helpSection}>
        <h3 className={styles.helpSectionTitle}>Legge til og fjerne kort</h3>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Legg til:</strong> Klikk på <strong>høyre halvdel</strong> av et kort (+) for å legge det til decket.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Fjern ett:</strong> Klikk på <strong>venstre halvdel</strong> av et kort (−) for å fjerne ett eksemplar fra decket.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Maks kopier:</strong> Du kan ha maks 4 kopier av samme kort. Grunnenergi (Grass, Fire, Water osv.) har ingen begrensning.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Antall-badge:</strong> Det blå tallet i hjørnet av et kort viser hvor mange eksemplarer du har lagt til.
          </p>
        </div>
      </div>

      <div className={styles.helpSection}>
        <h3 className={styles.helpSectionTitle}>Deck-panelet</h3>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Navn og spiller:</strong> Gi decket et navn og koble det til en spiller fra kontoen din (valgfritt — brukes ved turnerings­innlevering).
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Kortteller:</strong> Viser antall kort. Et turneringsgyldig deck krever nøyaktig <strong>60 kort</strong> — telleren er rød ved feil antall og grønn ved 60.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Juster antall:</strong> Bruk + og − knappene i listen for å endre antall, eller søppelbøtten for å fjerne kortet helt.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Skjul seksjoner:</strong> Klikk på Pokémon-, Trainer- eller Energy-overskriften for å vise eller skjule seksjonen.
          </p>
        </div>
      </div>

      <div className={styles.helpSection}>
        <h3 className={styles.helpSectionTitle}>Handlinger</h3>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Lagre:</strong> Lagrer decket til kontoen din (krever innlogging).
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Kopier:</strong> Kopierer decket som tekstliste — nyttig for å sende til andre eller bruke i turneringsverktøy som Limitless TCG.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Importer:</strong> Lim inn en deckliste i standard tekstformat (f.eks. fra Pokémon Live) for å laste inn et ferdig deck raskt.
          </p>
        </div>
        <div className={styles.helpTip}>
          <p className={styles.helpTipText}>
            <strong>Skriv ut:</strong> Åpner utskriftsdialog med en oversiktlig deckliste.
          </p>
        </div>
      </div>

      <div className={styles.modalButtons}>
        <button className={styles.modalConfirm} onClick={onClose}>
          Lukk
        </button>
      </div>
    </div>
  </div>
);

export default HelpModal;
