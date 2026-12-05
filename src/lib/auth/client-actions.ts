"use client";

/**
 * Client-side auth helpers. Both owner (project-level) and customer
 * (tenant-scoped) flows go through the same session-exchange endpoint, which
 * classifies the token server-side and sets the appropriate cookie.
 */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  type Auth,
} from "firebase/auth";
import { getProjectAuth, getTenantAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";

/** Exchange the current Firebase ID token for a session cookie. */
export async function exchangeSession(
  auth: Auth,
  scopeHint?: string
): Promise<{ ok: boolean; scope?: string; error?: string }> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) return { ok: false, error: "Sign-in did not complete." };

  const response = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken, scopeHint }),
  });
  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    scope?: string;
    error?: string;
  };
  if (!response.ok) return { ok: false, error: data.error ?? "Sign-in failed." };
  return { ok: true, scope: data.scope };
}

/** Clear a session cookie. */
export async function clearSession(
  scope: "project" | "customer",
  tenantId?: string
): Promise<void> {
  await fetch("/api/auth/logout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scope, tenantId }),
  });
}

/* ── Owner (project-level) operations ────────────────────────── */

export async function registerOwner(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = getProjectAuth();
    const credential = await createUserWithEmailAndPassword(auth, input.email, input.password);
    await sendEmailVerification(credential.user);
    // Trusted server-side owner profile creation.
    const response = await fetch("/api/auth/owner-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idToken: await credential.user.getIdToken(),
        displayName: input.displayName,
      }),
    });
    if (!response.ok) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error ?? "Account setup failed." };
    }
    return exchangeSession(auth);
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

export async function loginOwner(
  email: string,
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = getProjectAuth();
    await signInWithEmailAndPassword(auth, email, password);
    return exchangeSession(auth);
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

export async function resetOwnerPassword(email: string): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await sendPasswordResetEmail(getProjectAuth(), email);
    return { ok: true };
  } catch (error) {
    // Do not reveal whether the email exists; report success generically
    // unless the failure is a network/configuration problem.
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/network-request-failed") {
      return { ok: false, error: "Network problem. Check your connection and try again." };
    }
    if (code === "auth/operation-not-allowed") {
      return { ok: false, error: "Password reset is not available yet." };
    }
    return { ok: true };
  }
}

export async function logoutOwner(): Promise<void> {
  try {
    await signOut(getProjectAuth());
  } finally {
    await clearSession("project");
  }
}

/* ── Customer (tenant-scoped) operations ─────────────────────── */

function tenantAuthOrThrow(tenantId: string): Auth {
  return getTenantAuth(tenantId);
}

export async function registerCustomer(input: {
  tenantId: string;
  email: string;
  password: string;
  slug: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = tenantAuthOrThrow(input.tenantId);
    await createUserWithEmailAndPassword(auth, input.email, input.password);
    await exchangeSession(auth, input.slug);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

export async function loginCustomer(input: {
  tenantId: string;
  email: string;
  password: string;
  slug: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = tenantAuthOrThrow(input.tenantId);
    await signInWithEmailAndPassword(auth, input.email, input.password);
    return exchangeSession(auth, input.slug);
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

export async function googleSignInCustomer(input: {
  tenantId: string;
  slug: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    const auth = tenantAuthOrThrow(input.tenantId);
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
    await exchangeSession(auth, input.slug);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mapClientError(error) };
  }
}

export async function resetCustomerPassword(input: {
  tenantId: string;
  email: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!isFirebaseClientConfigured()) {
    return { ok: false, error: "Authentication is not configured yet." };
  }
  try {
    await sendPasswordResetEmail(tenantAuthOrThrow(input.tenantId), input.email);
    return { ok: true };
  } catch (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "auth/network-request-failed") {
      return { ok: false, error: "Network problem. Check your connection and try again." };
    }
    // Generic success — do not reveal whether the email is registered.
    return { ok: true };
  }
}

export async function logoutCustomer(tenantId: string): Promise<void> {
  try {
    await signOut(tenantAuthOrThrow(tenantId));
  } finally {
    await clearSession("customer", tenantId);
  }
}

function mapClientError(error: unknown): string {
  const code = (error as { code?: string }).code ?? "";
  const messages: Record<string, string> = {
    "auth/invalid-email": "Enter a valid email address.",
    "auth/email-already-in-use": "An account with this email already exists for this business.",
    "auth/weak-password": "Choose a stronger password (at least 8 characters).",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/wrong-password": "Incorrect email or password.",
    "auth/user-not-found": "No account found with this email for this business.",
    "auth/user-disabled": "This account has been disabled. Contact the business for help.",
    "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
    "auth/network-request-failed": "Network problem. Check your connection and try again.",
    "auth/operation-not-allowed": "This sign-in method is not available yet.",
    "auth/unauthorized-domain": "This website domain is not authorised for sign-in yet.",
    "auth/popup-closed-by-user": "Sign-in was cancelled.",
    "auth/cancelled-popup-request": "Sign-in was cancelled.",
    "auth/popup-blocked": "Your browser blocked the sign-in window. Allow popups and try again.",
    "auth/tenant-id-mismatch": "This account belongs to a different business.",
    "auth/configuration-not-found": "Sign-in is not available for this business yet.",
    "auth/invalid-api-key": "Authentication is not configured correctly.",
  };
  return messages[code] ?? "Something went wrong. Please try again.";
}
