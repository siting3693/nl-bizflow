import { notFound } from "next/navigation";
import { getBusinessAuthContext } from "@/server/business-auth-context";
import { CustomerRegisterForm } from "@/features/customer-auth/components/CustomerRegisterForm";

export default async function CustomerRegisterPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const business = await getBusinessAuthContext(businessSlug);
  if (!business) notFound();

  return <CustomerRegisterForm tenantId={business.firebaseTenantId} slug={business.slug} />;
}
