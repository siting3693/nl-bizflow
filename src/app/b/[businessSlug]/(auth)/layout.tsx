import { notFound } from "next/navigation";
import { getBusinessAuthContext } from "@/server/business-auth-context";
import { BrandMark } from "@/components/shared/Brand";
import { MutedText } from "@/components/ui/typography";
import type { ReactNode } from "react";

/**
 * Layout for business-scoped customer authentication pages.
 * Resolves the business server-side (fail closed on unknown slugs) and shows
 * the business identity so customers know whose site they are on.
 */
export default async function CustomerAuthLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ businessSlug: string }>;
}) {
  const { businessSlug } = await params;
  const business = await getBusinessAuthContext(businessSlug);

  if (!business) notFound();

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-warm-white p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 items-center justify-center rounded-card bg-navy font-heading text-xl font-bold text-warm-white"
          >
            {business.displayName.charAt(0)}
          </div>
          <div className="flex items-center gap-2 font-heading text-xl font-bold tracking-tight text-navy">
            <BrandMark size={24} />
            {business.displayName}
          </div>
          <MutedText size="sm">
            Customer portal — powered by NL BizFlow
          </MutedText>
        </div>
        {children}
      </div>
    </main>
  );
}
