"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Section, Stack } from "@/components/ui/layout";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { Badge } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";
import { logoutCustomer } from "@/lib/auth/client-actions";

/**
 * Customer portal shell for a specific business. Session is tenant-scoped:
 * the server guard guarantees the customer belongs to THIS business's tenant.
 */
export function CustomerPortal({
  slug,
  tenantId,
  email,
}: {
  slug: string;
  tenantId: string;
  email: string;
}) {
  const router = useRouter();

  async function handleLogout() {
    await logoutCustomer(tenantId);
    router.push(`/b/${slug}`);
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <header className="border-b border-border bg-surface">
        <PageContainer width="wide" className="flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="font-heading text-lg font-bold text-navy">Customer portal</span>
            <Badge variant="info">{slug}</Badge>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </Button>
        </PageContainer>
      </header>

      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <PageHeading as="h2">Welcome back</PageHeading>
          <MutedText>Signed in as {email}</MutedText>

          <Section spacing="none">
            <EmptyState
              title="Your appointments and requests will appear here"
              description="Once this business publishes its services, you'll be able to submit requests and track appointments from this portal."
            />
          </Section>
        </Stack>
      </PageContainer>
    </main>
  );
}
