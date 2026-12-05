import { notFound } from "next/navigation";
import { getBusinessAuthContext } from "@/server/business-auth-context";
import { requireCustomerPage } from "@/server/guards";
import { CustomerPortal } from "@/features/customer-auth/components/CustomerPortal";

/**
 * Protected customer area: server-side guard verifies the session cookie is
 * a valid token for THIS business's tenant before rendering anything.
 */
export default async function CustomerPortalPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const business = await getBusinessAuthContext(businessSlug);
  if (!business) notFound();

  const { identity } = await requireCustomerPage(business.slug);

  return (
    <CustomerPortal
      slug={business.slug}
      tenantId={business.firebaseTenantId}
      email={identity.email ?? "your account"}
    />
  );
}
