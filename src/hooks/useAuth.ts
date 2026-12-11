import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
} from "firebase/auth";
import type { User } from "firebase/auth";
import { useState } from "react";
import { getErrorMessage } from "../utils/errors";
import { auth } from "../firestoreConfig";

// Create and Verify User
export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [signUpErrors, setSignUpErrors] = useState<string | null>(null);

  const signUp = async (email: string, password: string) => {
    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        password
      );

      const user = userCredential.user;
      sendEmailVerification(user);
      setSignUpErrors(null);
      setUser(user);
      return userCredential;
    } catch (error) {
      setSignUpErrors(getErrorMessage(error));
      throw error;
    }
  };
  return { user, signUp, signUpErrors };
};
