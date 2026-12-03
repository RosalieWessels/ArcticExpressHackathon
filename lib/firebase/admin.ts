import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

// Server-only Firebase access. Credentials come from either
// FIREBASE_SERVICE_ACCOUNT_FILE (path to the downloaded JSON key) or the three
// FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY variables.
function serviceAccount(): ServiceAccount {
  const file = process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
  if (file) {
    const json = JSON.parse(readFileSync(resolve(file), "utf8"));
    return { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
  }
  const { FIREBASE_PROJECT_ID: projectId, FIREBASE_CLIENT_EMAIL: clientEmail, FIREBASE_PRIVATE_KEY: key } = process.env;
  if (!projectId || !clientEmail || !key) {
    throw new Error("Set FIREBASE_SERVICE_ACCOUNT_FILE or the FIREBASE_* admin variables in .env.local.");
  }
  return { projectId, clientEmail, privateKey: key.replace(/\\n/g, "\n") };
}

export function adminApp(): App {
  const existing = getApps().find((app) => app.name === "creator-studio-admin");
  if (existing) return existing;
  const account = serviceAccount();
  const bucket = process.env.FIREBASE_STORAGE_BUCKET || `${account.projectId}.firebasestorage.app`;
  return initializeApp({ credential: cert(account), projectId: account.projectId, storageBucket: bucket }, "creator-studio-admin");
}

export const adminAuth = () => getAuth(adminApp());
export const firestore = () => getFirestore(adminApp());
export const bucket = () => getStorage(adminApp()).bucket();
