// Importing globals.css is what pulls the Tailwind theme into Next's CSS
// pipeline (compiled, hashed, and linked into the document head). PageRenderer
// owns <html>/<head>, but Next 16 hoists imported stylesheets into the
// rendered head via React's stylesheet precedence, so the link lands beside
// the site's recipe sheet.
import "./globals.css";
import { Inter, Sora } from "next/font/google";
import siteConfig from "@/lib/site-config.json";
import Analytics from "@/components/Analytics";

export const metadata = {
  title: siteConfig.title,
  description: siteConfig.description,
};

// Self-hosted webfonts (no external request at runtime): Sora carries
// headings, Inter carries body text, exposed to the site's stylesheet as
// CSS variables.
const inter = Inter({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const sora = Sora({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Analytics />
      <div className={`type-root ${inter.variable} ${sora.variable}`}>{children}</div>
    </>
  );
}
