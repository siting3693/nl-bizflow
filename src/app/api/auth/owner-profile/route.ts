import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { validateCsrf } from "@/server/csrf";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, displayNameSchema, z } from "@/server/request-validation";
import { COLLECTIONS, type OwnerProfile } from "@/types/firestore";

/**
 * POST /api/auth/owner-profile
 *
 * Trusted owner-role provisioning. Creates the OwnerProfile record — the
 * server-side role record that grants owner access — after verifying the
 * caller's Firebase ID token server-side. The UID comes exclusively from the
 * verified token, never from the request body, so clients cannot create or
 * promote profiles for arbitrary users.
 *
 * Idempotent: re-calling for an existing active profile is a no-op. An
 * existing profile's businessId/status are never modified by this route.
 *
 * CSRF: double-submit cookie validation.
 */
const bodySchema = z.object({
  idToken: z.string().min(10),
  displayName: displayNameSchema.optional(),
});

export async function POST(request: NextRequest) {
  try {
    validateCsrf(request);
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    // Verify the token server-side; the UID is only trusted from here.
    const decoded = await getProjectAuth().verifyIdToken(body.idToken, true);

    // Email verification requirement for password-provider accounts.
    // Google sign-ins are trusted providers (Google verified the email).
    const signInProvider = decoded.firebase?.sign_in_provider ?? "";
    const trustedProvider = signInProvider === "google.com";
    if (!decoded.email_verified && !trustedProvider) {
      return Response.json(
        { ok: false, error: "Email verification required", code: "EMAIL_VERIFICATION_REQUIRED" },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const ref = db.collection(COLLECTIONS.ownerProfiles).doc(decoded.uid);
    const existing = await ref.get();

    if (existing.exists) {
      const data = existing.data() as OwnerProfile;
      if (data.status !== "active") {
        return jsonError("This account is not available.", 403);
      }
      return jsonOk({ created: false, ownerUid: decoded.uid });
    }

    const now = Date.now();
    const profile: Omit<OwnerProfile, "ownerUid"> = {
      email: decoded.email ?? "",
      displayName: body.displayName ?? null,
      // No business is fabricated. Phase 5 onboarding assigns this server-side.
      businessId: null,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(profile);

    return jsonOk({ created: true, ownerUid: decoded.uid });
  } catch (error) {
    return handleAuthError(error, "owner-profile");
  }
}
