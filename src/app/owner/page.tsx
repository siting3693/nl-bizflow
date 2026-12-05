import { requireOwnerPage } from "@/server/guards";
import { OwnerDashboard } from "@/features/owner/components/OwnerDashboard";

/** Protected owner route: server-side session + owner profile verification. */
export default async function OwnerPage() {
  const { ownerUid, business } = await requireOwnerPage();

  // The display email comes from the verified session, not the client.
  const { findOwnerProfile } = await import("@/server/tenant-resolution");
  const profile = await findOwnerProfile(ownerUid);

  return (
    <OwnerDashboard
      email={profile?.email ?? "owner account"}
      businessName={business ? `Business #${business.slug}` : null}
    />
  );
}
