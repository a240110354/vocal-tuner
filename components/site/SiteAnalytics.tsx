"use client";

// The site's analytics loader (owner-accounts.md, "Analytics"): reads the
// analyticsTags the owner connected (lib/site-config.json — Shipsite keeps
// that key current, never a hard-coded id) and loads each platform's script
// on the production build only, never on a preview. Renders nothing; every
// load is asynchronous, error-proof and safe against double-mounting.

import { useEffect } from "react";
import type { SiteConfig } from "@/lib/site-config";

export function SiteAnalytics({ tags }: { tags?: SiteConfig["analyticsTags"] }) {
  useEffect(() => {
    if (!tags) return;
    // NEXT_PUBLIC_BUILD_ENV is inlined at build time: the production deploy
    // builds with "production", the preview and dev with anything else.
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const loaded = new Set<string>();
    const load = (src: string, attrs: Record<string, string> = {}) => {
      if (!document.head || loaded.has(src)) return;
      loaded.add(src);
      const script = document.createElement("script");
      script.async = true;
      script.src = src;
      for (const [key, value] of Object.entries(attrs)) script.setAttribute(key, value);
      document.head.appendChild(script);
    };

    if (tags.ga4) {
      const w = window as typeof window & {
        dataLayer?: unknown[];
        gtag?: (...args: unknown[]) => void;
      };
      w.dataLayer = w.dataLayer || [];
      w.gtag =
        w.gtag ||
        function gtag() {
          // eslint-disable-next-line prefer-rest-params
          w.dataLayer!.push(arguments);
        };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      load(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`);
    }

    if (tags.gtm) {
      const w = window as typeof window & { dataLayer?: Record<string, unknown>[] };
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      load(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`);
    }

    if (tags.clarity) {
      const w = window as typeof window & {
        clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
      };
      w.clarity =
        w.clarity ||
        function clarity(...args: unknown[]) {
          w.clarity!.q = w.clarity!.q || [];
          w.clarity!.q.push(args);
        };
      load(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`);
    }

    if (tags.cloudflareBeaconToken) {
      load("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflareBeaconToken }),
      });
    }

    if (tags.plausible?.src) {
      load(tags.plausible.src, { "data-domain": tags.plausible.domain });
    }
  }, [tags]);

  return null;
}
