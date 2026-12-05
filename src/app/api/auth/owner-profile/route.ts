import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth } from "@/lib/firebase/admin";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, displayNameSchema, z } from "@/server/request-validation";
import { COLLECTIONS, type OwnerProfile } from "@/types/firestore";

/**
 * POST /api/auth/owner-profile
 *
 * Creates the trusted OwnerProfile record after project-level registration.
 * The UID comes from a verified ID token — never from the request body —
 * so the browser cannot create or modify privileged records directly.
 * The client cannot set businessId, status or any privileged field.
 */

const bodySchema = z.object({
  idToken: z.string().min(10),
  displayName: displayNameSchema,
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, bodySchema);
    if (!body) return jsonError("Invalid request.", 400);

    // Verify the token server-side; the UID is only trusted from here.
    const decoded = await getProjectAuth().verifyIdToken(body.idToken, true);
    if (decoded.firebase?.tenant) {
      return jsonError("Insufficient privileges.", 403);
    }

    const db = getAdminDb();
    const ref = db.collection(COLLECTIONS.ownerProfiles).doc(decoded.uid);
    const existing = await ref.get();

    if (existing.exists) {
      const data = existing.data() as OwnerProfile;
      if (data.status !== "active") {
        return jsonError("This account is not available.", 403);
      }
      return jsonOk({ created: false });
    }

    const now = Date.now();
    const profile: Omit<OwnerProfile, "ownerUid"> = {
      email: decoded.email ?? "",
      displayName: body.displayName,
      businessId: null, // assigned by Phase 5 onboarding, server-side only
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    await ref.set(profile);

    return jsonOk({ created: true });
  } catch (error) {
    return handleAuthError(error, "owner-profile");
  }
}
