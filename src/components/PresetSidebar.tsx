import React, { useMemo, useState } from 'react';
import {
  Check,
  LayoutGrid,
  Lock,
  Search,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { PRESETS } from '../data/presets';
import {
  FilterCategory,
  LeftSidebarTab,
  PhotocardTemplate,
  Preset,
} from '../types/editor';
import {
  computeAspectLockedHeight,
  computeAspectLockedWidth,
  filterPresets,
} from '../utils/editorMath';
import { TemplateGalleryPanel } from './TemplateGalleryPanel';

interface PresetSidebarProps {
  activePresetId: string | null;
  activeTemplateId: string | null;
  outputWidth: number;
  outputHeight: number;
  initialTab?: LeftSidebarTab;
  onSelectPreset: (preset: Preset) => void;
  onApplyCustomSize: (width: number, height: number) => void;
  onSelectTemplate: (template: PhotocardTemplate) => void;
  onMakeWhiteBackground?: () => void;
}

const CATEGORIES: { id: FilterCategory; label: string }[] = [
  { id: 'All', label: 'All' },
  { id: 'Passport', label: 'Passport' },
  { id: 'YouTube', label: 'YouTube' },
  { id: 'Facebook', label: 'Facebook' },
  { id: 'Google Play', label: 'Play Store' },
  { id: 'Instagram & Social', label: 'Social' },
  { id: 'Official & Web', label: 'Web' },
  { id: 'Custom', label: 'Custom' },
];

export const PresetSidebar: React.FC<PresetSidebarProps> = ({
  activePresetId,
  activeTemplateId,
  outputWidth,
  outputHeight,
  initialTab = 'presets',
  onSelectPreset,
  onApplyCustomSize,
  onSelectTemplate,
  onMakeWhiteBackground,
}) => {
  const [sidebarTab, setSidebarTab] = useState<LeftSidebarTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FilterCategory>('All');
  const [customWidth, setCustomWidth] = useState<number>(outputWidth || 1280);
  const [customHeight, setCustomHeight] = useState<number>(outputHeight || 720);
  const [lockCustomRatio, setLockCustomRatio] = useState<boolean>(true);
  const [lockedRatio, setLockedRatio] = useState<number>(
    outputWidth > 0 && outputHeight > 0 ? outputWidth / outputHeight : 16 / 9
  );

  const filtered = useMemo(
    () => filterPresets(PRESETS, searchQuery, selectedCategory),
    [searchQuery, selectedCategory]
  );

  const handleToggleLock = () => {
    const next = !lockCustomRatio;
    setLockCustomRatio(next);
    if (next && customWidth > 0 && customHeight > 0) {
      setLockedRatio(customWidth / customHeight);
    }
  };

  const handleCustomWidthChange = (val: string) => {
    const num = Math.max(1, Math.min(8000, parseInt(val, 10) || 1));
    setCustomWidth(num);
    if (lockCustomRatio) {
      setCustomHeight(computeAspectLockedHeight(num, lockedRatio));
    }
  };

  const handleCustomHeightChange = (val: string) => {
    const num = Math.max(1, Math.min(8000, parseInt(val, 10) || 1));
    setCustomHeight(num);
    if (lockCustomRatio) {
      setCustomWidth(computeAspectLockedWidth(num, lockedRatio));
    }
  };

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    onApplyCustomSize(
      Math.max(16, Math.min(8000, customWidth)),
      Math.max(16, Math.min(8000, customHeight))
    );
  };

  return (
    <div className="flex h-full min-h-[340px] lg:min-h-0 flex-col bg-slate-900">
      {/* Top Switch: Sizes & Presets vs 510+ Trending Templates */}
      <div
        role="tablist"
        aria-label="Sizes or Photocard Templates"
        className="shrink-0 grid grid-cols-2 gap-1 border-b border-slate-800/80 bg-slate-950/60 p-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === 'presets'}
          onClick={() => setSidebarTab('presets')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            sidebarTab === 'presets'
              ? 'bg-indigo-500 text-white'
              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sizes &amp; Presets</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === 'templates'}
          onClick={() => setSidebarTab('templates')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
            sidebarTab === 'templates'
              ? 'bg-indigo-500 text-white'
              : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>510+ Templates</span>
        </button>
      </div>

      {sidebarTab === 'templates' ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <TemplateGalleryPanel
            activeTemplateId={activeTemplateId}
            onSelectTemplate={onSelectTemplate}
          />
        </div>
      ) : (
        <>
          {/* Search + Category Tabs */}
          <div className="shrink-0 border-b border-slate-800/80 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold tracking-wide text-slate-200">
                1. Pick Size or Preset
              </h2>
              <span className="text-xs font-mono tabular-nums text-indigo-300">
                {outputWidth} × {outputHeight}
              </span>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search passport, banner, 1080..."
                aria-label="Search social media and passport presets"
                className="w-full rounded-lg border border-slate-800 bg-slate-950/80 py-2 pl-8 pr-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear preset search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap gap-1"
              role="tablist"
              aria-label="Preset categories"
            >
              {CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-indigo-500 text-white'
                        : 'bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {selectedCategory === 'Passport' && onMakeWhiteBackground && (
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-indigo-200">
                  Need a clean white backdrop?
                </span>
                <button
                  type="button"
                  onClick={onMakeWhiteBackground}
                  className="shrink-0 rounded-md bg-indigo-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-400 transition-colors"
                >
                  Auto White BG
                </button>
              </div>
            )}
          </div>

          {/* Custom Size Panel */}
          {selectedCategory === 'Custom' ? (
            <form onSubmit={handleApplyCustom} className="p-4 space-y-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-100">
                  Custom Output Size
                </h3>
                <p className="text-xs text-slate-400">
                  Type your exact width &amp; height in pixels.
                </p>
              </div>

              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <div>
                  <label
                    htmlFor="custom-width-input"
                    className="block text-xs font-medium text-slate-400 mb-1"
                  >
                    Width (px)
                  </label>
                  <input
                    id="custom-width-input"
                    type="number"
                    min={16}
                    max={8000}
                    value={customWidth}
                    onChange={(e) => handleCustomWidthChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleToggleLock}
                  aria-label={lockCustomRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                  aria-pressed={lockCustomRatio}
                  title={lockCustomRatio ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                  className={`mb-0.5 flex h-[34px] w-[34px] items-center justify-center rounded-lg border transition-colors ${
                    lockCustomRatio
                      ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-300'
                      : 'border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {lockCustomRatio ? (
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                <div>
                  <label
                    htmlFor="custom-height-input"
                    className="block text-xs font-medium text-slate-400 mb-1"
                  >
                    Height (px)
                  </label>
                  <input
                    id="custom-height-input"
                    type="number"
                    min={16}
                    max={8000}
                    value={customHeight}
                    onChange={(e) => handleCustomHeightChange(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 transition-colors"
              >
                Apply Size ({customWidth} × {customHeight})
              </button>
            </form>
          ) : (
            /* Scrollable Presets List */
            <div className="flex-1 overflow-y-auto studio-scroll divide-y divide-slate-800/60">
              {filtered.length === 0 ? (
                <div className="p-6 text-center space-y-2">
                  <p className="text-xs text-slate-400">
                    No presets match &ldquo;{searchQuery}&rdquo;.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                    }}
                    className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    Show all presets
                  </button>
                </div>
              ) : (
                filtered.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCustomWidth(preset.width);
                        setCustomHeight(preset.height);
                        setLockedRatio(preset.width / preset.height);
                        onSelectPreset(preset);
                      }}
                      aria-pressed={isActive}
                      className={`w-full text-left px-3.5 py-2.5 transition-colors flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-indigo-500 ${
                        isActive
                          ? 'bg-indigo-500/15 text-white'
                          : 'hover:bg-slate-800/50 text-slate-200'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-[13px] font-medium truncate">
                          {preset.name}
                        </div>
                        {preset.subtitle && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {preset.subtitle}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                          <span className="text-slate-300">
                            {preset.width}×{preset.height}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{preset.aspectLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            Max {preset.maxSizeValue} {preset.maxSizeUnit}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-col items-end gap-1 pt-0.5">
                        <span className="text-[10px] font-medium text-slate-400">
                          {preset.category}
                        </span>
                        {isActive && (
                          <Check
                            className="h-3.5 w-3.5 text-indigo-400"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {selectedCategory !== 'Custom' && (
            <div className="shrink-0 border-t border-slate-800/80 p-3 bg-slate-900/90">
              <button
                type="button"
                onClick={() => setSelectedCategory('Custom')}
                className="w-full rounded-lg border border-slate-700/80 bg-slate-800/50 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 hover:border-slate-600 transition-colors"
              >
                Enter Custom Size (W × H)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
