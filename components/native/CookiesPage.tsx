// Thin page over the shared legal renderer.
import LegalPage from "./LegalPage";
export default function CookiesPage(props: Parameters<typeof LegalPage>[0]) {
  return <LegalPage {...props} />;
}
