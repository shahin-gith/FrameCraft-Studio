import React, { useMemo, useState } from 'react';
import { Flame, GripVertical, Search, Sparkles, X } from 'lucide-react';
import { TEMPLATES } from '../data/templates';
import { PhotocardTemplate } from '../types/editor';
import {
  filterTemplates,
  TemplateFilterCategory,
} from '../utils/templateCatalog';

interface TemplateGalleryPanelProps {
  activeTemplateId: string | null;
  onSelectTemplate: (template: PhotocardTemplate) => void;
}

const TEMPLATE_CATEGORIES: { id: TemplateFilterCategory; label: string }[] = [
  { id: 'All', label: `All (${TEMPLATES.length})` },
  { id: 'Trending', label: 'Trending' },
  { id: 'Facebook', label: 'Facebook' },
  { id: 'YouTube', label: 'YouTube' },
  { id: 'Instagram', label: 'Instagram' },
  { id: 'TikTok & Reels', label: 'Reels / Shorts' },
  { id: 'Business & Sale', label: 'Business' },
  { id: 'News & Quotes', label: 'News & Quote' },
  { id: 'Greetings & Events', label: 'Greetings' },
];

const PAGE_SIZE = 24;

export const TemplateGalleryPanel: React.FC<TemplateGalleryPanelProps> = ({
  activeTemplateId,
  onSelectTemplate,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<TemplateFilterCategory>('All');
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    return filterTemplates(TEMPLATES, query, category);
  }, [query, category]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const visibleTemplates = useMemo(
    () => filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE),
    [filtered, safePage]
  );

  const handleCategoryChange = (cat: TemplateFilterCategory) => {
    setCategory(cat);
    setPage(0);
  };

  const handleQueryChange = (val: string) => {
    setQuery(val);
    setPage(0);
  };

  return (
    <div className="flex h-full min-h-[340px] lg:min-h-0 flex-col bg-slate-900">
      {/* Search + Category Filter */}
      <div className="shrink-0 border-b border-slate-800/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-200 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Photocard Templates</span>
          </span>
          <span className="font-mono tabular-nums text-[11px] text-indigo-300">
            {filtered.length} ready
          </span>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder="Search news, eid, sale, youtube, quote..."
            aria-label="Search 510+ templates"
            className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-1.5 pl-8 pr-7 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label="Clear template search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="flex flex-wrap gap-1"
          role="tablist"
          aria-label="Template categories"
        >
          {TEMPLATE_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleCategoryChange(cat.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-indigo-500 text-white'
                    : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {cat.id === 'Trending' && (
                  <Flame className="h-3 w-3 text-amber-400" aria-hidden="true" />
                )}
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-[11px] text-slate-400">
          Click or drag any template onto the canvas
        </p>
      </div>

      {/* Paginated Lightweight Template Grid (Fast on Low-Config PCs) */}
      <div className="flex-1 overflow-y-auto studio-scroll p-2.5">
        {visibleTemplates.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-xs text-slate-400">
              No templates match &ldquo;{query}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('All');
                setPage(0);
              }}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Reset template filter
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {visibleTemplates.map((tpl) => {
              const isActive = activeTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/x-framecraft-element',
                      JSON.stringify({ kind: 'template', templateId: tpl.id })
                    );
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onSelectTemplate(tpl)}
                  aria-pressed={isActive}
                  className={`group text-left rounded-xl border p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-500/15'
                      : 'border-slate-800 bg-slate-950/60 hover:border-slate-600 hover:bg-slate-800/40'
                  }`}
                >
                  {/* Lightweight SVG/CSS Miniature Preview (No heavy network images) */}
                  <div
                    className="relative aspect-[4/3] w-full overflow-hidden rounded-lg p-2 flex flex-col justify-between"
                    style={{
                      background: `linear-gradient(135deg, ${tpl.palette.primary}, ${tpl.palette.secondary})`,
                    }}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide truncate max-w-[78%]"
                        style={{
                          backgroundColor: tpl.palette.badgeBg,
                          color: tpl.palette.badgeText,
                        }}
                      >
                        {tpl.badgeText}
                      </span>
                      <GripVertical
                        className="h-3 w-3 opacity-0 group-hover:opacity-75 transition-opacity shrink-0"
                        style={{ color: tpl.palette.text }}
                        aria-hidden="true"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <div
                        className="text-[10px] font-bold leading-tight line-clamp-2"
                        style={{ color: tpl.palette.text }}
                      >
                        {tpl.headlineText}
                      </div>
                      <div
                        className="h-0.5 w-8 rounded-full"
                        style={{ backgroundColor: tpl.palette.accent }}
                      />
                    </div>
                  </div>

                  {/* Clean Metadata */}
                  <div className="mt-1.5 px-0.5">
                    <div className="text-[11px] font-medium text-slate-200 truncate">
                      {tpl.name}
                    </div>
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-400">
                      <span>
                        {tpl.width}×{tpl.height}
                      </span>
                      <span>{tpl.aspectLabel}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="shrink-0 border-t border-slate-800/80 bg-slate-900/95 px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-35"
          >
            Prev
          </button>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            Page {safePage + 1}/{totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-35"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
};
