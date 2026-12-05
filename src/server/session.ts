import "server-only";
import { cookies } from "next/headers";
import { getProjectAuth, getTenantAuth, type DecodedIdentity } from "@/lib/firebase/admin";
import { FirebaseAdminConfigError } from "@/lib/firebase/admin";

/**
 * Session handling: the client exchanges its Firebase ID token for an
 * httpOnly session cookie via POST /api/auth/session. Every protected server
 * operation re-verifies the token against Firebase Admin (checkRevoked=true),
 * so revoked/expired sessions fail safely.
 *
 * Cookie names distinguish project-level (owner/admin) sessions from
 * tenant-scoped customer sessions, so switching businesses can never leak
 * one business's auth state into another.
 */

const OWNER_SESSION_COOKIE = "nlbf_owner_session";
const CUSTOMER_SESSION_COOKIE_PREFIX = "nlbf_customer_";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days

export function customerSessionCookieName(tenantId: string): string {
  // Tenant ID is hashed into the name; raw IDs are safe but hashing avoids
  // leaking tenant identifiers through cookie headers.
  let hash = 0;
  for (let i = 0; i < tenantId.length; i += 1) {
    hash = (hash * 31 + tenantId.charCodeAt(i)) >>> 0;
  }
  return `${CUSTOMER_SESSION_COOKIE_PREFIX}${hash.toString(36)}`;
}

export interface SessionClaims {
  /** "project" for owner/admin tokens, the tenant ID for customer tokens. */
  scope: string;
  identity: DecodedIdentity;
  isAdmin: boolean;
}

/**
 * Select the verifying Auth instance from the token's unverified `firebase.tenant`
 * claim, then fully verify (signature + revocation) against that tenant. The
 * unverified claim only chooses WHICH key set verifies the token; it grants
 * nothing by itself.
 */
async function decodeToken(idToken: string): Promise<DecodedIdentity | null> {
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  let claimedTenant: string | null = null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8")
    ) as { firebase?: { tenant?: string }; tenant?: string };
    claimedTenant = payload.firebase?.tenant ?? payload.tenant ?? null;
  } catch {
    return null;
  }

  const decoded = claimedTenant
    ? await getTenantAuth(claimedTenant).verifyIdToken(idToken, true)
    : await getProjectAuth().verifyIdToken(idToken, true);

  const tenantId = decoded.firebase?.tenant ?? decoded.tenant ?? null;
  if (claimedTenant !== tenantId) return null; // tampered tenant claim
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    tenantId,
  };
}

/** Verify an ID token and classify it by scope. Server-side only. */
export async function verifyIdTokenScoped(idToken: string): Promise<SessionClaims> {
  const identity = await decodeToken(idToken);
  if (!identity) throw new Error("Invalid token");
  return {
    scope: identity.tenantId ?? "project",
    identity,
    isAdmin: false,
  };
}

/** Read and verify the session cookie for a scope. Returns null when absent/invalid. */
export async function getSession(scope: string): Promise<SessionClaims | null> {
  try {
    const cookieStore = await cookies();
    const name =
      scope === "project" ? OWNER_SESSION_COOKIE : customerSessionCookieName(scope);
    const raw = cookieStore.get(name)?.value;
    if (!raw) return null;
    return await verifyIdTokenScoped(raw);
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError) throw error;
    // Expired, revoked or invalid session → treat as signed out.
    return null;
  }
}

export interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
}

export function sessionCookieOptions(): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export { OWNER_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE_PREFIX };
