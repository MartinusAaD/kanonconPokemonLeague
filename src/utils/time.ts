/** Firestore Timestamp | Date | string | number → milliseconds (or null) */
export const toMs = (value: unknown): number | null => {
  if (!value) return null;
  if (typeof value === "object") {
    const v = value as { toMillis?: () => number; seconds?: unknown };
    if (typeof v.toMillis === "function") return v.toMillis();
    if (typeof v.seconds === "number") return v.seconds * 1000;
  }
  const ms = new Date(value as string | number | Date).getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** Firestore Timestamp | Date | string | number → Date (or null) */
export const toDate = (value: unknown): Date | null => {
  const ms = toMs(value);
  return ms === null ? null : new Date(ms);
};
