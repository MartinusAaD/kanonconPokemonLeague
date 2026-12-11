import { useEffect, useMemo, useState } from "react";
import { getErrorMessage } from "../../utils/errors";
import styles from "./AdminManager.module.css";
import ConfirmDialog from "../ConfirmDialog/ConfirmDialog";
import { database } from "../../firestoreConfig";
import { collection, doc, getDocs, updateDoc } from "firebase/firestore";
import type { Role, UserDoc } from "../../types";

type UserWithUid = UserDoc & { uid: string };

interface PendingChange {
  user: UserWithUid;
  action: "promote" | "demote";
}

const fullName = (u: UserDoc) =>
  `${u.firstName || ""} ${u.lastName || ""}`.trim() || "(uten navn)";

/**
 * Admin-only panel for listing current professors (admins) and
 * promoting / demoting other users. Role lives on users/{uid}.role.
 */
const AdminManager = ({ currentUid }: { currentUid: string }) => {
  const [users, setUsers] = useState<UserWithUid[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<PendingChange | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "" | "success" | "error"; text: string }>({
    type: "",
    text: "",
  });

  useEffect(() => {
    const fetchUsers = async () => {
      try {
        const snap = await getDocs(collection(database, "users"));
        setUsers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as UserDoc) })));
      } catch (error) {
        console.error(getErrorMessage(error));
        setLoadError("Kunne ikke hente brukere.");
      } finally {
        setIsLoading(false);
      }
    };
    fetchUsers();
  }, []);

  useEffect(() => {
    if (!feedback.text) return;
    const timer = setTimeout(() => setFeedback({ type: "", text: "" }), 5000);
    return () => clearTimeout(timer);
  }, [feedback]);

  const admins = useMemo(
    () =>
      users
        .filter((u) => u.role === "admin")
        .sort((a, b) => fullName(a).localeCompare(fullName(b), "nb")),
    [users],
  );

  const searchResults = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (term.length < 2) return [];
    return users
      .filter((u) => u.role !== "admin")
      .filter((u) =>
        [fullName(u), u.email, u.playerId]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(term)),
      )
      .sort((a, b) => fullName(a).localeCompare(fullName(b), "nb"))
      .slice(0, 10);
  }, [users, search]);

  const handleConfirm = async () => {
    if (!pending) return;
    const { user, action } = pending;
    setPending(null);
    setBusyUid(user.uid);
    const newRole: Role = action === "promote" ? "admin" : "player";
    try {
      await updateDoc(doc(database, "users", user.uid), { role: newRole });
      setUsers((prev) =>
        prev.map((u) => (u.uid === user.uid ? { ...u, role: newRole } : u)),
      );
      if (action === "promote") setSearch("");
      setFeedback({
        type: "success",
        text:
          action === "promote"
            ? `${fullName(user)} er nå professor!`
            : `${fullName(user)} er ikke lenger professor.`,
      });
    } catch (error) {
      console.error(getErrorMessage(error));
      setFeedback({
        type: "error",
        text: "Kunne ikke oppdatere rollen. Prøv igjen.",
      });
    } finally {
      setBusyUid(null);
    }
  };

  if (isLoading) {
    return <p className={styles.mutedText}>Laster brukere...</p>;
  }

  if (loadError) {
    return <p className={styles.errorText}>{loadError}</p>;
  }

  return (
    <div className={styles.wrapper}>
      {feedback.text && (
        <div
          className={`${styles.feedback} ${feedback.type === "error" ? styles.feedbackError : ""}`}
        >
          {feedback.text}
        </div>
      )}

      {/* ── Current admins ─────────────────────────────────────── */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          Nåværende professorer ({admins.length})
        </h2>
        <ul className={styles.list}>
          {admins.map((u) => {
            const isSelf = u.uid === currentUid;
            return (
              <li key={u.uid} className={styles.listItem}>
                <div className={styles.userInfo}>
                  <p className={styles.userName}>
                    {fullName(u)}
                    {isSelf && <span className={styles.selfTag}>deg</span>}
                  </p>
                  <p className={styles.userDetails}>
                    {u.email || "Ingen email"}
                    {u.playerId ? ` · ID: ${u.playerId}` : ""}
                  </p>
                </div>
                {!isSelf && (
                  <button
                    className={styles.demoteBtn}
                    onClick={() => setPending({ user: u, action: "demote" })}
                    disabled={busyUid === u.uid}
                  >
                    {busyUid === u.uid ? "Fjerner..." : "Fjern"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ── Add admin ──────────────────────────────────────────── */}
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Legg til professor</h2>
        <p className={styles.helperText}>
          Personen må ha registrert en bruker først. Søk på navn, email eller
          Player ID.
        </p>
        <input
          type="search"
          className={styles.input}
          placeholder="Søk etter bruker..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={100}
        />

        {search.trim().length >= 2 && searchResults.length === 0 && (
          <p className={styles.mutedText}>Ingen brukere funnet.</p>
        )}

        {searchResults.length > 0 && (
          <ul className={styles.list}>
            {searchResults.map((u) => (
              <li key={u.uid} className={styles.listItem}>
                <div className={styles.userInfo}>
                  <p className={styles.userName}>{fullName(u)}</p>
                  <p className={styles.userDetails}>
                    {u.email || "Ingen email"}
                    {u.playerId ? ` · ID: ${u.playerId}` : ""}
                  </p>
                </div>
                <button
                  className={styles.promoteBtn}
                  onClick={() => setPending({ user: u, action: "promote" })}
                  disabled={busyUid === u.uid}
                >
                  {busyUid === u.uid ? "Legger til..." : "Gjør til professor"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <ConfirmDialog
        isOpen={pending !== null}
        danger={pending?.action === "demote"}
        message={
          pending?.action === "promote"
            ? `Vil du gjøre ${fullName(pending.user)} til professor? De får full admin-tilgang.`
            : `Vil du fjerne admin-tilgangen til ${pending ? fullName(pending.user) : ""}?`
        }
        onConfirm={handleConfirm}
        onCancel={() => setPending(null)}
      />
    </div>
  );
};

export default AdminManager;
