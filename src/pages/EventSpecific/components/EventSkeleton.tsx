import styles from "../EventSpecific.module.css";

/** Grey placeholder shown while the event and its lists load */
const EventSkeleton = () => (
  <div className={styles.eventWrapper}>
    <div className={styles.eventContainer}>
      <div className={`${styles.skeletonLine} ${styles.skeletonHeader}`} />
      {/* Event info card skeleton */}
      <div className={styles.skeletonCard}>
        <div className={`${styles.skeletonLine} ${styles.skeletonTitle}`} />
        <div className={`${styles.skeletonLine} ${styles.skeletonSubtitle}`} />
        <div className={`${styles.skeletonLine} ${styles.skeletonSubtitle}`} />
      </div>
      {/* Player roster skeletons */}
      <div className={styles.playerRoosterWrapper}>
        {["active", "waitlist"].map((key) => (
          <div key={key} className={styles.skeletonCard}>
            <div className={`${styles.skeletonLine} ${styles.skeletonRosterHeading}`} />
            <div className={styles.skeletonProgressBar} />
            {[1, 2, 3].map((i) => (
              <div key={i} className={styles.skeletonPlayerRow}>
                <div className={styles.skeletonBadge} />
                <div className={styles.skeletonPlayerInfo}>
                  <div className={`${styles.skeletonLine} ${styles.skeletonPlayerName}`} />
                  <div className={`${styles.skeletonLine} ${styles.skeletonPlayerMeta}`} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  </div>
);

export default EventSkeleton;
