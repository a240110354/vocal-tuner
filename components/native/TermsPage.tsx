// Thin page over the shared legal renderer.
import LegalPage from "./LegalPage";
export default function TermsPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
