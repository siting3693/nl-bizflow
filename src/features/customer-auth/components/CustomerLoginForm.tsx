"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PasswordField } from "@/components/shared/PasswordField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { SectionHeading, MutedText } from "@/components/ui/typography";
import { loginCustomer, googleSignInCustomer } from "@/lib/auth/client-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function CustomerLoginForm({
  tenantId,
  slug,
}: {
  tenantId: string;
  slug: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Enter your password.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    const result = await loginCustomer({ tenantId, email, password, slug });
    setLoading(false);

    if (!result.ok) {
      setSubmitError(result.error ?? "Sign-in failed. Please try again.");
      return;
    }
    router.push(`/b/${slug}/portal`);
  }

  async function handleGoogle() {
    setSubmitError(null);
    setGoogleLoading(true);
    const result = await googleSignInCustomer({ tenantId, slug });
    setGoogleLoading(false);
    if (!result.ok) {
      setSubmitError(result.error ?? "Google sign-in failed. Please try again.");
      return;
    }
    router.push(`/b/${slug}/portal`);
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-5 py-6">
        <Stack gap={1}>
          <SectionHeading as="h3">Customer sign in</SectionHeading>
          <MutedText size="sm">Access your appointments and requests.</MutedText>
        </Stack>

        {submitError ? (
          <Alert variant="error" title="Sign-in failed">
            {submitError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <Field label="Email address" required error={fieldErrors.email}>
            <Input
              type="email"
              value={email}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <PasswordField
            label="Password"
            error={fieldErrors.password}
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
            name="password"
          />
          <div className="text-right">
            <Link
              href={`/b/${slug}/reset-password`}
              className="text-sm font-semibold text-navy hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Button type="submit" loading={loading} className="w-full">
            Sign in
          </Button>
        </form>

        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <Button
          variant="outline"
          onClick={handleGoogle}
          loading={googleLoading}
          className="w-full"
        >
          Continue with Google
        </Button>

        <MutedText size="sm" className="text-center">
          New here?{" "}
          <Link
            href={`/b/${slug}/register`}
            className="font-semibold text-navy hover:underline"
          >
            Create a customer account
          </Link>
        </MutedText>
      </CardContent>
    </Card>
  );
}
