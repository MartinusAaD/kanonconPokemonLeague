import {
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  signInWithPopup,
} from "firebase/auth";
import type { AuthCredential, User } from "firebase/auth";
import { auth } from "../firestoreConfig";
import { getErrorCode } from "../utils/errors";
import { normalizePhone, saveContact } from "./contacts";
import { upsertPlayer } from "./players";
import { createUser } from "./users";

/** Signing up and signing in: email/password and Google */

export interface AccountFields {
  firstName: string;
  lastName: string;
  playerId: string;
  birthYear: string;
  email: string;
  phoneNumber: string;
}

/**
 * Write everything a new account needs: the `users` document, the claim on
 * its Player ID and the private contact info. Used by both sign-up paths.
 */
export const setUpAccount = async (uid: string, fields: AccountFields) => {
  const data = {
    firstName: fields.firstName.trim(),
    lastName: fields.lastName.trim(),
    playerId: fields.playerId.trim(),
    birthYear: fields.birthYear.trim(),
    email: fields.email.trim(),
  };

  await createUser(uid, {
    ...data,
    phoneNumber: normalizePhone(fields.phoneNumber),
    role: "player",
  });

  await upsertPlayer(data.playerId, {
    firstName: data.firstName,
    lastName: data.lastName,
    birthYear: data.birthYear,
    claimedByUid: uid,
  });

  await saveContact(data.playerId, {
    email: data.email,
    phoneNumber: fields.phoneNumber,
  });
};

export type GoogleSignInResult =
  | { status: "signed-in"; user: User }
  /** The person closed the popup: not an error worth showing */
  | { status: "cancelled" }
  /**
   * The email already has a password account that Firebase won't merge on its
   * own (non-Gmail addresses). Sign in with the password, then link `credential`.
   */
  | { status: "needs-link"; email: string; credential: AuthCredential }
  | { status: "error"; message: string };

export const signInWithGoogle = async (): Promise<GoogleSignInResult> => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const result = await signInWithPopup(auth, provider);
    return { status: "signed-in", user: result.user };
  } catch (error) {
    const code = getErrorCode(error);

    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return { status: "cancelled" };
    }

    if (code === "auth/account-exists-with-different-credential") {
      const credential = GoogleAuthProvider.credentialFromError(
        error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0],
      );
      const email = (error as { customData?: { email?: string } }).customData?.email ?? "";
      if (credential) return { status: "needs-link", email, credential };
    }

    if (code === "auth/popup-blocked") {
      return {
        status: "error",
        message: "Nettleseren blokkerte Google-vinduet. Tillat popup-vinduer og prøv igjen.",
      };
    }

    console.error(error);
    return {
      status: "error",
      message:
        "Innlogging med Google feilet. Åpner du siden fra Facebook, Discord eller Instagram, prøv å åpne den i en vanlig nettleser.",
    };
  }
};

/** Is "Fortsett med Google" connected to this account? */
export const hasGoogle = (user: User) =>
  user.providerData.some((p) => p.providerId === GoogleAuthProvider.PROVIDER_ID);

export type ConnectGoogleResult =
  | { status: "connected"; email: string | null }
  | { status: "cancelled" }
  | { status: "error"; message: string };

/**
 * From My Profile: connect a Google account to the logged-in account, so it
 * can be opened with either. The password keeps working.
 */
export const connectGoogle = async (user: User): Promise<ConnectGoogleResult> => {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  try {
    const result = await linkWithPopup(user, provider);
    const google = result.user.providerData.find(
      (p) => p.providerId === GoogleAuthProvider.PROVIDER_ID,
    );
    return { status: "connected", email: google?.email ?? null };
  } catch (error) {
    const code = getErrorCode(error);
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      return { status: "cancelled" };
    }
    if (code === "auth/credential-already-in-use") {
      return {
        status: "error",
        message: "Denne Google-kontoen hører allerede til en annen Kanoncon-konto.",
      };
    }
    if (code === "auth/provider-already-linked") {
      return { status: "connected", email: null };
    }
    if (code === "auth/popup-blocked") {
      return {
        status: "error",
        message: "Nettleseren blokkerte Google-vinduet. Tillat popup-vinduer og prøv igjen.",
      };
    }
    console.error(error);
    return { status: "error", message: "Kunne ikke koble til Google. Prøv igjen." };
  }
};

/** Attach Google to the account the person just signed in to with a password */
export const linkGoogle = async (user: User, credential: AuthCredential) => {
  try {
    await linkWithCredential(user, credential);
    return true;
  } catch (error) {
    console.error("Could not link Google to account:", error);
    return false;
  }
};
