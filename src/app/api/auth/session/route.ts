import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { verifyIdTokenScoped, sessionCookieOptions, customerSessionCookieName } from "@/server/session";
import { findBusinessBySlug, findOwnerProfile } from "@/server/tenant-resolution";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody } from "@/server/request-validation";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/types/firestore";

/**
 * POST /api/auth/session
 *
 * Exchanges a freshly obtained Firebase ID token for an httpOnly session
 * cookie. The token's scope decides the cookie:
 *  - project-level token → owner/admin cookie (after verifying an active
 *    owner profile exists, OR the caller carries the platform_admin claim);
 *  - tenant token → customer cookie bound to that exact tenant (after
 *    verifying the tenant belongs to an active business).
 *
 * A `scopeHint` (slug) may be provided for customer tokens; it is validated
 * against the token's own tenant claim — never trusted on its own.
 */

const bodySchema = z.object({
  idToken: z.string().min(10),
  scopeHint: z.string().trim().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    const claims = await verifyIdTokenScoped(body.idToken);
    const cookieStore = await cookies();

    if (claims.identity.tenantId) {
      // ── Customer token: tenant must belong to an active business record. ──
      const db = getAdminDb();
      const tenantBusiness = await db
        .collection(COLLECTIONS.businesses)
        .where("firebaseTenantId", "==", claims.identity.tenantId)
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
        if (resolved && resolved.firebaseTenantId !== claims.identity.tenantId) {
          return jsonError("This account belongs to a different business.", 403);
        }
      }

      cookieStore.set(
        customerSessionCookieName(claims.identity.tenantId),
        body.idToken,
        sessionCookieOptions()
      );
      return jsonOk({ scope: "customer" });
    }

    // ── Project-level token: owner profile or platform admin claim. ──
    const uid = claims.identity.uid;
    let isPlatformAdmin = false;
    try {
      const { getProjectAuth } = await import("@/lib/firebase/admin");
      const user = await getProjectAuth().getUser(uid);
      isPlatformAdmin = user.customClaims?.["platform_admin"] === true;
    } catch {
      return jsonError("Account not found.", 401);
    }

    if (!isPlatformAdmin) {
      const profile = await findOwnerProfile(uid);
      if (!profile || profile.status !== "active") {
        return jsonError(
          "This account is not set up as a business owner.",
          403
        );
      }
    }

    cookieStore.set("nlbf_owner_session", body.idToken, sessionCookieOptions());
    return jsonOk({ scope: isPlatformAdmin ? "platform_admin" : "owner" });
  } catch (error) {
    return handleAuthError(error, "session");
  }
}
