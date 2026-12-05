/**
 * Shared emulator test harness.
 *
 * Runs entirely against the Firebase Emulator Suite (Auth :9099, Firestore
 * :8080) with a test-only project ID — no production connection is possible.
 *
 * The harness exercises the REAL server modules (session verification, guards,
 * tenant resolution) by initialising a real Firebase Admin SDK app pointed at
 * the emulators with an unverified-auth service account (emulator mode).
 */

import * as adminApp from "firebase-admin/app";
import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth, type Auth, type TenantAwareAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore, type Query, type DocumentData, type CollectionReference } from "firebase-admin/firestore";
import type { App } from "firebase-admin/app";

export const TEST_PROJECT_ID = "demo-nlbizflow-test";

let testApp: App | null = null;

export function getTestAdmin(): { auth: Auth; db: Firestore; app: App } {
  if (!testApp) {
    if (
      process.env.FIREBASE_AUTH_EMULATOR_HOST == null ||
      process.env.FIRESTORE_EMULATOR_HOST == null
    ) {
      throw new Error(
        "Emulator hosts not set — tests must run with `npm run test:emulators`."
      );
    }
    testApp = initializeApp({
      projectId: TEST_PROJECT_ID,
      // Emulator mode: credentials are never sent anywhere.
      credential: applicationDefault(),
    });
  }
  return {
    auth: getAuth(testApp),
    db: getFirestore(testApp),
    app: testApp,
  };
}

export interface TestBusiness {
  id: string;
  slug: string;
  firebaseTenantId: string;
  ownerUid: string;
}

export interface TestIdentities {
  businessA: TestBusiness;
  businessB: TestBusiness;
  customerA: { uid: string; email: string; idToken: string };
  customerB: { uid: string; email: string; idToken: string };
  ownerA: { uid: string; email: string; idToken: string };
  ownerB: { uid: string; email: string; idToken: string };
  uninvolvedOwner: { uid: string; email: string; idToken: string };
  admin: { uid: string; email: string; idToken: string };
}

const TENANT_A = "tenant-biz-a";
const TENANT_B = "tenant-biz-b";

/**
 * Provision two businesses with separate tenants and representative
 * identities, mirroring the production provisioning flow.
 */
