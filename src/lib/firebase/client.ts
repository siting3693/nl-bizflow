/**
 * Browser-safe Firebase client initialisation.
 *
 * SECURITY: only web config (public identifiers) lives here. Server-only
 * Admin credentials must never pass through this module.
 *
 * One global Firebase Auth project for all users (customers via Google,
 * owners via email/password or Google, admins via project-level auth).
 * There is no Identity Platform multi-tenancy and no auth.tenantId usage.
 */

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseClientConfig(): FirebaseClientConfig {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
}

export function isFirebaseClientConfigured(): boolean {
  const config = getFirebaseClientConfig();
  return Boolean(config.apiKey && config.projectId && config.authDomain);
}

function getClientApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(getFirebaseClientConfig());
}

/** The single global Auth instance shared by customers, owners and admins. */
export function getProjectAuth(): Auth {
  return getAuth(getClientApp());
}
