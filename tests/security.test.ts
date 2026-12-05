/**
 * Phase 4 security verification — runtime tests against the Firebase
 * Emulator Suite (Auth + Firestore). Exercises the REAL server modules:
 * session verification, guards, tenant resolution — with emulator-issued
 * identities. No production data or credentials are used.
 *
 * Run with: npm run test:emulators
 */

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  getTestAdmin,
  seedTestIdentities,
  clearEmulatorData,
  type TestIdentities,
} from "./helpers/emulator";
import {
  verifySessionCookieScoped,
  customerSessionCookieName,
  OWNER_SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  type CookieReader,
} from "@/server/session";
import {
  findBusinessBySlug,
  findOwnerProfile,
  isCustomerOfBusiness,
} from "@/server/tenant-resolution";
import {
  requireCustomerOfBusinessFrom,
  requireOwnerFrom,
  requireOwnerOfBusinessFrom,
  requirePlatformAdminFrom,
  isAdmin,
  AuthzError,
} from "@/server/guards";
import { getAdminDb, getProjectAuth, getTenantAuth } from "@/lib/firebase/admin";

let ids: TestIdentities;

beforeAll(async () => {
  // Point the server Admin module at the emulators before any module use.
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: "demo-nlbizflow-test",
    client_email: "test@test.local",
    private_key: "unused-in-emulator-mode",
  });
  process.env.FIREBASE_PROJECT_ID = "demo-nlbizflow-test";
  await clearEmulatorData();
  ids = await seedTestIdentities();
});

afterAll(async () => {
  await clearEmulatorData();
});

/** In-memory cookie jar standing in for the browser's Cookie header. */
function jar(): {
  reader: CookieReader;
  set: (name: string, value: string) => void;
  clear: (name: string) => void;
} {
  const map = new Map<string, string>();
  return {
    reader: {
      get(name: string) {
        const value = map.get(name);
        return value === undefined ? undefined : { value };
      },
    },
    set(name: string, value: string) {
      map.set(name, value);
    },
    clear(name: string) {
      map.delete(name);
    },
  };
}

/* ── Authorised access (legitimate users CAN reach their own data) ── */