export async function seedTestIdentities(): Promise<TestIdentities> {
  const { auth, db } = getTestAdmin();

  // ── Tenants (Auth emulator supports tenant management) ──
  const tenants = await auth.tenantManager().listTenants(10);
  let tenantAId = tenants.tenants.find((t) => t.displayName === "tenant-biz-a")?.tenantId;
  let tenantBId = tenants.tenants.find((t) => t.displayName === "tenant-biz-b")?.tenantId;
  if (!tenantAId) {
    tenantAId = (
      await auth.tenantManager().createTenant({
        displayName: "tenant-biz-a",
        emailSignInConfig: { enabled: true, passwordRequired: true },
      })
    ).tenantId;
  }
  if (!tenantBId) {
    tenantBId = (
      await auth.tenantManager().createTenant({
        displayName: "tenant-biz-b",
        emailSignInConfig: { enabled: true, passwordRequired: true },
      })
    ).tenantId;
  }

  // ── Owner (project-level) users ──
  const [ownerA, ownerB, uninvolvedOwner, adminUser] = await Promise.all([
    auth.createUser({ email: "owner-a@test.local", password: "owner-pass-123", emailVerified: true }),
    auth.createUser({ email: "owner-b@test.local", password: "owner-pass-123", emailVerified: true }),
    auth.createUser({ email: "owner-x@test.local", password: "owner-pass-123", emailVerified: true }),
    auth.createUser({ email: "admin@test.local", password: "admin-pass-123", emailVerified: true }),
  ]);
  await auth.setCustomUserClaims(adminUser.uid, { platform_admin: true });

  // ── Customer users inside their tenants (same email in BOTH tenants —
  //    a core multi-tenancy requirement) ──
  const tenantAuthA = auth.tenantManager().authForTenant(tenantAId);
  const tenantAuthB = auth.tenantManager().authForTenant(tenantBId);
  const [customerA, customerB] = await Promise.all([
    tenantAuthA.createUser({
      email: "customer@test.local",
      password: "customer-pass-123",
      emailVerified: true,
    }),
    tenantAuthB.createUser({
      email: "customer@test.local",
      password: "a-different-pass-456",
      emailVerified: true,
    }),
  ]);

  // ── Business records (trusted mapping: slug → tenant → owner) ──
  const now = Date.now();
  const [bizADoc, bizBDoc] = await Promise.all([
    db.collection("businesses").add({
      slug: "biz-a",
      firebaseTenantId: tenantAId,
      ownerUid: ownerA.uid,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
    db.collection("businesses").add({
      slug: "biz-b",
      firebaseTenantId: tenantBId,
      ownerUid: ownerB.uid,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  // ── Owner profiles ──
  await Promise.all([
    db.collection("ownerProfiles").doc(ownerA.uid).set({
      email: "owner-a@test.local",
      displayName: "Owner A",
      businessId: bizADoc.id,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
    db.collection("ownerProfiles").doc(ownerB.uid).set({
      email: "owner-b@test.local",
      displayName: "Owner B",
      businessId: bizBDoc.id,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
    db.collection("ownerProfiles").doc(uninvolvedOwner.uid).set({
      email: "owner-x@test.local",
      displayName: "Uninvolved",
      businessId: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  // ── ID tokens: sign in via the Auth emulator REST API with real
  // passwords. This is the same path production users take, and the
  // emulator correctly stamps the firebase.tenant claim for tenant-scoped
  // password sign-ins. Custom-token exchange does NOT stamp the tenant
  // claim in the emulator, so it is deliberately not used here.

  // ── Obtain real ID tokens via password sign-in through the Auth emulator. ──
  // This is the same path production users take, and the emulator correctly
  // stamps the firebase.tenant claim for tenant-scoped password sign-ins.
  // Custom-token exchange does NOT stamp the tenant claim in the emulator.
  const [idA, idB, idOA, idOB, idX, idAdm] = await Promise.all([
    passwordSignIn(tenantAId, "customer@test.local", "customer-pass-123"),
    passwordSignIn(tenantBId, "customer@test.local", "a-different-pass-456"),
    passwordSignIn(null, "owner-a@test.local", "owner-pass-123"),
    passwordSignIn(null, "owner-b@test.local", "owner-pass-123"),
    passwordSignIn(null, "owner-x@test.local", "owner-pass-123"),
    passwordSignIn(null, "admin@test.local", "admin-pass-123"),
  ]);

  return {
    businessA: { id: bizADoc.id, slug: "biz-a", firebaseTenantId: tenantAId, ownerUid: ownerA.uid },
    businessB: { id: bizBDoc.id, slug: "biz-b", firebaseTenantId: tenantBId, ownerUid: ownerB.uid },
    customerA: { uid: customerA.uid, email: "customer@test.local", idToken: idA },
    customerB: { uid: customerB.uid, email: "customer@test.local", idToken: idB },
    ownerA: { uid: ownerA.uid, email: "owner-a@test.local", idToken: idOA },
    ownerB: { uid: ownerB.uid, email: "owner-b@test.local", idToken: idOB },
    uninvolvedOwner: { uid: uninvolvedOwner.uid, email: "owner-x@test.local", idToken: idX },
    admin: { uid: adminUser.uid, email: "admin@test.local", idToken: idAdm },
  };
}

/** Sign in via the Auth emulator REST API; returns the real ID token. */
async function passwordSignIn(
  tenantId: string | null,
  email: string,
  password: string
): Promise<string> {
  const response = await fetch(
    "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key-for-emulator",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        returnSecureToken: true,
        ...(tenantId ? { tenantId } : {}),
      }),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Password sign-in failed for ${email}: ${response.status} ${await response.text()}`
    );
  }
  const data = (await response.json()) as { idToken: string };
  return data.idToken;
}

/** Wipe emulator state between test files for isolation. */
export async function clearEmulatorData(): Promise<void> {
  const { db, auth } = getTestAdmin();
  await Promise.all([
    (async () => {
      const collections = await db.listCollections();
      await Promise.all(
        collections.map((collection) => deleteCollection(db, collection.path))
      );
    })(),
    deleteAllUsers(auth),
    deleteAllTenantUsers(auth),
  ]);
}

async function deleteAllTenantUsers(auth: Auth): Promise<void> {
  const tenants = await auth.tenantManager().listTenants(100);
  for (const tenant of tenants.tenants) {
    const tenantAuth = auth.tenantManager().authForTenant(tenant.tenantId);
    await deleteAllUsers(tenantAuth);
  }
}

async function deleteAllUsers(auth: Auth | TenantAwareAuth): Promise<void> {
  let page = await auth.listUsers(500);
  while (page.users.length > 0) {
    await auth.deleteUsers(page.users.map((u) => u.uid));
    page = page.users.length === 500 ? await auth.listUsers(500, page.pageToken) : { users: [] } as never;
  }
}

async function deleteCollection(
  db: Firestore,
  path: string,
  batchSize = 100
): Promise<void> {
  const query = db.collection(path).limit(batchSize);
  return new Promise((resolve, reject) => {
    deleteQueryBatch(db, query, batchSize, resolve, reject);
  });
}

async function deleteQueryBatch(
  db: Firestore,
  query: Query,
  batchSize: number,
  resolve: () => void,
  reject: (error: Error) => void
): Promise<void> {
  try {
    const snapshot = await query.get();
    if (snapshot.size === 0) return resolve();
    const batch = db.batch();
    snapshot.docs.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    process.nextTick(() => {
      deleteQueryBatch(db, query, batchSize, resolve, reject);
    });
  } catch (error) {
    reject(error as Error);
  }
}
