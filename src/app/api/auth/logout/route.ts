import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { getProjectAuth, getTenantAuth } from "@/lib/firebase/admin";
import { getSession, customerSessionCookieName, OWNER_SESSION_COOKIE } from "@/server/session";
import { jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, z } from "@/server/request-validation";

/**
 * POST /api/auth/logout
 *
 * Scope-aware logout. The request must present the session it wants to end:
 *  - scope "project": requires a valid project session cookie; revokes the
 *    user's Firebase refresh tokens so the (already-verified-on-read) session
 *    cannot be resurrected, then clears the cookie.
 *  - scope "customer": requires a valid session cookie for THAT tenant;
 *    revokes within the tenant and clears only that tenant's cookie.
 *
 * An unauthenticated logout attempt is a no-op (nothing to revoke), which
 * avoids leaking session existence.
 */

const bodySchema = z.object({
  scope: z.enum(["project", "customer"]),
  tenantId: z.string().trim().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonOk();

    const cookieStore = await cookies();

    if (body.scope === "project") {
      const session = await getSession("project");
      if (session) {
        // Revoke refresh tokens; the session cookie itself fails on next
        // verification because checkRevoked is enabled on every read.
        try {
          await getProjectAuth().revokeRefreshTokens(session.identity.uid);
        } catch {
          // User may have been deleted concurrently; cookie clearing still applies.
        }
      }
      cookieStore.delete(OWNER_SESSION_COOKIE);
      return jsonOk();
    }

    // Customer scope: tenantId is required and the caller must hold a valid
    // session for that exact tenant — logout never acts on a foreign tenant.
    if (body.tenantId) {
      const session = await getSession(body.tenantId);
      if (session && session.scope === body.tenantId) {
        try {
          await getTenantAuth(body.tenantId).revokeRefreshTokens(session.identity.uid);
        } catch {
          // As above.
        }
      }
      cookieStore.delete(customerSessionCookieName(body.tenantId));
    }
    return jsonOk();
  } catch (error) {
    return handleAuthError(error, "logout");
  }
}
