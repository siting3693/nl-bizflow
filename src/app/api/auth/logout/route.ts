import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, z } from "@/server/request-validation";

/**
 * POST /api/auth/logout
 *
 * Clears session cookies. Scope-aware:
 *  - scope "project" clears the owner/admin cookie;
 *  - scope "customer" requires `tenantId` and clears only that tenant's
 *    cookie — signing out of one business never touches another.
 */

const bodySchema = z.object({
  scope: z.enum(["project", "customer"]),
  tenantId: z.string().trim().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonOk(); // logout is always "successful" client-side

    const cookieStore = await cookies();
    if (body.scope === "project") {
      cookieStore.delete("nlbf_owner_session");
    } else if (body.tenantId) {
      const { customerSessionCookieName } = await import("@/server/session");
      cookieStore.delete(customerSessionCookieName(body.tenantId));
    }
    return jsonOk();
  } catch (error) {
    return handleAuthError(error, "logout");
  }
}
