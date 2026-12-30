/**
 * "Send me back where I was" after logging in or signing up. Links to the
 * login page pass `{ from: pathname }` as router state; this reads it back.
 */

// Pages it makes no sense to return to once logged in
const NOT_RETURNABLE = ["/login", "/register", "/reset-password", "/complete-profile"];

export type ReturnState = { from?: string } | null | undefined;

/** The page to return to, or `fallback`. Only paths on this site are accepted. */
export const getReturnPath = (state: unknown, fallback = "/") => {
  const from = (state as ReturnState)?.from;
  if (typeof from !== "string") return fallback;
  // "/events", not "//evil.example" or "https://…"
  if (!from.startsWith("/") || from.startsWith("//")) return fallback;
  if (NOT_RETURNABLE.includes(from.split(/[?#]/)[0])) return fallback;
  return from;
};
