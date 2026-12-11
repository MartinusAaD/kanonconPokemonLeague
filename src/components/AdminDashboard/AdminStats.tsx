import { useCallback, useEffect, useState } from "react";
import styles from "./AdminDashboard.module.css";
import { loadAdminStats } from "../../services/adminStats";
import type { AdminStats as AdminStatsData, StatRow } from "../../services/adminStats";
import type { ReactNode } from "react";

const nb = (n: number | null | undefined) => Number(n ?? 0).toLocaleString("nb-NO");

const StatTile = ({
  value,
  label,
  note,
}: {
  value: ReactNode;
  label: string;
  note?: ReactNode;
}) => (
  <div className={styles.tile}>
    <span className={styles.tileValue}>{value}</span>
    <span className={styles.tileLabel}>{label}</span>
    {note && <span className={styles.tileNote}>{note}</span>}
  </div>
);

/**
 * Horizontal bar list — one hue, value printed at the end of each bar.
 * Reads well at phone width and needs no legend (single series).
 */
interface BarListProps {
  title: string;
  rows: StatRow[];
  unit: string;
  emptyText?: string;
}

const BarList = ({ title, rows, unit, emptyText = "Ingen data enda." }: BarListProps) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartTitle}>{title}</figcaption>
      {rows.length === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <ul className={styles.barList}>
          {rows.map((row, i) => (
            <li
              key={`${row.label}-${i}`}
              className={styles.barRow}
              title={`${row.label}${row.sublabel ? ` (${row.sublabel})` : ""}: ${nb(row.value)} ${unit}`}
            >
              <span className={styles.barLabel}>
                {row.label}
                {row.sublabel && <span className={styles.barSublabel}> {row.sublabel}</span>}
              </span>
              <span className={styles.barTrack}>
                <span
                  className={styles.barFill}
                  style={{ width: `${(row.value / max) * 100}%` }}
                />
              </span>
              <span className={styles.barValue}>{nb(row.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
};

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className={styles.statSection}>
    <h3 className={styles.statSectionTitle}>{title}</h3>
    {children}
  </section>
);

const AdminStats = () => {
  const [stats, setStats] = useState<AdminStatsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      setStats(await loadAdminStats());
    } catch (err) {
      console.error("Could not load statistics:", err);
      setError("Kunne ikke hente statistikk.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (isLoading) {
    return (
      <div className={styles.tileGrid}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className={`${styles.tile} ${styles.tileSkeleton}`} />
        ))}
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className={styles.errorBox}>
        <p>{error || "Ingen data."}</p>
        <button type="button" className={styles.retryButton} onClick={load}>
          Prøv igjen
        </button>
      </div>
    );
  }

  const { accounts, players, activity, decks, withdrawals } = stats;
  const submissionRows = [
    { label: "Fra Deckbuilder", value: decks.submissions.deckBuilder },
    { label: "Skrevet / limt inn", value: decks.submissions.manual },
    { label: "Fil / bilde", value: decks.submissions.file },
    { label: "Tekst (før sporing)", value: decks.submissions.unknown },
  ].filter((row) => row.value > 0);

  return (
    <div className={styles.stats}>
      <div className={styles.statsToolbar}>
        <button type="button" className={styles.refreshButton} onClick={load}>
          Oppdater
        </button>
      </div>

      <Section title="Kontoer">
        <div className={styles.tileGrid}>
          <StatTile value={nb(accounts.total)} label="Brukerkontoer" />
          <StatTile value={nb(accounts.new30)} label="Nye siste 30 dager" />
          <StatTile
            value={nb(accounts.withFamily)}
            label="Kontoer med familie"
            note={`${nb(accounts.familyMembers)} familiemedlemmer`}
          />
          <StatTile value={nb(accounts.admins)} label="Professorer" />
        </div>
      </Section>

      <Section title="Spillere">
        <div className={styles.tileGrid}>
          <StatTile value={nb(players.total)} label="Registrerte spillere" />
          <StatTile
            value={nb(players.verified)}
            label="Verifiserte"
            note={
              players.total
                ? `${Math.round((players.verified / players.total) * 100)} % har konto`
                : undefined
            }
          />
          <StatTile value={nb(players.new30)} label="Nye siste 30 dager" />
        </div>
      </Section>

      <Section title="Aktivitet">
        <div className={styles.tileGrid}>
          <StatTile
            value={nb(activity.uniquePlayers90)}
            label="Ulike spillere siste 90 dager"
          />
          <StatTile
            value={nb(activity.firstTimers90)}
            label="Førstegangsspillere"
            note={`${nb(activity.returning90)} har spilt før`}
          />
          <StatTile
            value={nb(activity.events90)}
            label="Eventer siste 90 dager"
            note={`${nb(activity.events30)} siste 30 dager`}
          />
          <StatTile value={nb(activity.avgAttendance90)} label="Snitt spillere per event" />
        </div>
        <p className={styles.footnote}>
          Teller spillere som er krysset av som «møtt opp». For eventer uten
          oppmøteregistrering brukes den aktive listen (
          {activity.eventsWithAttendanceMarked} av {activity.totalPastEvents} eventer
          har oppmøte registrert).
        </p>
        <BarList
          title="Spillere per event (siste 12)"
          rows={activity.lastEvents}
          unit="spillere"
        />
        <BarList
          title="Mest aktive spillere"
          rows={activity.topPlayers}
          unit="eventer"
        />
      </Section>

      <Section title="Avmeldinger">
        <div className={styles.tileGrid}>
          <StatTile
            value={nb(withdrawals.total)}
            label="Avmeldinger totalt"
            note={`${nb(withdrawals.last90)} siste 90 dager`}
          />
          <StatTile value={nb(withdrawals.self)} label="Meldte seg av selv" />
          <StatTile value={nb(withdrawals.admin)} label="Avmeldt av professor" />
          <StatTile
            value={nb(withdrawals.fromActive)}
            label="Fra aktiv liste"
            note="resten fra ventelisten"
          />
        </div>
        <BarList
          title="Flest avmeldinger"
          rows={withdrawals.topPlayers}
          unit="avmeldinger"
          emptyText="Ingen avmeldinger registrert enda."
        />
        <p className={styles.footnote}>
          Avmeldinger telles fra og med denne oppdateringen. Professorenes egne
          avmeldinger er ikke med.
        </p>
      </Section>

      <Section title="Deckbuilder">
        <div className={styles.tileGrid}>
          <StatTile value={nb(decks.total)} label="Lagrede decks" />
          <StatTile
            value={nb(decks.owners)}
            label="Kontoer med deck"
            note={`${decks.ownerShare} % av alle kontoer`}
          />
          <StatTile
            value={nb(decks.created30)}
            label="Nye decks siste 30 dager"
            note={`${nb(decks.updated30)} redigert`}
          />
          <StatTile value={nb(decks.avgSize)} label="Snitt kort per deck" />
        </div>
        <BarList
          title="Innleverte decklister, etter metode"
          rows={submissionRows}
          unit="decklister"
        />
        <BarList title="Mest brukte Pokémon" rows={decks.topPokemon} unit="decks" />
        <BarList title="Mest brukte Trainers" rows={decks.topTrainers} unit="decks" />
        <p className={styles.footnote}>
          Bruk uten innlogging (åpninger, kopiering av deckliste) logges til
          Google Analytics og vises i Firebase-konsollen under Analytics → Events:
          deck_builder_open, deck_saved og deck_exported.
        </p>
      </Section>
    </div>
  );
};

export default AdminStats;
