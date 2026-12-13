import { onAuthStateChanged } from "firebase/auth";
import type { User } from "firebase/auth";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { auth } from "../firestoreConfig";
import { getUser } from "../services/users";
import type { Role } from "../types";

export interface AuthContextValue {
  user: User | null;
  role: Role | null;
  /** First name from the account document, null when unknown */
  firstName: string | null;
  isAdmin: boolean;
  isPlayer: boolean;
  loading: boolean;
}

const authContext = createContext<AuthContextValue>({
  user: null,
  role: null,
  firstName: null,
  isAdmin: false,
  isPlayer: false,
  loading: true,
});

// Listen for auth state changes and update the user accordingly. Log-in/Log-out
export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<Role | null>(null); // "admin" | "player" | null
  const [firstName, setFirstName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // In-app browsers (Facebook, Discord, Instagram) often block localStorage/IndexedDB,
    // causing onAuthStateChanged to never fire. After 3s, give up and treat as guest.
    const timeout = setTimeout(() => setLoading(false), 3000);

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      clearTimeout(timeout);
      if (currentUser) {
        try {
          const account = await getUser(currentUser.uid);
          setRole(account?.role ?? "player");
          setFirstName(account?.firstName?.trim() || null);
        } catch {
          setRole("player"); // fallback – least privileged role on error
          setFirstName(null);
        }
      } else {
        setRole(null);
        setFirstName(null);
      }
      setUser(currentUser);
      setLoading(false);
    });

    return () => {
      clearTimeout(timeout);
      unsubscribe();
    };
  }, []);

  const isAdmin = role === "admin";
  const isPlayer = role === "player";

  return (
    <authContext.Provider value={{ user, role, firstName, isAdmin, isPlayer, loading }}>
      {children}
    </authContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuthContext = () => useContext(authContext);
