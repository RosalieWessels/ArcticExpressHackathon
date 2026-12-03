"use client";

import { getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";

/** True when the backend expects Firebase sign-in (AUTH_MODE=firebase on the server). */
export const firebaseAuthEnabled = process.env.NEXT_PUBLIC_AUTH_MODE === "firebase";

export function getFirebaseApp() {
  const existing = getApps().find((app) => app.name === "[DEFAULT]");
  if (existing) return existing;

  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };

  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error("Set the Firebase web configuration in .env.local before initializing Firebase.");
  }

  return initializeApp(config);
}

export const firebaseAuth = () => getAuth(getFirebaseApp());

/** The signed-in user's ID token for `Authorization: Bearer`, or undefined in demo mode. */
export async function idToken() {
  if (!firebaseAuthEnabled) return undefined;
  const auth = firebaseAuth();
  await auth.authStateReady();
  return auth.currentUser?.getIdToken();
}
