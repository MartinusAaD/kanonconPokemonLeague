import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuthContext } from "../context/authContext";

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

// Redirect away if already logged in
export const PublicRoutesGuard = ({ children }: GuardProps) => {
  const { user, loading } = useAuthContext();
  if (loading) return null;
  if (user) return <Navigate to="/my-profile" />;
  return children;
};
