// The footer's site-map row: one small-text link per live route, on every page,
// so no public route is an orphan for crawlers (2026-12-27 index report had
// /vocal-range-test/, /refund/, /contact/ and /privacy/ unlinked).
export type FooterSitemapLink = { label: string; href: string };

export const footerSitemapLinks: FooterSitemapLink[] = [
  { label: "Vocal Range Test", href: "/vocal-range-test/" },
  { label: "Pricing", href: "/pricing/" },
  { label: "How to Sing in Tune", href: "/how-to-sing-in-tune/" },
  { label: "Contact", href: "/contact/" },
  { label: "Privacy", href: "/privacy/" },
  { label: "Terms", href: "/terms/" },
  { label: "Refunds", href: "/refund/" },
  { label: "Cookies", href: "/cookies/" },
];

export function FooterSitemapRow() {
  return (
    <nav className="ss-footer-sitemap" aria-label="Site map">
      {footerSitemapLinks.map((link) => (
        <a key={link.href} href={link.href}>
          {link.label}
        </a>
      ))}
    </nav>
  );
}
