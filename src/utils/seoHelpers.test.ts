import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGscHtmlVerificationFile,
  buildGscMetaTag,
  buildRobotsTxt,
  buildSitemapXml,
  evaluateSeoChecklist,
  extractGoogleVerificationToken,
  normalizeSiteUrl,
} from './seoHelpers';

test('extractGoogleVerificationToken parses raw token, meta tag, and html filename', () => {
  assert.equal(
    extractGoogleVerificationToken('  abc_123-XYZ  '),
    'abc_123-XYZ'
  );
  assert.equal(
    extractGoogleVerificationToken(
      '<meta name="google-site-verification" content="verifyToken99" />'
    ),
    'verifyToken99'
  );
  assert.equal(
    extractGoogleVerificationToken('googlemySiteToken42.html'),
    'mySiteToken42'
  );
});

test('normalizeSiteUrl, buildSitemapXml, and buildRobotsTxt produce valid URLs', () => {
  assert.equal(
    normalizeSiteUrl('https://example.com/editor?foo=1'),
    'https://example.com/'
  );
  const sitemap = buildSitemapXml('https://myeditor.app/crop', '2026-11-30');
  assert.ok(sitemap.includes('<loc>https://myeditor.app/</loc>'));
  assert.ok(sitemap.includes('<lastmod>2026-11-30</lastmod>'));

  const robots = buildRobotsTxt('https://myeditor.app');
  assert.ok(robots.includes('Allow: /'));
  assert.ok(robots.includes('Sitemap: https://myeditor.app/sitemap.xml'));
});

test('buildGscMetaTag and buildGscHtmlVerificationFile sanitize token cleanly', () => {
  assert.equal(
    buildGscMetaTag('<meta name="google-site-verification" content="tk_42" />'),
    '<meta name="google-site-verification" content="tk_42" />'
  );
  const htmlFile = buildGscHtmlVerificationFile('tk_42');
  assert.equal(htmlFile.filename, 'googletk_42.html');
  assert.equal(htmlFile.content, 'google-site-verification: googletk_42.html');
});

test('evaluateSeoChecklist flags passing and warning checks accurately', () => {
  const results = evaluateSeoChecklist({
    title: 'FrameCraft Studio – Photo Editor, Passport & Preset Resizer',
    description:
      'Crop photos, remove backgrounds, resize passport or social media images, and compress under exact KB limits free in your browser.',
    hasOgTags: true,
    hasTwitterCard: true,
    hasJsonLd: true,
    hasCanonical: true,
    robotsOk: true,
    sitemapOk: true,
  });

  assert.equal(results.length, 7);
  assert.ok(results.every((item) => item.status === 'pass'));
});
