import "server-only";
import {
  getAdminDb,
  FirebaseAdminConfigError,
  type DecodedIdentity,
} from "@/lib/firebase/admin";
import {
  COLLECTIONS,
  type BusinessRecord,
  type OwnerProfile,
} from "@/types/firestore";
import type { BusinessSlug } from "@/types/domain";

/**
 * Server-side tenant resolution. The browser only ever supplies a business
 * SLUG; the tenant ID and business ID are looked up from Firestore here.
 * Browser-supplied business IDs or tenant IDs are never trusted.
 */

export interface ResolvedBusiness {
  id: string;
  slug: BusinessSlug;
  firebaseTenantId: string;
  ownerUid: string | null;
  status: BusinessRecord["status"];
}

export async function findBusinessBySlug(
  slug: BusinessSlug
): Promise<ResolvedBusiness | null> {
  const db = getAdminDb();
  const snapshot = await db
    .collection(COLLECTIONS.businesses)
    .where("slug", "==", slug)
    .limit(2)
    .get();

  if (snapshot.empty) return null;
  if (snapshot.size > 1) {
    // Duplicate slugs indicate a data integrity problem — fail closed.
    throw new Error(`Duplicate business slug in database: ${slug}`);
  }

  const doc = snapshot.docs[0];
  const data = doc.data() as Omit<BusinessRecord, "id">;
  return {
    id: doc.id,
    slug: data.slug,
    firebaseTenantId: data.firebaseTenantId,
    ownerUid: data.ownerUid ?? null,
    status: data.status,
  };
}

/** Trusted owner profile lookup. */
export async function findOwnerProfile(
  ownerUid: string
): Promise<OwnerProfile | null> {
  const db = getAdminDb();
  const doc = await db.collection(COLLECTIONS.ownerProfiles).doc(ownerUid).get();
  if (!doc.exists) return null;
  return doc.data() as OwnerProfile;
}

/**
 * A decoded identity is a valid customer of the given business only when its
 * token carries the exact tenant ID from that business's trusted record.
 * Tokens from other tenants (or the project level) are rejected.
 */
export function isCustomerOfBusiness(
  identity: DecodedIdentity,
  business: ResolvedBusiness
): boolean {
  return Boolean(identity.tenantId) && identity.tenantId === business.firebaseTenantId;
}

export { FirebaseAdminConfigError };
