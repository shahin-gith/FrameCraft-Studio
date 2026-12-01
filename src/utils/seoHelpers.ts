export interface SeoAuditInput {
  title: string;
  description: string;
  hasOgTags: boolean;
  hasTwitterCard: boolean;
  hasJsonLd: boolean;
  hasCanonical: boolean;
  robotsOk: boolean | null;
  sitemapOk: boolean | null;
}

export interface SeoCheckItem {
  id: string;
  label: string;
  detail: string;
  status: 'pass' | 'warn' | 'pending';
}

/**
 * Extracts a clean Google Search Console verification token whether the user pastes:
 * - raw token: "abcDEF123_xyz"
 * - full meta tag: '<meta name="google-site-verification" content="abcDEF123_xyz" />'
 * - html filename: "googleabcDEF123_xyz.html"
 */
export function extractGoogleVerificationToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  const metaMatch = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
  if (metaMatch?.[1]) {
    return metaMatch[1].trim().replace(/[^a-zA-Z0-9_-]/g, '');
  }

  const htmlFileMatch = trimmed.match(/^google([a-zA-Z0-9_-]+)\.html$/i);
  if (htmlFileMatch?.[1]) {
    return htmlFileMatch[1];
  }

  return trimmed.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function normalizeSiteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'https://example.com/';
  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withProto);
    return `${u.origin}/`;
  } catch {
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  }
}

export function buildGscMetaTag(token: string): string {
  const clean = extractGoogleVerificationToken(token);
  const value = clean || 'YOUR_VERIFICATION_CODE';
  return `<meta name="google-site-verification" content="${value}" />`;
}

export function buildGscHtmlVerificationFile(token: string): {
  filename: string;
  content: string;
} {
  const clean = extractGoogleVerificationToken(token) || 'YOUR_CODE';
  return {
    filename: `google${clean}.html`,
    content: `google-site-verification: google${clean}.html`,
  };
}

export function buildSitemapXml(siteUrl: string, lastMod = '2026-11-30'): string {
  const normalized = normalizeSiteUrl(siteUrl);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${normalized}</loc>
    <lastmod>${lastMod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
}

export function buildRobotsTxt(siteUrl: string): string {
  const normalized = normalizeSiteUrl(siteUrl);
  return `User-agent: *
Allow: /

Sitemap: ${normalized}sitemap.xml`;
}

export function evaluateSeoChecklist(input: SeoAuditInput): SeoCheckItem[] {
  const titleLen = input.title.trim().length;
  const descLen = input.description.trim().length;

  return [
    {
      id: 'title',
      label: 'Search Title Tag',
      detail:
        titleLen >= 25 && titleLen <= 65
          ? `${titleLen} characters (ideal 30–60)`
          : `${titleLen} characters (aim for 30–60)`,
      status: titleLen >= 25 && titleLen <= 65 ? 'pass' : 'warn',
    },
    {
      id: 'description',
      label: 'Meta Description',
      detail:
        descLen >= 100 && descLen <= 165
          ? `${descLen} characters (ideal 120–160)`
          : `${descLen} characters (aim for 120–160)`,
      status: descLen >= 100 && descLen <= 165 ? 'pass' : 'warn',
    },
    {
      id: 'social',
      label: 'OpenGraph & X Cards',
      detail:
        input.hasOgTags && input.hasTwitterCard
          ? 'Social link previews configured'
          : 'Missing OpenGraph or Twitter meta tags',
      status: input.hasOgTags && input.hasTwitterCard ? 'pass' : 'warn',
    },
    {
      id: 'schema',
      label: 'Schema.org JSON-LD',
      detail: input.hasJsonLd
        ? 'WebApplication & FAQPage rich data active'
        : 'Structured data script not found',
      status: input.hasJsonLd ? 'pass' : 'warn',
    },
    {
      id: 'canonical',
      label: 'Canonical URL',
      detail: input.hasCanonical
        ? 'Self-referencing canonical link active'
        : 'Canonical link missing',
      status: input.hasCanonical ? 'pass' : 'warn',
    },
    {
      id: 'robots',
      label: 'robots.txt',
      detail:
        input.robotsOk === null
          ? 'Checking /robots.txt...'
          : input.robotsOk
            ? 'Crawlable at /robots.txt'
            : '/robots.txt did not respond',
      status:
        input.robotsOk === null ? 'pending' : input.robotsOk ? 'pass' : 'warn',
    },
    {
      id: 'sitemap',
      label: 'sitemap.xml',
      detail:
        input.sitemapOk === null
          ? 'Checking /sitemap.xml...'
          : input.sitemapOk
            ? 'Ready for Google Search Console at /sitemap.xml'
            : '/sitemap.xml did not respond',
      status:
        input.sitemapOk === null ? 'pending' : input.sitemapOk ? 'pass' : 'warn',
    },
  ];
}
