import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  CopyCheck,
  Download,
  Layers,
  Plus,
  User,
  X,
} from 'lucide-react';
import { BatchApplyScope, ImageSourceMeta } from '../types/editor';

export interface FilmstripItem {
  id: string;
  thumbUrl: string;
  meta: ImageSourceMeta;
  outputWidth: number;
  outputHeight: number;
  bgRemoved: boolean;
  filterActive: boolean;
}

interface BatchFilmstripProps {
  items: FilmstripItem[];
  activePhotoId: string | null;
  applyToAll: boolean;
  isBatchExporting: boolean;
  batchExportProgress: string | null;
  onSelectPhoto: (id: string) => void;
  onRemovePhoto: (id: string) => void;
  onAddPhotosClick: () => void;
  onLoadSampleBatch: () => void;
  onToggleApplyToAll: (enabled: boolean) => void;
  onApplyScopeToAll: (scope: BatchApplyScope) => void;
  onExportAllZip: () => void;
}

const APPLY_MENU_OPTIONS: {
  scope: BatchApplyScope;
  label: string;
  detail: string;
}[] = [
  {
    scope: 'preset',
    label: 'Preset & Output Size',
    detail: 'Same dimensions & auto-crop to all',
  },
  {
    scope: 'bg',
    label: 'Background Removal',
    detail: 'Same BG color, strength & smoothness',
  },
  {
    scope: 'adjustments',
    label: 'Filters & Light',
    detail: 'Same filter, brightness & color sliders',
  },
  {
    scope: 'transform',
    label: 'Rotate & Flip',
    detail: 'Same rotation, straighten & mirror',
  },
  {
    scope: 'card',
    label: 'Photocard & Text Layers',
    detail: 'Same template, headlines, badges & scrim',
  },
  {
    scope: 'export',
    label: 'Format & Size Limit',
    detail: 'Same JPG/PNG/WebP & max KB/MB',
  },
  {
    scope: 'all',
    label: 'Everything (All Settings)',
    detail: 'Copy all current edits to every photo',
  },
];

export const BatchFilmstrip: React.FC<BatchFilmstripProps> = ({
  items,
  activePhotoId,
  applyToAll,
  isBatchExporting,
  batchExportProgress,
  onSelectPhoto,
  onRemovePhoto,
  onAddPhotosClick,
  onLoadSampleBatch,
  onToggleApplyToAll,
  onApplyScopeToAll,
  onExportAllZip,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  if (items.length === 0) return null;

  const isMulti = items.length > 1;

  return (
    <div
      data-testid="batch-filmstrip"
      className="relative z-20 shrink-0 border-b border-slate-800/80 bg-slate-900/95 px-2.5 py-1.5 lg:px-3.5 lg:py-2 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2"
    >
      {/* Left: Horizontal Thumbnails Queue + Add Photos */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <div
          role="listbox"
          aria-label="Loaded photos queue"
          className="flex items-center gap-1.5 overflow-x-auto studio-scroll py-0.5 pr-1 min-w-0"
        >
          {items.map((item, idx) => {
            const active = item.id === activePhotoId;
            return (
              <div
                key={item.id}
                className="relative shrink-0 group"
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  aria-label={`Select photo ${idx + 1}: ${item.meta.name}`}
                  title={`${item.meta.name} (${item.outputWidth}×${item.outputHeight})`}
                  onClick={() => onSelectPhoto(item.id)}
                  className={`relative flex items-center gap-1.5 rounded-lg border p-1 pr-5 transition-colors text-left ${
                    active
                      ? 'border-indigo-400 bg-indigo-500/15 text-white'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <div className="relative h-8 w-8 lg:h-9 lg:w-9 shrink-0 overflow-hidden rounded bg-slate-800">
                    <img
                      src={item.thumbUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-0 left-0 rounded-tr bg-slate-950/85 px-1 text-[9px] font-mono tabular-nums text-slate-200 leading-tight">
                      {idx + 1}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemovePhoto(item.id);
                  }}
                  aria-label={`Remove ${item.meta.name}`}
                  title={`Remove ${item.meta.name}`}
                  className={`absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900/90 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 transition-opacity ${
                    active ? 'opacity-100' : 'opacity-75 lg:opacity-0 lg:group-hover:opacity-100'
                  }`}
                >
                  <X className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAddPhotosClick}
          className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-dashed border-slate-700 bg-slate-950/60 px-2.5 py-2 text-[11px] font-medium text-slate-200 hover:border-indigo-400 hover:text-indigo-200 transition-colors whitespace-nowrap"
          title="Add one or more photos to batch"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add Photos</span>
        </button>

        {!isMulti && (
          <button
            type="button"
            onClick={onLoadSampleBatch}
            className="shrink-0 hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white transition-colors whitespace-nowrap"
          >
            <Layers className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Load 3 Samples</span>
          </button>
        )}
      </div>

      {/* Right: Shared ("All") vs Individual ("This Photo") Mode + Copy Menu + ZIP Export */}
      {isMulti && (
        <div className="flex items-center justify-between lg:justify-end gap-1.5 shrink-0">
          {/* Mode Switch: This Photo vs All Photos */}
          <div
            role="group"
            aria-label="Editing scope"
            className="inline-flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => onToggleApplyToAll(false)}
              aria-pressed={!applyToAll}
              title="Edit only the selected photo"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                !applyToAll
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <User className="h-3 w-3" aria-hidden="true" />
              <span>This Photo</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleApplyToAll(true)}
              aria-pressed={applyToAll}
              title="Apply every new edit to all loaded photos at once"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                applyToAll
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              <span>All ({items.length})</span>
            </button>
          </div>

          {/* Copy Current Photo Settings to All Dropdown */}
          <div className="relative shrink-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-slate-800 hover:border-slate-600 transition-colors whitespace-nowrap"
            >
              <CopyCheck className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
              <span>Copy to All</span>
              <ChevronDown className="h-3 w-3 text-slate-400" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Apply current photo edits to all photos"
                className="absolute right-0 mt-1.5 w-64 rounded-xl border border-slate-700/90 bg-slate-900 p-1.5 shadow-2xl z-50"
              >
                <div className="px-2.5 py-1.5 text-[11px] font-medium text-slate-400 border-b border-slate-800 mb-1">
                  Apply from active photo to all {items.length}
                </div>
                {APPLY_MENU_OPTIONS.map((opt) => (
                  <button
                    key={opt.scope}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onApplyScopeToAll(opt.scope);
                      setMenuOpen(false);
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-indigo-500/15 transition-colors"
                  >
                    <div className="text-xs font-medium text-slate-100">
                      {opt.label}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {opt.detail}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Batch Download All ZIP */}
          <button
            type="button"
            disabled={isBatchExporting}
            onClick={onExportAllZip}
            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
            title={`Download all ${items.length} edited photos as a ZIP`}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {isBatchExporting
                ? batchExportProgress || 'Zipping...'
                : `Save All (${items.length})`}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
