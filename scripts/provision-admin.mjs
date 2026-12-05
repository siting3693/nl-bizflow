/**
 * Trusted administrative provisioning script (Node, run outside the app):
 *
 *   node scripts/provision-admin.mjs <admin-email>
 *
 * Requires GOOGLE_APPLICATION_CREDENTIALS (or FIREBASE_SERVICE_ACCOUNT_JSON)
 * pointing at a service account with Firebase Admin privileges, and
 * FIREBASE_PROJECT_ID set.
 *
 * Grants the `platform_admin` custom claim to the given project-level user.
 * There is no public registration path for administrators; accounts are
 * created in the Firebase console (or via owner registration) and promoted
 * with this script only.
 */

import * as admin from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const email = process.argv[2];
if (!email) {
  console.error("Usage: node scripts/provision-admin.mjs <admin-email>");
  process.exit(1);
}

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const projectId = process.env.FIREBASE_PROJECT_ID;
if (!serviceAccountJson || !projectId) {
  console.error(
    "Set FIREBASE_SERVICE_ACCOUNT_JSON (single-line JSON service account) and FIREBASE_PROJECT_ID."
  );
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(serviceAccountJson)),
  projectId,
});

try {
  const user = await getAuth().getUserByEmail(email);
  await getAuth().setCustomUserClaims(user.uid, {
    ...user.customClaims,
    platform_admin: true,
  });
  console.log(`platform_admin claim granted to ${email} (${user.uid}).`);
  console.log("Note: the user must sign out and in again to refresh their token claims.");
} catch (error) {
  console.error("Provisioning failed:", error.message);
  process.exit(1);
}
