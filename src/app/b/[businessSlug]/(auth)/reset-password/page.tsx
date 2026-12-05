import { notFound } from "next/navigation";
import { getBusinessAuthContext } from "@/server/business-auth-context";
import { CustomerResetPasswordForm } from "@/features/customer-auth/components/CustomerResetPasswordForm";

export default async function CustomerResetPasswordPage({
  params,
}: {
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const business = await getBusinessAuthContext(businessSlug);
  if (!business) notFound();

  return <CustomerResetPasswordForm tenantId={business.firebaseTenantId} slug={business.slug} />;
}
