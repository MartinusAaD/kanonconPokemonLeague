import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthContext } from "../context/authContext";
import { getReturnPath } from "../utils/returnPath";

type GuardProps = { children: ReactNode };

// Any logged-in user
export const PrivateRoutesGuard = ({ children }: GuardProps) => {
  const { user, loading } = useAuthContext();
  if (loading) return null;
  if (!user) return <Navigate to="/" />;
  return children;
};

// Only admins
export const AdminRoutesGuard = ({ children }: GuardProps) => {
  const { user, isAdmin, loading } = useAuthContext();
  if (loading) return null;
  if (!user) return <Navigate to="/" />;
  if (!isAdmin) return <Navigate to="/my-profile" />;
  return children;
};

// Redirect away if already logged in. An account still without a profile is
// left alone here: Register is busy writing it, and ProfileGate handles the rest.
export const PublicRoutesGuard = ({ children }: GuardProps) => {
  const { user, hasProfile, loading } = useAuthContext();
  const { state } = useLocation();
  if (loading) return null;
  // Same destination Login/Register pick, so whichever redirect wins agrees
  if (user && hasProfile) return <Navigate to={getReturnPath(state, "/my-profile")} replace />;
  return children;
};

// The profile form: only for logged-in accounts that don't have a profile yet
export const CompleteProfileGuard = ({ children }: GuardProps) => {
  const { user, hasProfile, loading } = useAuthContext();
  if (loading) return null;
  if (!user) return <Navigate to="/login" />;
  if (hasProfile) return <Navigate to="/my-profile" />;
  return children;
};

// Pages a logged-in account without a profile may still be on
const PROFILE_GATE_EXEMPT = ["/complete-profile", "/register"];

/**
 * Wraps every page: someone who signed in with Google for the first time (or
 * whose sign-up stopped halfway) is sent to the profile form until it's done.
 */
export const ProfileGate = ({ children }: GuardProps) => {
  const { user, hasProfile, loading } = useAuthContext();
  const { pathname } = useLocation();
  if (!loading && user && !hasProfile && !PROFILE_GATE_EXEMPT.includes(pathname)) {
    return <Navigate to="/complete-profile" replace />;
  }
  return children;
};
