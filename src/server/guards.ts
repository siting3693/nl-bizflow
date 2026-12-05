import "server-only";
import { redirect } from "next/navigation";
import { getProjectAuth, type DecodedIdentity } from "@/lib/firebase/admin";
import { getSession, getSessionFrom, type SessionClaims } from "@/server/session";
import {
  findBusinessBySlug,
  findOwnerProfile,
  isCustomerOfBusiness,
  type ResolvedBusiness,
} from "@/server/tenant-resolution";
import type { BusinessSlug } from "@/types/domain";

/**
 * Server-side authorisation guards. Deny by default: when tenant, role or
 * association information is missing or inconsistent, access is refused.
 * These run on the server for pages (redirect) and are re-exported for API
 * routes (return-based) — frontend checks are cosmetic only.
 */

export class AuthzError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
  }
}

/* ── Platform administrator ──────────────────────────────────── */

/**
 * Admin privilege is read exclusively from a Firebase custom claim, verified
 * server-side. There is no browser path to set this claim.
 */
export async function isAdmin(uid: string): Promise<boolean> {
  const user = await getProjectAuth().getUser(uid);
  return user.customClaims?.["platform_admin"] === true;
}

export async function requirePlatformAdmin(): Promise<SessionClaims> {
  const session = await getSession("project");
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (!(await isAdmin(session.identity.uid))) {
    throw new AuthzError("Insufficient privileges", 403);
  }
  return session;
}

/* ── Business owner ──────────────────────────────────────────── */

export interface OwnerContext {
  session: SessionClaims;
  ownerUid: string;
  /** Business record once Phase 5 onboarding links one; null until then. */
  business: ResolvedBusiness | null;
}

/**
 * Owner guard: project-level session + trusted owner profile.
 * Registered-but-not-onboarded owners get `business: null` (safe account
 * state defined in Phase 4 §7).
 */
export async function requireOwner(): Promise<OwnerContext> {
  const session = await getSession("project");
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (session.identity.tenantId) {
    // A tenant-scoped token must never pass project-level guards.
    throw new AuthzError("Insufficient privileges", 403);
  }

  const profile = await findOwnerProfile(session.identity.uid);
  if (!profile || profile.status !== "active") {
    throw new AuthzError("Owner profile not available", 403);
  }

  const business = profile.businessId
    ? await getBusinessById(profile.businessId)
    : null;

  return { session, ownerUid: session.identity.uid, business };
}

/** Owner guard that additionally proves ownership of a specific business. */
export async function requireOwnerOfBusiness(
  slug: BusinessSlug
): Promise<OwnerContext & { business: ResolvedBusiness }> {
  const ctx = await requireOwner();
  const business = await findBusinessBySlug(slug);
  if (!business || business.ownerUid !== ctx.ownerUid) {
    throw new AuthzError("Business not found or not owned by you", 404);
  }
  return { ...ctx, business };
}

async function getBusinessById(
  businessId: string
): Promise<ResolvedBusiness | null> {
  const { getAdminDb } = await import("@/lib/firebase/admin");
  const { COLLECTIONS } = await import("@/types/firestore");
  const doc = await getAdminDb()
    .collection(COLLECTIONS.businesses)
    .doc(businessId)
    .get();
  if (!doc.exists) return null;
  const data = doc.data() as { slug: string; firebaseTenantId: string; ownerUid: string | null; status: ResolvedBusiness["status"] };
  return {
    id: doc.id,
    slug: data.slug,
    firebaseTenantId: data.firebaseTenantId,
    ownerUid: data.ownerUid ?? null,
    status: data.status,
  };
}

/* ── Customer (tenant-scoped) ────────────────────────────────── */

export interface CustomerContext {
  identity: DecodedIdentity;
  business: ResolvedBusiness;
}

/**
 * Customer guard for a business context: session cookie scoped to that
 * business's tenant, tenant claim matching the business's trusted tenant ID.
 * A token for another tenant (or the project level) is rejected.
 */
export async function requireCustomerOfBusiness(
  slug: BusinessSlug
): Promise<CustomerContext> {
  const business = await findBusinessBySlug(slug);
  if (!business || business.status !== "active") {
    throw new AuthzError("Business not found", 404);
  }

  const session = await getSession(business.firebaseTenantId);
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (!isCustomerOfBusiness(session.identity, business)) {
    throw new AuthzError("Insufficient privileges", 403);
  }

  return { identity: session.identity, business };
}

/* ── Injectable-cookie variants (tests / non-RSC callers) ────── */

import type { CookieReader } from "@/server/session";

export async function requireCustomerOfBusinessFrom(
  slug: BusinessSlug,
  cookieSource: CookieReader
): Promise<CustomerContext> {
  const business = await findBusinessBySlug(slug);
  if (!business || business.status !== "active") {
    throw new AuthzError("Business not found", 404);
  }
  const session = await getSessionFrom(business.firebaseTenantId, cookieSource);
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (!isCustomerOfBusiness(session.identity, business)) {
    throw new AuthzError("Insufficient privileges", 403);
  }
  return { identity: session.identity, business };
}

export async function requireOwnerFrom(
  cookieSource: CookieReader
): Promise<OwnerContext> {
  const session = await getSessionFrom("project", cookieSource);
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (session.identity.tenantId) {
    throw new AuthzError("Insufficient privileges", 403);
  }
  const profile = await findOwnerProfile(session.identity.uid);
  if (!profile || profile.status !== "active") {
    throw new AuthzError("Owner profile not available", 403);
  }
  const business = profile.businessId
    ? await getBusinessById(profile.businessId)
    : null;
  return { session, ownerUid: session.identity.uid, business };
}

export async function requirePlatformAdminFrom(
  cookieSource: CookieReader
): Promise<SessionClaims> {
  const session = await getSessionFrom("project", cookieSource);
  if (!session) throw new AuthzError("Not authenticated", 401);
  if (!(await isAdmin(session.identity.uid))) {
    throw new AuthzError("Insufficient privileges", 403);
  }
  return session;
}

export async function requireOwnerOfBusinessFrom(
  slug: BusinessSlug,
  cookieSource: CookieReader
): Promise<OwnerContext & { business: ResolvedBusiness }> {
  const ctx = await requireOwnerFrom(cookieSource);
  const business = await findBusinessBySlug(slug);
  if (!business || business.ownerUid !== ctx.ownerUid) {
    throw new AuthzError("Business not found or not owned by you", 404);
  }
  return { ...ctx, business };
}

/* ── Page-level redirect helpers ─────────────────────────────── */

export function loginPathFor(slug: BusinessSlug): string {
  return `/b/${slug}/login`;
}

/** For server components: redirect instead of throwing. */
export async function requireOwnerPage(): Promise<OwnerContext> {
  try {
    return await requireOwner();
  } catch {
    redirect("/login");
  }
}

export async function requirePlatformAdminPage(): Promise<SessionClaims> {
  try {
    return await requirePlatformAdmin();
  } catch {
    redirect("/login?error=forbidden");
  }
}

export async function requireCustomerPage(
  slug: BusinessSlug
): Promise<CustomerContext> {
  try {
    return await requireCustomerOfBusiness(slug);
  } catch {
    redirect(loginPathFor(slug));
  }
}
