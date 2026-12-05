/**
 * SERVER-ONLY Firebase Admin entry point.
 *
 * SECURITY BOUNDARY: never import from client components or any module that
 * reaches the browser bundle. The `server-only` package makes accidental
 * client imports a build-time error.
 */

import "server-only";
import { initializeApp, cert, getApps, type App, type Credential } from "firebase-admin/app";
import { getAuth, type Auth, type TenantAwareAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

let adminApp: App | null = null;

/** Thrown when Admin credentials are missing/invalid — a setup problem, not a user error. */
export class FirebaseAdminConfigError extends Error {}

export function isAdminConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON && process.env.FIREBASE_PROJECT_ID
  );
}

/** Lazily initialise the Admin SDK exactly once per server process. */
function getAdminApp(): App {
  if (adminApp) return adminApp;
  if (getApps().length > 0) {
    adminApp = getApps()[0];
    return adminApp;
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (!serviceAccountJson || !projectId) {
    throw new FirebaseAdminConfigError(
      "Firebase Admin is not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON and FIREBASE_PROJECT_ID."
    );
  }

  let credentials: Credential;
  try {
    credentials = cert(JSON.parse(serviceAccountJson));
  } catch {
    throw new FirebaseAdminConfigError(
      "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON."
    );
  }

  adminApp = initializeApp({ credential: credentials, projectId });
  return adminApp;
}

/* ── Auth (project-level + tenant-aware) ─────────────────────── */

export function getProjectAuth(): Auth {
  return getAuth(getAdminApp());
}

/** Auth scoped to a specific Identity Platform tenant. */
export function getTenantAuth(tenantId: string): TenantAwareAuth {
  return getAuth(getAdminApp()).tenantManager().authForTenant(tenantId);
}

/* ── Firestore ───────────────────────────────────────────────── */

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

/* ── Shared types ────────────────────────────────────────────── */

export interface DecodedIdentity {
  uid: string;
  email: string | null;
  /** Identity Platform tenant ID; null/absent for project-level users. */
  tenantId: string | null;
}
