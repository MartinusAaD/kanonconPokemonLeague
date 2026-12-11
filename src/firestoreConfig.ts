// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics, logEvent } from "firebase/analytics";
import type { EventParams } from "firebase/analytics";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";
import { getAuth } from "firebase/auth";
import { getStorage } from "firebase/storage";
import { getFunctions } from "firebase/functions";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Cache Firestore data on the device so returning visitors see events instantly,
// even if the network connection stalls. Browsers that block IndexedDB (private mode,
// some in-app browsers) fall back to the regular in-memory cache.
const createDatabase = () => {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch (error) {
    console.warn("Firestore offline cache unavailable, using memory cache:", error);
    return getFirestore(app);
  }
};

export const database = createDatabase();
export const auth = getAuth(app);
export const storage = getStorage(app);
// Must match the region in functions/index.js
export const functions = getFunctions(app, "europe-west1");
const analytics = getAnalytics(app);

/**
 * Log a usage event to Google Analytics (viewable in the Firebase console).
 * Never throws — analytics is often blocked by ad blockers.
 */
export const trackEvent = (name: string, params?: EventParams) => {
  try {
    logEvent(analytics, name, params);
  } catch {
    /* analytics unavailable — ignore */
  }
};
