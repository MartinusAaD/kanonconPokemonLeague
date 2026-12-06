import React, { useState } from "react";
import styles from "./AdminDashboard.module.css";
import AdminStats from "./AdminStats";
import ContactMigration from "./ContactMigration";
import AdminManager from "../AdminManager/AdminManager";

const SECTIONS = [
  { key: "stats", label: "Statistikk" },
  { key: "professors", label: "Professorer" },
  { key: "tools", label: "Verktøy" },
];

/** Admin tab on My Profile: statistics, professor management and tools */
const AdminDashboard = ({ currentUid }) => {
  const [section, setSection] = useState("stats");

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
      {section === "tools" && <ContactMigration />}
    </div>
  );
};

export default AdminDashboard;
