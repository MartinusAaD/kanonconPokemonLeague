import { useState } from "react";
import type { User } from "firebase/auth";
import styles from "../MyProfile.module.css";
import { connectGoogle, hasGoogle } from "../../../services/accounts";

/**
 * "Google:" row on My Profile. Lets password accounts connect Google
 * themselves, so "Fortsett med Google" opens the same account and the
 * password keeps working.
 */
const GoogleConnectRow = ({ user }: { user: User }) => {
  const [connected, setConnected] = useState(() => hasGoogle(user));
  const [googleEmail, setGoogleEmail] = useState<string | null>(
    () => user.providerData.find((p) => p.providerId === "google.com")?.email ?? null,
  );
  const [isConnecting, setIsConnecting] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: "success" | "error" } | null>(null);

  const handleConnect = async () => {
    setIsConnecting(true);
    setMessage(null);
    const result = await connectGoogle(user);
    setIsConnecting(false);

    if (result.status === "connected") {
      setConnected(true);
      if (result.email) setGoogleEmail(result.email);
      setMessage({ text: "Google er koblet til kontoen din!", type: "success" });
    } else if (result.status === "error") {
      setMessage({ text: result.message, type: "error" });
    }
  };

  return (
    <>
      <div className={styles.infoRow}>
        <span className={styles.infoLabel}>Google:</span>
        <span className={styles.infoValue}>
          {connected ? (
            `Koblet til${googleEmail ? ` (${googleEmail})` : ""}`
          ) : (
            <button
              type="button"
              className={styles.connectGoogleButton}
              onClick={handleConnect}
              disabled={isConnecting}
            >
              {isConnecting ? "Venter på Google..." : "Koble til Google"}
            </button>
          )}
        </span>
      </div>
      {message && (
        <p
          className={message.type === "success" ? styles.connectSuccess : styles.connectError}
          role={message.type === "success" ? "status" : "alert"}
        >
          {message.text}
        </p>
      )}
    </>
  );
};

export default GoogleConnectRow;
