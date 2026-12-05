/**
 * Firestore data structures for identity resolution.
 *
 * These are the minimum authentication-related records (per Phase 4 scope).
 * Business onboarding data arrives in Phase 5.
 */

import type { BusinessId, BusinessSlug } from "@/types/domain";

/** Firestore collection names — single source of truth. */
export const COLLECTIONS = {
  businesses: "businesses",
  ownerProfiles: "ownerProfiles",
} as const;

/** Identity mapping for a business: slug ⇄ tenant ⇄ owner. Server-managed only. */
export interface BusinessRecord {
  id: BusinessId;
  /** Public URL identifier. Unique. */
  slug: BusinessSlug;
  /** Firebase Identity Platform tenant ID for this business's customers. */
  firebaseTenantId: string;
  /** Firebase Auth UID of the business owner (project-level auth). */
  ownerUid: string | null;
  /** Lifecycle: 'pending_onboarding' until Phase 5 completes setup. */
  status: "active" | "pending_onboarding" | "suspended";
  createdAt: number;
  updatedAt: number;
}

/** Trusted profile for a business owner (project-level auth user). */
export interface OwnerProfile {
  ownerUid: string;
  email: string;
  displayName: string | null;
  /** Set when Phase 5 onboarding creates the business. */
  businessId: BusinessId | null;
  status: "active" | "suspended";
  createdAt: number;
  updatedAt: number;
}
