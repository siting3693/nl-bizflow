import { ROUTES } from "@/config/app";
import PlaceholderPage from "@/components/shared/PlaceholderPage";

/**
 * Temporary placeholder for the future business-owner registration flow.
 * Ownership/registration is implemented in a later phase; this page exists so
 * the Get Started CTAs have an honest, non-misleading destination.
 */
export default function GetStartedPage() {
  return (
    <PlaceholderPage
      title="Get Started — coming soon"
      description={`Business registration for NL BizFlow is not open yet. This temporary page is the destination for the "${ROUTES.home}" Get Started call-to-action and will be replaced by the real registration flow in a later phase.`}
    />
  );
}
