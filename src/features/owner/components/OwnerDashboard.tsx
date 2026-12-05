"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, Section, Stack, Card, CardContent } from "@/components/ui/layout";
import { PageHeading, SectionHeading, MutedText } from "@/components/ui/typography";
import { Badge } from "@/components/ui/feedback";
import { EmptyState } from "@/components/ui/data-display";
import { logoutOwner } from "@/lib/auth/client-actions";

/**
 * Owner dashboard shell (Phase 4: authentication only). Business data modules
 * arrive in later phases; this page verifies the protected-route pattern.
 */
export function OwnerDashboard({
  email,
  businessName,
}: {
  email: string;
  businessName: string | null;
}) {
  const router = useRouter();

  async function handleLogout() {
    await logoutOwner();
    router.push("/login");
    router.refresh();
  }

  return (
    <main className="min-h-screen bg-warm-white">
      <header className="border-b border-border bg-surface">
        <PageContainer width="wide" className="flex h-16 items-center justify-between">
          <span className="font-heading text-lg font-bold text-navy">NL BizFlow</span>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Log out
          </Button>
        </PageContainer>
      </header>

      <PageContainer width="wide" className="py-10">
        <Stack gap={6}>
          <Stack gap={2}>
            <PageHeading as="h2">Owner dashboard</PageHeading>
            <MutedText>Signed in as {email}</MutedText>
          </Stack>

          <Card>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <SectionHeading as="h4">Business</SectionHeading>
                {businessName ? (
                  <Badge variant="success">Connected</Badge>
                ) : (
                  <Badge variant="pending">Setup pending</Badge>
                )}
              </div>
              {businessName ? (
                <MutedText size="sm">
                  Your business is linked to this account. Business management modules
                  will appear here in upcoming phases.
                </MutedText>
              ) : (
                <MutedText size="sm">
                  Your business setup hasn&apos;t been completed yet. Business
                  onboarding will be available in the next phase — your account is
                  safe and ready in the meantime.
                </MutedText>
              )}
            </CardContent>
          </Card>

          <Section spacing="none">
            <EmptyState
              title="Dashboard modules arrive in upcoming phases"
              description="Requests, appointments, invoices and analytics will appear here once your business setup is complete."
            />
          </Section>
        </Stack>
      </PageContainer>
    </main>
  );
}
