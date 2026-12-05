import { requireOwnerPage } from "@/server/guards";
import { OwnerShell } from "@/features/owner/components/OwnerShell";

/**
 * Protected owner route. The server guard verifies: (1) a valid session
 * cookie, (2) email verification for password-provider accounts, (3) an
 * active trusted owner profile. Authentication alone — including a customer
 * Google identity — never passes this guard.
 */
export default async function OwnerPage() {
  const { ownerUid, businessId } = await requireOwnerPage();

  // Email displayed from the server-verified profile, never the client.
  const { findOwnerProfile } = await import("@/server/guards");
  const profile = await findOwnerProfile(ownerUid);

  return (
    <OwnerShell
      email={profile?.email ?? "owner account"}
      businessId={businessId}
    />
  );
}
