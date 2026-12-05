"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BrandMark } from "@/components/shared/Brand";
import { PasswordField } from "@/components/shared/PasswordField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Stack } from "@/components/ui/layout";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { PageHeading, MutedText } from "@/components/ui/typography";
import { loginOwner } from "@/lib/auth/client-actions";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitError(null);

    const errors: typeof fieldErrors = {};
    if (!EMAIL_RE.test(email)) errors.email = "Enter a valid email address.";
    if (!password) errors.password = "Enter your password.";
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setLoading(true);
    const result = await loginOwner(email, password);
    setLoading(false);

    if (!result.ok) {
      setSubmitError(result.error ?? "Sign-in failed. Please try again.");
      return;
    }
    // Platform admins and owners both land on /owner; admins can navigate to
    // /platform-admin (server guard enforces the claim either way).
    router.push("/owner");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-warm-white p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col gap-6 py-8">
          <Stack gap={2} className="items-center text-center">
            <BrandMark size={40} />
            <PageHeading as="h2" className="text-2xl">
              Sign in to NL BizFlow
            </PageHeading>
            <MutedText size="sm">For business owners and administrators.</MutedText>
          </Stack>

          {submitError ? (
            <Alert variant="error" title="Sign-in failed">
              {submitError}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-5" noValidate>
            <Field label="Email address" required error={fieldErrors.email}>
              <Input
                type="email"
                value={email}
                autoComplete="email"
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@business.com"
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
                href="/forgot-password"
                className="text-sm font-semibold text-navy hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Button type="submit" loading={loading} className="w-full">
              Sign in
            </Button>
          </form>

          <MutedText size="sm" className="text-center">
            New to NL BizFlow?{" "}
            <Link href="/register" className="font-semibold text-navy hover:underline">
              Create a business account
            </Link>
          </MutedText>
        </CardContent>
      </Card>
    </main>
  );
}