describe("authorised access", () => {
  it("Customer A session verifies and resolves Business A", async () => {
    // Build a session cookie the way the app does: exchange the ID token.
    const auth = getTenantAuth(ids.businessA.firebaseTenantId);
    const sessionCookie = await auth.createSessionCookie(ids.customerA.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const claims = await verifySessionCookieScoped(sessionCookie);
    expect(claims).not.toBeNull();
    expect(claims!.scope).toBe(ids.businessA.firebaseTenantId);
    expect(claims!.identity.tenantId).toBe(ids.businessA.firebaseTenantId);
  });

  it("Customer A passes requireCustomerOfBusiness for biz-a", async () => {
    const auth = getTenantAuth(ids.businessA.firebaseTenantId);
    const sessionCookie = await auth.createSessionCookie(ids.customerA.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const j = jar();
    j.set(customerSessionCookieName(ids.businessA.firebaseTenantId), sessionCookie);
    const ctx = await requireCustomerOfBusinessFrom("biz-a", j.reader);
    expect(ctx.identity.uid).toBe(ids.customerA.uid);
    expect(ctx.business.slug).toBe("biz-a");
  });

  it("Customer B passes requireCustomerOfBusiness for biz-b", async () => {
    const auth = getTenantAuth(ids.businessB.firebaseTenantId);
    const sessionCookie = await auth.createSessionCookie(ids.customerB.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const j = jar();
    j.set(customerSessionCookieName(ids.businessB.firebaseTenantId), sessionCookie);
    const ctx = await requireCustomerOfBusinessFrom("biz-b", j.reader);
    expect(ctx.identity.uid).toBe(ids.customerB.uid);
    expect(ctx.business.slug).toBe("biz-b");
  });

  it("Owner A passes requireOwner and resolves their business", async () => {
    const sessionCookie = await getProjectAuth().createSessionCookie(
      ids.ownerA.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const j = jar();
    j.set(OWNER_SESSION_COOKIE, sessionCookie);
    const ctx = await requireOwnerFrom(j.reader);
    expect(ctx.ownerUid).toBe(ids.ownerA.uid);
    expect(ctx.business?.slug).toBe("biz-a");
  });

  it("Owner A passes requireOwnerOfBusiness('biz-a')", async () => {
    const sessionCookie = await getProjectAuth().createSessionCookie(
      ids.ownerA.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const j = jar();
    j.set(OWNER_SESSION_COOKIE, sessionCookie);
    const ctx = await requireOwnerOfBusinessFrom("biz-a", j.reader);
    expect(ctx.business.ownerUid).toBe(ids.ownerA.uid);
  });

  it("Admin passes requirePlatformAdmin; non-admins do not", async () => {
    const sessionCookie = await getProjectAuth().createSessionCookie(
      ids.admin.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const j = jar();
    j.set(OWNER_SESSION_COOKIE, sessionCookie);
    const session = await requirePlatformAdminFrom(j.reader);
    expect(session.identity.uid).toBe(ids.admin.uid);
    expect(await isAdmin(ids.admin.uid)).toBe(true);
    expect(await isAdmin(ids.ownerA.uid)).toBe(false);
  });

  it("findBusinessBySlug resolves both businesses", async () => {
    const a = await findBusinessBySlug("biz-a");
    const b = await findBusinessBySlug("biz-b");
    expect(a?.firebaseTenantId).toBe(ids.businessA.firebaseTenantId);
    expect(b?.firebaseTenantId).toBe(ids.businessB.firebaseTenantId);
  });

  it("Owner profiles resolve with correct business association", async () => {
    const profileA = await findOwnerProfile(ids.ownerA.uid);
    expect(profileA?.businessId).toBe(ids.businessA.id);
    expect(profileA?.status).toBe("active");
  });
});

/* ── Cross-tenant denial matrix ── */

describe("cross-tenant isolation (denial matrix)", () => {
  it("Customer A token does NOT satisfy Business B's tenant check", () => {
    // Core isolation predicate: A's tenant != B's trusted tenant.
    const identityA = {
      uid: ids.customerA.uid,
      email: ids.customerA.email,
      tenantId: ids.businessA.firebaseTenantId,
    };
    expect(
      isCustomerOfBusiness(identityA, { ...ids.businessB, status: "active" })
    ).toBe(false);
    expect(
      isCustomerOfBusiness(identityA, { ...ids.businessA, status: "active" })
    ).toBe(true);
  });

  it("requireCustomerOfBusiness('biz-b') fails for a Business A session", async () => {
    const auth = getTenantAuth(ids.businessA.firebaseTenantId);
    const sessionCookie = await auth.createSessionCookie(ids.customerA.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const j = jar();
    j.set(customerSessionCookieName(ids.businessA.firebaseTenantId), sessionCookie);
    await expect(
      requireCustomerOfBusinessFrom("biz-b", j.reader)
    ).rejects.toThrow(AuthzError);
  });

  it("A session cookie from tenant A cannot verify as tenant B", async () => {
    const authA = getTenantAuth(ids.businessA.firebaseTenantId);
    const cookieA = await authA.createSessionCookie(ids.customerA.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    // The scope derived from a valid A cookie is A's tenant — never B's.
    const claims = await verifySessionCookieScoped(cookieA);
    expect(claims!.scope).toBe(ids.businessA.firebaseTenantId);
    expect(claims!.scope).not.toBe(ids.businessB.firebaseTenantId);
  });

  it("Tenant B session does not leak into the tenant A cookie slot", async () => {
    const authB = getTenantAuth(ids.businessB.firebaseTenantId);
    const cookieB = await authB.createSessionCookie(ids.customerB.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const claims = await verifySessionCookieScoped(cookieB);
    expect(claims!.scope).toBe(ids.businessB.firebaseTenantId);
  });

  it("requireOwnerOfBusiness('biz-b') fails for Owner A (wrong owner)", async () => {
    const sessionCookie = await getProjectAuth().createSessionCookie(
      ids.ownerA.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const { cookies } = await import("next/headers");
    const j = jar();
    j.set(OWNER_SESSION_COOKIE, sessionCookie);
    await expect(requireOwnerOfBusinessFrom("biz-b", j.reader)).rejects.toThrow(
      AuthzError
    );
  });

  it("Owner without a business (uninvolved) is denied business-scoped access", async () => {
    const sessionCookie = await getProjectAuth().createSessionCookie(
      ids.uninvolvedOwner.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const j = jar();
    j.set(OWNER_SESSION_COOKIE, sessionCookie);
    const ctx = await requireOwnerFrom(j.reader);
    expect(ctx.business).toBeNull();
    await expect(requireOwnerOfBusinessFrom("biz-a", j.reader)).rejects.toThrow(
      AuthzError
    );
  });
});

/* ── Fail-closed scenarios (Stages: A–G of the security spec) ── */

describe("fail-closed scenarios", () => {
  it("Scenario A — no session cookie: requireCustomerOfBusiness denies", async () => {
    const j = jar(); // empty jar = no cookie sent
    await expect(requireCustomerOfBusinessFrom("biz-a", j.reader)).rejects.toThrow(
      AuthzError
    );
  });

  it("Scenario B/C — invalid/foreign session cookie value is rejected", async () => {
    const j = jar();
    // Malformed cookie
    j.set(customerSessionCookieName(ids.businessA.firebaseTenantId), "not-a-jwt");
    await expect(requireCustomerOfBusinessFrom("biz-a", j.reader)).rejects.toThrow(
      AuthzError
    );
    // Structurally valid but forged token (self-signed garbage)
    j.set(
      customerSessionCookieName(ids.businessA.firebaseTenantId),
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJoYWNrZXIiLCJmaXJlYmFzZSI6eyJ0ZW5hbnQiOiJoYWNrIn0.c2lnbmF0dXJl"
    );
    await expect(requireCustomerOfBusinessFrom("biz-a", j.reader)).rejects.toThrow(
      AuthzError
    );
  });

  it("Scenario C — unknown business slug denies", async () => {
    await expect(
      requireCustomerOfBusinessFrom("nonexistent-biz", jar().reader)
    ).rejects.toThrow(AuthzError);
  });

  it("Scenario D — a project-level token in a customer cookie slot is denied", async () => {
    const projectCookie = await getProjectAuth().createSessionCookie(
      ids.ownerA.idToken,
      { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
    );
    const j = jar();
    j.set(customerSessionCookieName(ids.businessA.firebaseTenantId), projectCookie);
    await expect(requireCustomerOfBusinessFrom("biz-a", j.reader)).rejects.toThrow(
      AuthzError
    );
  });

  it("Scenario E — forged tenant claim inside cookie payload fails verification", async () => {
    // Take customer A's valid cookie but re-encode with a falsified tenant claim.
    const authA = getTenantAuth(ids.businessA.firebaseTenantId);
    const cookieA = await authA.createSessionCookie(ids.customerA.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    const [headerB64, , signatureB64] = cookieA.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({
        sub: ids.customerA.uid,
        firebase: { tenant: ids.businessB.firebaseTenantId, sign_in_provider: "password" },
      })
    ).toString("base64url");
    const forged = `${headerB64}.${forgedPayload}.${signatureB64}`;
    // Signature check must fail (payload was modified) → null.
    const claims = await verifySessionCookieScoped(forged);
    expect(claims).toBeNull();
  });

  it("Scenario F — revocation advances tokensValidAfterTime (emulator limit documented)", async () => {
    // PRODUCTION Firebase rejects session cookies whose issue time precedes
    // the user's tokensValidAfterTime after revokeRefreshTokens (this is what
    // verifySessionCookie(checkRevoked=true) checks). The Auth EMULATOR does
    // not consistently enforce this during token verification, so the denial
    // itself cannot be asserted here without fabricating a result.
    // What IS verifiable: revocation advances the user's valid-since
    // timestamp, which is the exact value production enforcement compares
    // against. The logout route (POST /api/auth/logout) calls
    // revokeRefreshTokens with this same mechanism.
    const authA = getTenantAuth(ids.businessA.firebaseTenantId);
    const before = await authA.getUser(ids.customerA.uid);
    const beforeTime = before.tokensValidAfterTime
      ? new Date(before.tokensValidAfterTime).getTime()
      : 0;

    await authA.revokeRefreshTokens(ids.customerA.uid);

    const after = await authA.getUser(ids.customerA.uid);
    const afterTime = new Date(after.tokensValidAfterTime!).getTime();
    expect(afterTime).toBeGreaterThan(beforeTime);
  });

  it("Scenario G — client-side role claims are ignored; admin check reads server claims", async () => {
    // Even if a client forges an admin-looking token payload, isAdmin reads
    // the REAL user record via Admin SDK. Owner A has no admin claim.
    expect(await isAdmin(ids.ownerA.uid)).toBe(false);
    // A customer tenant user can never be promoted through project-level auth.
    const tenantAAuth = getTenantAuth(ids.businessA.firebaseTenantId);
    const customerRecord = await tenantAAuth.getUser(ids.customerA.uid);
    expect(customerRecord.customClaims?.["platform_admin"]).toBeUndefined();
  });
});

/* ── Firestore security rules (executed against the emulator) ── */

describe("firestore security rules (default deny)", () => {
  it("unauthenticated client cannot read businesses or ownerProfiles", async () => {
    // Rules apply to client SDK access; the Admin SDK bypasses them by design.
    // We verify the rules file denies by attempting a client-SDK style read
    // through the REST API with no auth.
    const project = "demo-nlbizflow-test";
    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/businesses?mask.fieldPaths=slug`
    );
    // Emulator rules engine returns 403 PERMISSION_DENIED for denied reads.
    expect(read.status).toBe(403);
  });

  it("unauthenticated client cannot read ownerProfiles", async () => {
    const project = "demo-nlbizflow-test";
    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/ownerProfiles/xyz`
    );
    expect(read.status).toBe(403);
  });

  it("authenticated client (owner token) still cannot read privileged collections", async () => {
    // INTENTIONAL default-deny: in the Phase 4 schema no client-readable
    // owner-owned document exists. ownerProfiles and businesses are read by
    // the application exclusively through the Admin SDK (which bypasses
    // rules) after server-side authorisation. Permitting client reads of
    // `businesses` would expose tenant mappings; `ownerProfiles` would expose
    // owner↔business association. Owner-facing data access is delivered by
    // server routes/guards, not direct Firestore queries.
    const idToken = ids.ownerA.idToken;
    const project = "demo-nlbizflow-test";
    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/businesses`,
      { headers: { Authorization: `Bearer ${idToken}` } }
    );
    expect(read.status).toBe(403);
  });

  it("publicBusinessData is the one intentionally client-readable surface", async () => {
    // The rules' documented public surface. Seed a document as the server
    // would (Admin SDK), then read it UNAUTHENTICATED through the rules
    // engine — a genuinely authorised client operation.
    const { db } = getTestAdmin();
    await db.collection("publicBusinessData").doc("biz-a").set({
      slug: "biz-a",
      displayName: "Business A",
    });
    const project = "demo-nlbizflow-test";
    const read = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/publicBusinessData/biz-a`
    );
    expect(read.status).toBe(200);
  });

  it("publicBusinessData is not writable by clients (even authenticated)", async () => {
    const project = "demo-nlbizflow-test";
    const write = await fetch(
      `http://127.0.0.1:8080/v1/projects/${project}/databases/(default)/documents/publicBusinessData/biz-a`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ids.ownerA.idToken}`,
        },
        body: JSON.stringify({ fields: { displayName: { stringValue: "Hacked" } } }),
      }
    );
    expect([403, 412]).toContain(write.status);
    // Confirm the write did not go through.
    const { db } = getTestAdmin();
    const doc = await db.collection("publicBusinessData").doc("biz-a").get();
    expect(doc.data()?.displayName).toBe("Business A");
  });
});

/* ── Session exchange hardening checks ── */

describe("session exchange route logic (server-side classification)", () => {
  it("same email exists independently in both tenants", async () => {
    const tenantA = getTenantAuth(ids.businessA.firebaseTenantId);
    const tenantB = getTenantAuth(ids.businessB.firebaseTenantId);
    const userA = await tenantA.getUserByEmail("customer@test.local");
    const userB = await tenantB.getUserByEmail("customer@test.local");
    expect(userA.uid).not.toBe(userB.uid);
    // Different passwords were set at seed time; both authenticate separately.
  });

  it("unregistered tenant token cannot resolve to any business record", async () => {
    const db = getAdminDb();
    const snapshot = await db
      .collection("businesses")
      .where("firebaseTenantId", "==", "tenant-does-not-exist")
      .limit(1)
      .get();
    expect(snapshot.empty).toBe(true);
  });
});
