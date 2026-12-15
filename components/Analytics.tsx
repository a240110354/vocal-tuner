"use client";

// The site's own analytics loader. Renders nothing; on a production build it
// appends each vendor tag the owner configured in lib/site-config.json
// (analyticsTags) to <head>, with the vendor's ordinary bootstrap written as
// code — never as inline script text. The preview and every non-production
// build load nothing.
import { useEffect } from "react";
import siteConfig from "@/lib/site-config.json";

type AnalyticsTags = {
  ga4?: string;
  gtm?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string } | null;
};

const analyticsTags = (siteConfig as { analyticsTags?: AnalyticsTags | null }).analyticsTags ?? null;

function appendScript(src: string, async: boolean): HTMLScriptElement {
  const script = document.createElement("script");
  script.src = src;
  script.async = async;
  document.head.appendChild(script);
  return script;
}

export default function Analytics() {
  const isProductionBuild = process.env.NEXT_PUBLIC_BUILD_ENV === "production";

  useEffect(() => {
    if (!isProductionBuild || !analyticsTags) return;
    // React may run an effect twice (Strict Mode / a remount): load each tag once.
    const w = window as unknown as {
      __shipsiteAnalytics?: boolean;
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    };
    if (w.__shipsiteAnalytics) return;
    w.__shipsiteAnalytics = true;

    const { ga4, gtm, clarity, cloudflare, plausible } = analyticsTags;

    if (ga4) {
      w.dataLayer = w.dataLayer || [];
      // The vendor's own bootstrap: the arguments object, exactly as gtag.js
      // expects entries on dataLayer.
      w.gtag = function gtag() {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${ga4}`, true);
    }

    if (gtm) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${gtm}`, true);
    }

    if (clarity) {
      w.clarity =
        w.clarity ||
        function clarity() {
          (w.clarity!.q = w.clarity!.q || []).push(arguments);
        };
      appendScript(`https://www.clarity.ms/tag/${clarity}`, true);
    }

    if (cloudflare) {
      const script = appendScript("https://static.cloudflareinsights.com/beacon.min.js", true);
      script.setAttribute("data-cf-beacon", JSON.stringify({ token: cloudflare }));
    }

    if (plausible?.src) {
      const script = appendScript(plausible.src, true);
      if (plausible.domain) script.setAttribute("data-domain", plausible.domain);
    }
  }, [isProductionBuild]);

  return null;
}
