import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Search,
  X,
} from 'lucide-react';
import {
  buildGscHtmlVerificationFile,
  buildGscMetaTag,
  buildRobotsTxt,
  buildSitemapXml,
  evaluateSeoChecklist,
  extractGoogleVerificationToken,
  normalizeSiteUrl,
} from '../utils/seoHelpers';

interface SeoToolsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

function downloadTextFile(filename: string, content: string, mime = 'text/plain') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SeoToolsModal: React.FC<SeoToolsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [siteUrl, setSiteUrl] = useState<string>(() =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/`
      : 'https://ais-pre-leuh7bmh3fqsgiac6hrm4x-88694106737.asia-northeast1.run.app/'
  );
  const [verificationInput, setVerificationInput] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [robotsOk, setRobotsOk] = useState<boolean | null>(null);
  const [sitemapOk, setSitemapOk] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<'gsc' | 'audit'>('gsc');

  const metaSnapshot = useMemo(() => {
    if (typeof document === 'undefined') {
      return {
        title: 'FrameCraft Studio – Photo Editor, Passport & Preset Resizer',
        description:
          'Crop photos, remove backgrounds, resize passport or social media images, and compress under exact KB limits free in your browser.',
        hasOgTags: true,
        hasTwitterCard: true,
        hasJsonLd: true,
        hasCanonical: true,
        gscMetaPresent: false,
      };
    }
    const title = document.title || '';
    const descEl = document.querySelector('meta[name="description"]');
    const description = descEl?.getAttribute('content') || '';
    const hasOgTags = Boolean(
      document.querySelector('meta[property="og:title"]') &&
        document.querySelector('meta[property="og:description"]')
    );
    const hasTwitterCard = Boolean(
      document.querySelector('meta[name="twitter:card"]')
    );
    const hasJsonLd = Boolean(
      document.querySelector('script[type="application/ld+json"]')
    );
    const hasCanonical = Boolean(
      document.querySelector('link[rel="canonical"]')
    );
    const gscMetaEl = document.querySelector(
      'meta[name="google-site-verification"]'
    );
    return {
      title,
      description,
      hasOgTags,
      hasTwitterCard,
      hasJsonLd,
      hasCanonical,
      gscMetaPresent: Boolean(gscMetaEl?.getAttribute('content')?.trim()),
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setRobotsOk(null);
    setSitemapOk(null);

    void fetch('/robots.txt')
      .then((res) => res.ok)
      .catch(() => false)
      .then((ok) => {
        if (!cancelled) setRobotsOk(ok);
      });

    void fetch('/sitemap.xml')
      .then((res) => res.ok)
      .catch(() => false)
      .then((ok) => {
        if (!cancelled) setSitemapOk(ok);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cleanToken = extractGoogleVerificationToken(verificationInput);
  const normalizedUrl = normalizeSiteUrl(siteUrl);
  const gscMetaTag = buildGscMetaTag(cleanToken);
  const envVarLine = `VITE_GOOGLE_SITE_VERIFICATION="${cleanToken || 'YOUR_VERIFICATION_CODE'}"`;
  const gscHtmlFile = buildGscHtmlVerificationFile(cleanToken);
  const sitemapXml = buildSitemapXml(normalizedUrl);
  const robotsTxt = buildRobotsTxt(normalizedUrl);

  const checklist = evaluateSeoChecklist({
    ...metaSnapshot,
    robotsOk,
    sitemapOk,
  });

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    } catch {
      // Clipboard fallback not needed in secure contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-xs p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="seo-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col w-full max-w-2xl max-h-[90dvh] rounded-2xl border border-slate-700/90 bg-slate-900 text-slate-100 shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-4 bg-slate-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              <Globe className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="seo-modal-title"
                className="text-sm sm:text-base font-semibold text-slate-100 truncate"
              >
                SEO &amp; Google Search Console Setup
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Connect your site to Google Search &amp; verify crawl readiness
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close SEO & Search Console modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Section Tabs */}
        <div
          role="tablist"
          aria-label="SEO setup tabs"
          className="shrink-0 grid grid-cols-2 gap-1.5 border-b border-slate-800 bg-slate-950/60 p-2 px-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gsc'}
            onClick={() => setActiveTab('gsc')}
            className={`rounded-lg py-2 text-xs font-medium transition-colors ${
              activeTab === 'gsc'
                ? 'bg-indigo-500 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            Connect Search Console (Easy Guide)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className={`rounded-lg py-2 text-xs font-medium transition-colors ${
              activeTab === 'audit'
                ? 'bg-indigo-500 text-white'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            SEO Status &amp; Search Preview
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-5 space-y-5">
          {activeTab === 'gsc' ? (
            <>
              {/* Step 1: Site URL */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-indigo-300">
                    Step 1 — Open Google Search Console &amp; enter your site URL
                  </span>
                  <a
                    href="https://search.google.com/search-console/welcome"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400 transition-colors whitespace-nowrap"
                  >
                    <span>Open Search Console</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                <p className="text-xs text-slate-400">
                  In Search Console, choose <strong className="text-slate-200">URL prefix</strong> (easiest — no DNS setup needed) and paste your live web address:
                </p>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    aria-label="Your website URL"
                    value={siteUrl}
                    onChange={(e) => setSiteUrl(e.target.value)}
                    className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopy('url', normalizedUrl)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 shrink-0"
                  >
                    {copiedId === 'url' ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === 'url' ? 'Copied' : 'Copy URL'}</span>
                  </button>
                </div>
              </div>

              {/* Step 2: Paste Verification Code */}
              <div className="space-y-2.5 pt-4 border-t border-slate-800">
                <span className="block text-xs font-semibold text-indigo-300">
                  Step 2 — Choose &ldquo;HTML tag&rdquo; and paste your verification code here
                </span>
                <p className="text-xs text-slate-400">
                  Google gives you a tag like <code className="text-slate-300 font-mono">&lt;meta name=&quot;google-site-verification&quot; content=&quot;...&quot; /&gt;</code>. Paste the whole tag or just the code below:
                </p>
                <input
                  type="text"
                  aria-label="Paste Google verification code or meta tag"
                  placeholder='Paste code or full <meta name="google-site-verification" ...> tag'
                  value={verificationInput}
                  onChange={(e) => setVerificationInput(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
                />

                {/* Option A: Env var (Zero code edit) */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">
                      Option A (Fastest): Set Environment Secret / Variable
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('env', envVarLine)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                    >
                      {copiedId === 'env' ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === 'env' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <code className="block rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-2 text-[11px] font-mono text-indigo-300 break-all">
                    {envVarLine}
                  </code>
                </div>

                {/* Option B: HTML Meta Tag or Verification File */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-200">
                      Option B: Paste into <code className="font-mono text-slate-300">index.html &lt;head&gt;</code> or Download File
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy('meta', gscMetaTag)}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                      >
                        {copiedId === 'meta' ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === 'meta' ? 'Copied' : 'Copy Tag'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={!cleanToken}
                        onClick={() =>
                          downloadTextFile(
                            gscHtmlFile.filename,
                            gscHtmlFile.content,
                            'text/html'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-500/20 border border-indigo-500/40 px-2 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/30 disabled:opacity-40"
                      >
                        <Download className="h-3 w-3" />
                        <span>.html File</span>
                      </button>
                    </div>
                  </div>
                  <code className="block rounded-lg bg-slate-900 border border-slate-800 px-2.5 py-2 text-[11px] font-mono text-slate-300 break-all">
                    {gscMetaTag}
                  </code>
                </div>
              </div>

              {/* Step 3: Submit Sitemap */}
              <div className="space-y-2.5 pt-4 border-t border-slate-800">
                <span className="block text-xs font-semibold text-indigo-300">
                  Step 3 — Click &ldquo;Verify&rdquo;, then submit your Sitemap
                </span>
                <p className="text-xs text-slate-400">
                  After republishing/redeploying and clicking <strong className="text-slate-200">Verify</strong>, go to <strong className="text-slate-200">Sitemaps</strong> in Search Console and enter <code className="font-mono text-indigo-300">sitemap.xml</code>. Ready-made files are already included at <code className="font-mono text-slate-300">/sitemap.xml</code> and <code className="font-mono text-slate-300">/robots.txt</code>.
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        'sitemap.xml',
                        sitemapXml,
                        'application/xml'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download sitemap.xml</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile('robots.txt', robotsTxt, 'text/plain')
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download robots.txt</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Google Search Snippet Preview */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  Google Search Snippet Preview
                </span>
                <div className="rounded-xl border border-slate-800 bg-white p-4 text-slate-900 space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                      F
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-800 leading-tight">
                        FrameCraft Studio
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {normalizedUrl}
                      </div>
                    </div>
                  </div>
                  <div className="pt-0.5 text-base font-medium text-[#1a0dab] leading-snug">
                    {metaSnapshot.title}
                  </div>
                  <p className="text-xs text-[#4d5156] leading-relaxed">
                    {metaSnapshot.description}
                  </p>
                </div>
              </div>

              {/* Live SEO Health Checks */}
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
                  <span className="text-xs font-semibold text-slate-300">
                    Technical SEO Checks
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    {metaSnapshot.gscMetaPresent
                      ? 'Search Console tag active'
                      : 'Add verification code in Setup tab'}
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                  {checklist.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center gap-2.5 shrink-0">
                        {item.status === 'pass' ? (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-emerald-400"
                            aria-hidden="true"
                          />
                        ) : item.status === 'warn' ? (
                          <AlertTriangle
                            className="h-4 w-4 shrink-0 text-amber-400"
                            aria-hidden="true"
                          />
                        ) : (
                          <Search
                            className="h-4 w-4 shrink-0 text-slate-400"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-medium text-slate-200">
                          {item.label}
                        </span>
                      </div>
                      <span className="pl-6.5 sm:pl-0 text-[11px] text-slate-400 sm:text-right break-words">
                        {item.detail}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
