import "server-only";
import { cookies } from "next/headers";
import {
  getProjectAuth,
  getTenantAuth,
  FirebaseAdminConfigError,
  type DecodedIdentity,
} from "@/lib/firebase/admin";

/**
 * Session handling: the client exchanges its Firebase ID token for a Firebase
 * session cookie via POST /api/auth/session. Session cookies are valid for up
 * to 14 days (unlike 1-hour ID tokens) and are re-verified server-side on
 * every protected request (checkRevoked=true), so revoked/expired sessions
 * fail safely.
 *
 * Cookie names distinguish project-level (owner/admin) sessions from
 * tenant-scoped customer sessions, so switching businesses can never leak
 * one business's auth state into another.
 */

const OWNER_SESSION_COOKIE = "nlbf_owner_session";
const CUSTOMER_SESSION_COOKIE_PREFIX = "nlbf_customer_";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14; // 14 days (Firebase session-cookie maximum)

/**
 * Tenant-scoped cookie name. The tenant ID is scoped into the name so each
 * business's customer session is a physically separate cookie. Tenant IDs are
 * Firebase-generated opaque identifiers (not secrets, not user-supplied).
 */
export function customerSessionCookieName(tenantId: string): string {
  return `${CUSTOMER_SESSION_COOKIE_PREFIX}${tenantId}`;
}

export interface SessionClaims {
  /** "project" for owner/admin tokens, the tenant ID for customer tokens. */
  scope: string;
  identity: DecodedIdentity;
}

/**
 * Verify a Firebase session cookie. The unverified `firebase.tenant` claim in
 * the cookie payload selects WHICH Auth instance verifies it; verification
 * (signature + revocation) is always performed by Firebase. The claim is
 * re-checked against the verified result — it is a routing hint, not trust.
 */
export async function verifySessionCookieScoped(
  sessionCookie: string
): Promise<SessionClaims | null> {
  // Read the unverified payload only to select the verifying Auth instance.
  const parts = sessionCookie.split(".");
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

  try {
    const decoded = claimedTenant
      ? await getTenantAuth(claimedTenant).verifySessionCookie(sessionCookie, true)
      : await getProjectAuth().verifySessionCookie(sessionCookie, true);

    const tenantId = decoded.firebase?.tenant ?? null;
    if ((claimedTenant ?? null) !== tenantId) return null; // tampered claim

    return {
      scope: tenantId ?? "project",
      identity: { uid: decoded.uid, email: decoded.email ?? null, tenantId },
    };
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError) throw error;
    // Expired, revoked or invalid session → treat as signed out.
    return null;
  }
}

/** Minimal cookie-reading interface; lets callers inject a cookie source. */
export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/**
 * Core verification: read the session cookie for a scope via the given cookie
 * source and verify it. Exported so request-scoped contexts (RSC/route
 * handlers) and tests can share identical logic.
 */
export async function getSessionFrom(
  scope: string,
  cookieSource: CookieReader
): Promise<SessionClaims | null> {
  const name =
    scope === "project" ? OWNER_SESSION_COOKIE : customerSessionCookieName(scope);
  const raw = cookieSource.get(name)?.value;
  if (!raw) return null;
  return verifySessionCookieScoped(raw);
}

/** Read and verify the session cookie for a scope. Returns null when absent/invalid. */
export async function getSession(scope: string): Promise<SessionClaims | null> {
  const cookieStore = await cookies();
  return getSessionFrom(scope, cookieStore);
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
