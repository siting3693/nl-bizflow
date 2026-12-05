"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { SectionHeading, MutedText } from "@/components/ui/typography";
import { resetCustomerPassword } from "@/lib/auth/client-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CustomerResetPasswordForm({
  tenantId,
  slug,
}: {
  tenantId: string;
  slug: string;
}) {
  const [email, setEmail] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [submitted, setSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);
    if (!EMAIL_RE.test(email)) {
      setFieldError("Enter a valid email address.");
      return;
    }
    setFieldError(undefined);
    setLoading(true);
    const result = await resetCustomerPassword({ tenantId, email });
    setLoading(false);
    if (!result.ok) {
      setSubmitError(result.error ?? "Could not send the reset email. Please try again.");
      return;
    }
    // Generic confirmation — never reveals whether the email is registered.
    setSubmitted(true);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-5 py-6">
        <Stack gap={1}>
          <SectionHeading as="h3">Reset your password</SectionHeading>
          <MutedText size="sm">We&apos;ll email you a reset link.</MutedText>
        </Stack>

        {submitError ? (
          <Alert variant="error" title="Request failed">
            {submitError}
          </Alert>
        ) : null}

        {submitted ? (
          <Alert variant="success" title="Check your inbox">
            If an account exists for that email with this business, a password
            reset link has been sent.
          </Alert>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
            <Field label="Email address" required error={fieldError}>
              <Input
                type="email"
                value={email}
                autoComplete="email"
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Button type="submit" loading={loading} className="w-full">
              Send reset link
            </Button>
          </form>
        )}

        <MutedText size="sm" className="text-center">
          <Link
            href={`/b/${slug}/login`}
            className="font-semibold text-navy hover:underline"
          >
            Back to sign in
          </Link>
        </MutedText>
      </CardContent>
    </Card>
  );
}
