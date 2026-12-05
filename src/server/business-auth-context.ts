import "server-only";
import { getAdminDb, FirebaseAdminConfigError, isAdminConfigured } from "@/lib/firebase/admin";
import { COLLECTIONS } from "@/types/firestore";
import type { BusinessSlug } from "@/types/domain";

/**
 * Server-side lookup of minimal public business identity for auth pages.
 * Fails closed: unknown or non-active businesses produce `null`.
 */

export interface BusinessAuthContext {
  slug: BusinessSlug;
  /** Display name is not stored yet (Phase 5 onboarding); derive from slug. */
  displayName: string;
  firebaseTenantId: string;
}

function titleizeSlug(slug: string): string {
  return slug
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export async function getBusinessAuthContext(
  slug: BusinessSlug
): Promise<BusinessAuthContext | null> {
  // Firebase Admin not configured (no credentials in this environment):
  // fail closed with null rather than crashing the page.
  if (!isAdminConfigured()) return null;
  try {
    const db = getAdminDb();
    const snapshot = await db
      .collection(COLLECTIONS.businesses)
      .where("slug", "==", slug)
      .limit(2)
      .get();

    if (snapshot.empty || snapshot.size > 1) return null;
    const data = snapshot.docs[0].data();
    if (data.status !== "active") return null;

    return {
      slug,
      displayName: titleizeSlug(slug),
      firebaseTenantId: data.firebaseTenantId,
    };
  } catch (error) {
    if (error instanceof FirebaseAdminConfigError) throw error;
    console.error("[business-auth-context] lookup failed", error);
    return null;
  }
}
