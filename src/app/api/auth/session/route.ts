import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import {
  getProjectAuth,
  getTenantAuth,
} from "@/lib/firebase/admin";
import { sessionCookieOptions, SESSION_MAX_AGE_SECONDS, customerSessionCookieName, OWNER_SESSION_COOKIE } from "@/server/session";
import { findBusinessBySlug, findOwnerProfile } from "@/server/tenant-resolution";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody } from "@/server/request-validation";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/types/firestore";

/**
 * POST /api/auth/session
 *
 * Exchanges a freshly obtained Firebase ID token for an httpOnly Firebase
 * session cookie (valid up to 14 days, unlike 1-hour ID tokens). The token's
 * scope decides the cookie:
 *  - project-level token → owner/admin cookie (after verifying an active
 *    owner profile exists, OR the caller carries the platform_admin claim);
 *  - tenant token → customer cookie bound to that exact tenant (after
 *    verifying the tenant belongs to an active business).
 *
 * A `scopeHint` (slug) may be provided for customer tokens; it is validated
 * against the token's own tenant claim — never trusted on its own.
 *
 * Email verification: sessions are only issued to accounts whose email is
 * verified, except for Google-signed-in accounts (email verified by Google).
 */

const bodySchema = z.object({
  idToken: z.string().min(10),
  scopeHint: z.string().trim().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    const cookieStore = await cookies();

    // Read the unverified tenant claim to pick the verifying Auth instance;
    // the claim is re-checked after verification and grants nothing itself.
    const parts = body.idToken.split(".");
    if (parts.length !== 3) return jsonError("Invalid request.", 400);
    let claimedTenant: string | null = null;
    try {
      const payload = JSON.parse(
        Buffer.from(parts[1], "base64url").toString("utf8")
      ) as { firebase?: { tenant?: string } };
      claimedTenant = payload.firebase?.tenant ?? null;
    } catch {
      return jsonError("Invalid request.", 400);
    }

    const decoded = claimedTenant
      ? await getTenantAuth(claimedTenant).verifyIdToken(body.idToken, true)
      : await getProjectAuth().verifyIdToken(body.idToken, true);

    const verifiedTenant = decoded.firebase?.tenant ?? null;
    if ((claimedTenant ?? null) !== verifiedTenant) {
      return jsonError("Invalid request.", 400);
    }

    // Session issuance requires a verified email. Google sign-ins carry
    // firebase.sign_in_provider === "google.com" with Google-verified email;
    // unverified email/password accounts fail closed.
    const signInProvider = decoded.firebase?.sign_in_provider ?? "password";
    const emailVerifiedByProvider = signInProvider === "google.com";
    if (!decoded.email_verified && !emailVerifiedByProvider) {
      return jsonError(
        "Please verify your email address before signing in. Check your inbox for the verification link.",
        403
      );
    }

    if (verifiedTenant) {
      // ── Customer token: tenant must belong to an active business record. ──
      const db = getAdminDb();
      const tenantBusiness = await db
        .collection(COLLECTIONS.businesses)
        .where("firebaseTenantId", "==", verifiedTenant)
        .limit(1)
        .get();

      if (tenantBusiness.empty) {
        return jsonError("This business is not available.", 404);
      }
      const business = tenantBusiness.docs[0].data();
      if (business.status !== "active") {
        return jsonError("This business is not available.", 404);
      }
      // Optional cross-check: the slug hint must map to the same tenant.
      if (body.scopeHint) {
        const resolved = await findBusinessBySlug(
          body.scopeHint.trim().toLowerCase()
        );
        if (resolved && resolved.firebaseTenantId !== verifiedTenant) {
          return jsonError("This account belongs to a different business.", 403);
        }
      }

      const sessionCookie = await getTenantAuth(verifiedTenant).createSessionCookie(
        body.idToken,
        { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 }
      );
      cookieStore.set(
        customerSessionCookieName(verifiedTenant),
        sessionCookie,
        sessionCookieOptions()
      );
      return jsonOk({ scope: "customer" });
    }

    // ── Project-level token: owner profile or platform admin claim. ──
    const uid = decoded.uid;
    let isPlatformAdmin = false;
    try {
      const user = await getProjectAuth().getUser(uid);
      isPlatformAdmin = user.customClaims?.["platform_admin"] === true;
    } catch {
      return jsonError("Account not found.", 401);
    }

    if (!isPlatformAdmin) {
      const profile = await findOwnerProfile(uid);
      if (!profile || profile.status !== "active") {
        return jsonError("This account is not set up as a business owner.", 403);
      }
    }

    const sessionCookie = await getProjectAuth().createSessionCookie(body.idToken, {
      expiresIn: SESSION_MAX_AGE_SECONDS * 1000,
    });
    cookieStore.set(OWNER_SESSION_COOKIE, sessionCookie, sessionCookieOptions());
    return jsonOk({ scope: isPlatformAdmin ? "platform_admin" : "owner" });
  } catch (error) {
    return handleAuthError(error, "session");
  }
}
