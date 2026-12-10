// Thin pages over the shared legal renderer.
import LegalPage from "./LegalPage";
export default function PrivacyPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
