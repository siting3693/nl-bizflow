import "server-only";
import { cookies } from "next/headers";
import { findOwnerProfile } from "@/server/guards";
import { getSessionFrom } from "@/server/session";
import { jsonOk, handleAuthError } from "@/server/auth-errors";

/**
 * GET /api/auth/owner-profile-check
 *
 * Server-side answer to "does the currently authenticated identity hold an
 * owner profile?" — the client never decides roles itself.
 */
export async function GET() {
  try {
    const cookieStore = await cookies();
    const session = await getSessionFrom(cookieStore);
    if (!session) return jsonOk({ exists: false });
    const profile = await findOwnerProfile(session.identity.uid);
    return jsonOk({ exists: profile?.status === "active" });
  } catch (error) {
    return handleAuthError(error, "owner-profile-check");
  }
}
