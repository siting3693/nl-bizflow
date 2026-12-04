import { ROUTES } from "@/config/app";
import PlaceholderPage from "@/components/shared/PlaceholderPage";

export default function HomePage() {
  return (
    <PlaceholderPage
      title="NL BizFlow"
      description={`Route target: ${ROUTES.home} — the NL BizFlow marketing website will be implemented in a later phase.`}
    />
  );
}
