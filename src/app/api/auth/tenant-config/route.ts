import type { NextRequest } from "next/server";
import { getAdminDb, getProjectAuth, FirebaseAdminConfigError } from "@/lib/firebase/admin";
import { jsonError, jsonOk, handleAuthError } from "@/server/auth-errors";
import { parseJsonBody, slugSchema } from "@/server/request-validation";
import { COLLECTIONS } from "@/types/firestore";
import { z } from "zod";
import { timingSafeEqual } from "crypto";

/**
 * GET /api/auth/tenant-config?slug=brightclean
 *
 * Public, minimal tenant bootstrap for a business's customer auth pages.
 * Returns ONLY the tenant ID needed to initialise tenant-scoped client auth.
 *
 * Security: the tenant ID is not a secret and grants no access by itself —
 * every protected operation re-verifies tenant membership server-side.
 * Unknown/inactive slugs return a generic 404 without detail.
 */

const querySchema = z.object({ slug: slugSchema });

export async function GET(request: NextRequest) {
  try {
    const slug = new URL(request.url).searchParams.get("slug") ?? "";
    const parsed = querySchema.safeParse({ slug });
    if (!parsed.success) return jsonError("Business not found.", 404);

    const db = getAdminDb();
    const snapshot = await db
      .collection(COLLECTIONS.businesses)
      .where("slug", "==", parsed.data.slug)
      .limit(2)
      .get();

    if (snapshot.empty || snapshot.size > 1) {
      return jsonError("Business not found.", 404);
    }
    const business = snapshot.docs[0].data();
    if (business.status !== "active") {
      return jsonError("Business not found.", 404);
    }

    return jsonOk({ tenantId: business.firebaseTenantId });
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError) {
      return handleAuthError(error, "tenant-config");
    }
    return handleAuthError(error, "tenant-config");
  }
}

/**
 * POST /api/auth/tenant-config — internal use only.
 *
 * Idempotently provisions a Firebase Auth tenant + Firestore business record
 * for a new business. Protected by a bootstrap secret (SETUP_BOOTSTRAP_SECRET)
 * because business registration UI arrives in Phase 5; until then this is the
 * trusted administrative provisioning path.
 *
 * Body: { slug, ownerEmail?, bootstrapSecret }
 */

const provisionSchema = z.object({
  slug: slugSchema,
  ownerEmail: z.string().email().optional(),
  bootstrapSecret: z.string().min(16),
});

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request, provisionSchema);
    if (!body) return jsonError("Invalid request.", 400);

    const secret = process.env.SETUP_BOOTSTRAP_SECRET;
    // Constant-time comparison prevents timing side channels on the secret.
    const provided = Buffer.from(body.bootstrapSecret);
    const expected = Buffer.from(secret ?? "");
    const secretOk =
      secret != null &&
      provided.length === expected.length &&
      timingSafeEqual(provided, expected);
    if (!secretOk) {
      return jsonError("Forbidden.", 403);
    }

    // Reject if slug already exists.
    const db = getAdminDb();
    const existing = await db
      .collection(COLLECTIONS.businesses)
      .where("slug", "==", body.slug)
      .limit(1)
      .get();
    if (!existing.empty) {
      return jsonError("A business with this slug already exists.", 409);
    }

    // Create the Identity Platform tenant for this business's customers.
    const projectAuth = getProjectAuth();
    const tenant = await projectAuth.tenantManager().createTenant({
      displayName: `business-${body.slug}`,
      emailSignInConfig: {
        enabled: true,
        passwordRequired: true,
      },
    });

    const now = Date.now();
    const docRef = await db.collection(COLLECTIONS.businesses).add({
      slug: body.slug,
      firebaseTenantId: tenant.tenantId,
      ownerUid: null,
      status: "pending_onboarding",
      createdAt: now,
      updatedAt: now,
    });

    return jsonOk({ businessId: docRef.id, tenantId: tenant.tenantId });
  } catch (error) {
    return handleAuthError(error, "tenant-provision");
  }
}
