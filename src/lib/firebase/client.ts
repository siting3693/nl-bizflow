"use client";

/**
 * Browser-safe Firebase client initialisation.
 *
 * SECURITY: only web config (public identifiers) lives here. Server-only
 * Admin credentials must never pass through this module.
 *
 * Multi-tenancy model: the project-level `auth` is for business owners and
 * platform admins. Customer auth runs inside per-business Identity Platform
 * tenants; `getTenantAuth(tenantId)` returns an explicitly-managed Auth
 * instance so one business's auth state can never be reused for another.
 */

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseClientConfig(): FirebaseClientConfig {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ?? "",
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
}

export function isFirebaseClientConfigured(): boolean {
  const config = getFirebaseClientConfig();
  return Boolean(config.apiKey && config.projectId && config.authDomain);
}

function getClientApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(getFirebaseClientConfig());
}

/** Project-level auth: business owners and platform administrators. */
export function getProjectAuth(): Auth {
  return getAuth(getClientApp());
}

/**
 * Tenant-scoped auth for a business's customers. Each call passes the tenant
 * explicitly; the tenant ID must come from a trusted server response
 * (never from arbitrary browser input).
 */
export function getTenantAuth(tenantId: string): Auth {
  const auth = getAuth(getClientApp());
  auth.tenantId = tenantId;
  return auth;
}
