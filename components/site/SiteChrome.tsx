"use client";

// The site's shared chrome: one header row (brand, nav, phone drawer) and one
// footer (every page in columns, small print underneath). Both take the page's
// SiteConfig as a prop — a client component never imports lib/site-config —
// and currentPath stays optional for callers that render outside the router
// (FrozenCopy, NativeToolHome); the row's aria-current comes from usePathname.

import { usePathname } from "next/navigation";

import { Footer, Header } from "@/components/Layout";
import type { SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

function currentPathOf(currentPath: string | undefined, pathname: string | null): string {
  const raw = pathname ?? currentPath ?? "/";
  return raw.length > 1 ? raw.replace(/\/+$/, "") || "/" : raw;
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const path = currentPathOf(currentPath, pathname);
  const t = uiStringsFor(config.language);
  const nav: { label: string; href: string }[] = Array.isArray(config.nav) ? config.nav : [];
  const brandLogo: string | null = config.brandLogo ?? null;
  const brand = (
    <a href="/" className="brand" aria-label={t.homeLabel}>
      {brandLogo ? (
        <img className="brand-logo" src={brandLogo} alt="" width={28} height={28} />
      ) : (
        <svg className="brand-logo" aria-hidden="true" width="28" height="28" viewBox="0 0 28 28" fill="none">
          <rect x="1" y="1" width="26" height="26" rx="7" fill="var(--accent)" />
          <path d="M8 17c2.5-1 3.5-6.5 6-6.5S17.5 16 20 15" stroke="var(--text)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      <span className="brand-name">{config.brandName}</span>
    </a>
  );
  const links = nav.map((item) => (
    <a key={item.href} href={item.href} aria-current={path === item.href.replace(/\/+$/, "") || (item.href === "/" && path === "/") ? "page" : undefined}>
      {item.label}
    </a>
  ));
  const groups = Array.isArray(config.navGroups) ? config.navGroups : [];
  const first = groups[0];
  const group = first
    ? {
        label: first.label,
        links: first.items.map((item) => (
          <a key={item.href} href={item.href} aria-current={path === item.href.replace(/\/+$/, "") ? "page" : undefined}>
            {item.label}
          </a>
        )),
      }
    : undefined;
  return (
    <>
      <a className="skip-link" href="#main">{t.skipToContent}</a>
      <Header brand={brand} links={links} group={group} menuLabel={t.menuLabel} />
    </>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = Array.isArray(config.footerGroups) ? config.footerGroups : [];
  return (
    <Footer smallprint={config.footerNote ?? null}>
      {groups.map((group) => (
        <div key={group.title}>
          <h2>{group.title}</h2>
          {group.links.map((link) => (
            <a key={link.href} href={link.href}>{link.label}</a>
          ))}
        </div>
      ))}
      {config.contactEmail ? (
        <div>
          <h2>Contact</h2>
          <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
        </div>
      ) : null}
    </Footer>
  );
}
