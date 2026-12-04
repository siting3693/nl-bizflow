/**
 * SERVER-ONLY Firebase Admin configuration.
 *
 * SECURITY BOUNDARY: never import this module from client components,
 * route handlers that run in the browser context, or any file under src/app
 * that is not a server component / server action / route handler.
 *
 * The service account credentials are read from the environment
 * (FIREBASE_SERVICE_ACCOUNT_JSON, a single-line JSON blob) so that no
 * secret file is ever committed to source control.
 *
 * No firebase-admin dependency is installed in Phase 1. This module defines
 * the access pattern and guard so later phases can add the SDK and a lazy
 * initialiser here without restructuring the project.
 */

function assertServerOnly(): void {
  if (typeof window !== "undefined") {
    throw new Error(
      "src/lib/firebase/admin.ts must never be imported in client-side code. " +
        "Firebase Admin credentials are server-only."
    );
  }
}

/** Raw, single-line JSON service account credential from the environment. */
export function getFirebaseServiceAccountJson(): string | null {
  assertServerOnly();
  return process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? null;
}

/**
 * Identity Platform multi-tenancy: business-specific customer auth happens
 * inside a tenant, while business owners and platform admins use project-level auth.
 */
export const FIREBASE_TENANT_ID_ENV = "FIREBASE_TENANT_ID";
