import { useEffect, useRef, useState } from "react";
import styles from "./Attendance.module.css";
import { database, storage } from "../../firestoreConfig";
import { ref, getDownloadURL } from "firebase/storage";
import DeckCheckPicker from "../../components/DeckCheckPicker/DeckCheckPicker";
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { useParams, useNavigate } from "react-router-dom";
import { useAuthContext } from "../../context/authContext";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faArrowLeft, faCheck, faEye, faXmark } from "@fortawesome/free-solid-svg-icons";
import { toMs } from "../../utils/time";
import type {
  AttendancePlayer,
  DeckListModal,
  EventDoc,
  EventWithId,
  PlayerDoc,
  PlayerListEntry,
} from "../../types";

const chunkArray = <T,>(array: T[], size: number) => {
  const result: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    result.push(array.slice(i, i + size));
  }
  return result;
};

const Attendance = () => {
  // The route always has an :id
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { isAdmin, loading } = useAuthContext();

  const [eventData, setEventData] = useState<EventWithId | null>(null);
  const [players, setPlayers] = useState<AttendancePlayer[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [deckModal, setDeckModal] = useState<DeckListModal | null>(null);
  // Separate ref for player details so attendance toggles don't re-fetch names
  const playerDetailsRef = useRef<Record<string, PlayerDoc>>({});

  // Real-time event metadata
  useEffect(() => {
    if (!id) return;
    const unsub = onSnapshot(doc(database, "events", id), (snapshot) => {
      if (snapshot.exists()) {
        setEventData({ id: snapshot.id, ...(snapshot.data() as EventDoc) });
      }
    });
    return () => unsub();
  }, [id]);

  // Fetch player details once, then start the real-time attendance listener
  useEffect(() => {
    if (!id) return;

    const activeRef = collection(database, "events", id, "activePlayersList");
    const playersRef = collection(database, "players");
    let unsub = () => {};

    const init = async () => {
      // 1. Load player details into ref first
      const activeSnap = await getDocs(activeRef);
      // Guests (no Player ID) carry their name on the sign-up itself
      const playerIds = activeSnap.docs
        .map((d) => d.data() as PlayerListEntry)
        .filter((entry) => !entry.guest)
        .map((entry) => entry.playerId)
        .filter(Boolean);

      if (playerIds.length > 0) {
        for (const chunk of chunkArray(playerIds, 10)) {
          const q = query(playersRef, where("playerId", "in", chunk));
          const snap = await getDocs(q);
          snap.docs.forEach((d) => {
            const player = d.data() as PlayerDoc;
            playerDetailsRef.current[player.playerId] = player;
          });
        }
      }

      // 2. Now start listener — ref is guaranteed populated
      setDataLoading(false);
      unsub = onSnapshot(activeRef, (snap) => {
        const activeDocs = snap.docs.map((d): AttendancePlayer => {
          const entry = d.data() as PlayerListEntry;
          // May be missing: a sign-up whose player is not in the register
          const person: Partial<PlayerDoc> & { isGuest?: boolean } | undefined = entry.guest
            ? { ...entry.guest, isGuest: true }
            : playerDetailsRef.current[entry.playerId];
          return {
            // Players missing from the register are filtered out below
            firstName: "",
            lastName: "",
            ...person,
            docId: d.id,
            playerId: entry.playerId,
            joinedAt: (toMs(entry.joinedAt) ?? 0) / 1000,
            arrived: entry.arrived || false,
            deckListReceived: entry.deckListReceived || false,
            deckList: entry.deckList || null,
          };
        });

        setPlayers(
          activeDocs
            .filter((p) => p.firstName)
            .sort((a, b) =>
              `${a.firstName} ${a.lastName}`.localeCompare(
                `${b.firstName} ${b.lastName}`,
              ),
            ),
        );
      });
    };

    init();
    return () => unsub();
  }, [id]);

  const handleToggle = async (
    docId: string,
    field: "arrived" | "deckListReceived",
    currentValue: boolean,
  ) => {
    // Optimistic update — flip locally immediately, Firestore confirms in background
    setPlayers((prev) =>
      prev.map((p) =>
        p.docId === docId ? { ...p, [field]: !currentValue } : p,
      ),
    );
    const ref = doc(database, "events", id, "activePlayersList", docId);
    await updateDoc(ref, { [field]: !currentValue });
  };

  if (loading) return null;
  if (!isAdmin) return null;

  const arrivedCount = players.filter((p) => p.arrived).length;
  const deckCount = players.filter((p) => p.deckListReceived).length;
  const total = players.length;

  return (
    <div className={styles.wrapper}>
      <div className={styles.container}>
        <button
          className={styles.backButton}
          onClick={() => navigate(`/event/${id}`)}
        >
          <FontAwesomeIcon icon={faArrowLeft} /> Tilbake til event
        </button>

        {dataLoading ? (
          <div className={`${styles.skeletonLine} ${styles.skeletonTitle}`} />
        ) : (
          <h1 className={styles.title}>Oppmøteregistrering</h1>
        )}
        {dataLoading ? (
          <div
            className={`${styles.skeletonLine} ${styles.skeletonEventName}`}
          />
        ) : (
          eventData && (
            <p className={styles.eventName}>
              {eventData.eventData?.eventTitle}
            </p>
          )
        )}

        <div className={styles.statsRow}>
          {dataLoading ? (
            [0, 1].map((i) => (
              <div key={i} className={styles.skeletonStatCard}>
                <div
                  className={`${styles.skeletonLine} ${styles.skeletonStatNumber}`}
                />
                <div
                  className={`${styles.skeletonLine} ${styles.skeletonStatLabel}`}
                />
              </div>
            ))
          ) : (
            <>
              <div className={styles.statCard}>
                <span className={styles.statNumber}>
                  {arrivedCount}/{total}
                </span>
                <span className={styles.statLabel}>Møtt opp</span>
              </div>
              <div className={styles.statCard}>
                <span className={styles.statNumber}>
                  {deckCount}/{total}
                </span>
                <span className={styles.statLabel}>Dekksliste mottatt</span>
              </div>
            </>
          )}
        </div>

        <DeckCheckPicker players={players} eventId={id} />

        <div className={styles.tableWrapper}>
          <div className={styles.tableHeader}>
            <span className={styles.colName}>Spiller</span>
            <span className={styles.colCheck}>Møtt opp</span>
            <span className={styles.colCheck}>Deckliste</span>
          </div>
          <ul className={styles.list}>
            {dataLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <li key={i} className={styles.skeletonRow}>
                  <div className={styles.colName}>
                    <div className={styles.skeletonBadge} />
                    <div className={styles.skeletonPlayerInfo}>
                      <div
                        className={`${styles.skeletonLine} ${styles.skeletonPlayerName}`}
                      />
                      <div
                        className={`${styles.skeletonLine} ${styles.skeletonPlayerId}`}
                      />
                    </div>
                  </div>
                  <div className={styles.colCheck}>
                    <div className={styles.skeletonToggle} />
                  </div>
                  <div className={styles.colCheck}>
                    <div className={styles.skeletonToggle} />
                  </div>
                </li>
              ))
            ) : players.length > 0 ? (
              players.map((player, index) => (
                <li
                  key={player.playerId}
                  className={`${styles.row} ${player.arrived ? styles.rowArrived : ""}`}
                  style={{ animationDelay: `${0.2 + index * 0.05}s` }}
                >
                  <div className={styles.colName}>
                    <span className={styles.badge}>{index + 1}</span>
                    <div className={styles.playerInfo}>
                      <p className={styles.playerName}>
                        {player.firstName} {player.lastName}
                      </p>
                      <div className={styles.playerInfoRow}>
                        <div className={styles.playerId}>
                          {player.isGuest ? "Uten Player ID" : player.playerId}
                        </div>
                        <div className={styles.playerInfoDash}>-</div>
                        <div className={styles.birthYear}>
                          {player.birthYear}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className={styles.colCheck}>
                    <button
                      className={`${styles.toggle} ${player.arrived ? styles.toggleOn : ""}`}
                      onClick={() =>
                        handleToggle(player.docId, "arrived", player.arrived)
                      }
                      aria-label="Toggle arrived"
                    >
                      {player.arrived && <FontAwesomeIcon icon={faCheck} />}
                    </button>
                  </div>
                  <div className={styles.colCheck}>
                    {player.deckListReceived && player.deckList ? (
                      <button
                        className={`${styles.toggle} ${styles.toggleOn}`}
                        onClick={async () => {
                          const dl = player.deckList;
                          if (!dl) return;
                          if (dl.type === "file" && !dl.fileUrl && dl.filePath) {
                            const url = await getDownloadURL(ref(storage, dl.filePath));
                            setDeckModal({ firstName: player.firstName, lastName: player.lastName, deckList: { ...dl, fileUrl: url } });
                          } else {
                            setDeckModal({ firstName: player.firstName, lastName: player.lastName, deckList: dl });
                          }
                        }}
                        aria-label="Se dekksliste"
                        title="Se dekksliste"
                      >
                        <FontAwesomeIcon icon={faEye} />
                      </button>
                    ) : (
                      <button
                        className={`${styles.toggle} ${player.deckListReceived ? styles.toggleOn : ""}`}
                        onClick={() =>
                          handleToggle(player.docId, "deckListReceived", player.deckListReceived)
                        }
                        aria-label="Toggle deck list"
                      >
                        {player.deckListReceived && <FontAwesomeIcon icon={faCheck} />}
                      </button>
                    )}
                  </div>
                </li>
              ))
            ) : (
              <li className={styles.empty}>Ingen aktive spillere</li>
            )}
          </ul>
        </div>
      </div>

      {deckModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => setDeckModal(null)}
        >
          <div
            className={styles.modalDialog}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h2 className={styles.modalTitle}>
                Dekksliste — {deckModal.firstName} {deckModal.lastName}
              </h2>
              <button
                className={styles.modalClose}
                onClick={() => setDeckModal(null)}
                aria-label="Lukk"
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            </div>
            <div className={styles.modalBody}>
              {deckModal.deckList.type === "text" ? (
                <pre className={styles.deckText}>{deckModal.deckList.text}</pre>
              ) : (
                <div className={styles.deckFile}>
                  {deckModal.deckList.fileType === "application/pdf" ? (
                    <iframe
                      src={deckModal.deckList.fileUrl}
                      className={styles.deckIframe}
                      title="Dekksliste PDF"
                    />
                  ) : (
                    <img
                      src={deckModal.deckList.fileUrl}
                      alt="Dekksliste"
                      className={styles.deckImage}
                    />
                  )}
                  <a
                    href={deckModal.deckList.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={styles.deckFileLink}
                  >
                    Åpne fil
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Attendance;
