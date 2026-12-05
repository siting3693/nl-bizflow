/**
 * Browser-safe Firebase client configuration.
 *
 * SECURITY BOUNDARY: this module is safe to import from client components.
 * Firebase web API keys are public identifiers by design — they are NOT secrets.
 * Never import server-only modules (firebase-admin, service accounts) here.
 *
 * No Firebase SDK is installed yet; this module only validates and exposes
 * environment variables so later phases can plug in the SDK without
 * restructuring the project.
 */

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
