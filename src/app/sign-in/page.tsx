import PlaceholderPage from "@/components/shared/PlaceholderPage";

/**
 * Temporary placeholder for the future sign-in flow. Authentication is
 * implemented in a later phase; this page exists so Sign In links have an
 * honest, non-misleading destination.
 */
export default function SignInPage() {
  return (
    <PlaceholderPage
      title="Sign In — coming soon"
      description="Business owner sign-in is not available yet. This temporary page is the destination for the marketing site's Sign In links and will be replaced by the real authentication flow in a later phase."
    />
  );
}
