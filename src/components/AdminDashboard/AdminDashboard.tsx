import { useState } from "react";
import styles from "./AdminDashboard.module.css";
import AdminStats from "./AdminStats";
import AdminManager from "../AdminManager/AdminManager";

type Section = "stats" | "professors";

const SECTIONS: { key: Section; label: string }[] = [
  { key: "stats", label: "Statistikk" },
  { key: "professors", label: "Professorer" },
];

/** Admin tab on My Profile: statistics and professor management */
const AdminDashboard = ({ currentUid }: { currentUid: string }) => {
  const [section, setSection] = useState<Section>("stats");

  return (
    <div className={styles.wrapper}>
      <div className={styles.segmented} role="tablist" aria-label="Admin">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            type="button"
            role="tab"
            aria-selected={section === s.key}
            className={`${styles.segment} ${section === s.key ? styles.segmentActive : ""}`}
            onClick={() => setSection(s.key)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === "stats" && <AdminStats />}
      {section === "professors" && <AdminManager currentUid={currentUid} />}
    </div>
  );
};

export default AdminDashboard;
