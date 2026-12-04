/**
 * Core domain types for NL BizFlow.
 *
 * These define the multi-tenant model shape at a type level only.
 * No database logic is implemented in Phase 1.
 */

export type UserRole = "customer" | "business_owner" | "platform_admin";

/** Every business-owned record must carry this identifier (tenant key). */
export type BusinessId = string;

/** Public URL identifier for a business website: /b/[businessSlug]. */
export type BusinessSlug = string;
