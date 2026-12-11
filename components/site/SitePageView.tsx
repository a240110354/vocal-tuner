"use client";

// The site's page_view reporter: mounted once in the shared chrome, it
// reports page_view once per route the visitor actually lands on — when the
// route settles, never during render and never for a page they don't visit.

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/site-events";

export function SitePageView() {
  const pathname = usePathname();
  const reported = useRef<string | null>(null);
  useEffect(() => {
    if (!pathname || reported.current === pathname) return;
    reported.current = pathname;
    track("page_view");
  }, [pathname]);
  return null;
}
