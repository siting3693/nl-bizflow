import { notFound } from "next/navigation";
import { getBusinessAuthContext } from "@/server/business-auth-context";
import { CustomerLoginForm } from "@/features/customer-auth/components/CustomerLoginForm";

export default async function CustomerLoginPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const business = await getBusinessAuthContext(businessSlug);
  if (!business) notFound();

  return <CustomerLoginForm tenantId={business.firebaseTenantId} slug={business.slug} />;
}
