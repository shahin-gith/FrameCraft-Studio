import React from 'react';
import {
  Download,
  Eye,
  Globe,
  ImagePlus,
  Redo2,
  Sparkles,
  Undo2,
  Upload,
} from 'lucide-react';
import { ImageSourceMeta } from '../types/editor';
import { formatBytes } from '../utils/editorMath';

interface TopBarProps {
  hasImage: boolean;
  imageMeta: ImageSourceMeta | null;
  photoCount: number;
  activePhotoIndex: number;
  canUndo: boolean;
  canRedo: boolean;
  isComparing: boolean;
  isExporting: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  onToggleCompare: () => void;
  onUploadClick: () => void;
  onLoadSample: (sampleIndex?: number) => void;
  onExport: () => void;
  onOpenSeoTools: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  hasImage,
  imageMeta,
  photoCount,
  activePhotoIndex,
  canUndo,
  canRedo,
  isComparing,
  isExporting,
  onUndo,
  onRedo,
  onCompareStart,
  onCompareEnd,
  onToggleCompare,
  onUploadClick,
  onLoadSample,
  onExport,
  onOpenSeoTools,
}) => {
  return (
    <>
      {/* Desktop Studio Header (>= 1024px) */}
      <header className="hidden lg:flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-800/80 bg-slate-900 px-5">
        {/* Zone 1: Single-line Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
            <svg
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 2v14a2 2 0 0 0 2 2h14" />
              <path d="M18 22V8a2 2 0 0 0-2-2H2" />
            </svg>
          </div>
          <span className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            FrameCraft Studio
          </span>
        </div>

        {/* Zone 2: Studio Workspace Controls */}
        <nav
          aria-label="Workspace actions"
          className="flex items-center gap-2 text-sm"
        >
          <button
            type="button"
            onClick={onUploadClick}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{hasImage ? 'Add Photos' : 'Upload Photos'}</span>
          </button>

          <button
            type="button"
            onClick={() => onLoadSample(0)}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Sample Photo</span>
          </button>

          <div className="mx-1 h-4 w-px bg-slate-800" aria-hidden="true" />

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Undo</span>
          </button>

          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Redo</span>
          </button>

          <button
            type="button"
            onClick={onOpenSeoTools}
            aria-label="SEO & Google Search Console"
            title="SEO Status & Connect Google Search Console"
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-500"
          >
            <Globe className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Google SEO</span>
          </button>

          {hasImage && imageMeta && (
            <>
              <div className="mx-1 h-4 w-px bg-slate-800" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-xs text-slate-400 font-mono tabular-nums whitespace-nowrap max-w-[300px] truncate">
                {photoCount > 1 && (
                  <>
                    <span className="text-indigo-300 font-semibold">
                      {activePhotoIndex + 1}/{photoCount}
                    </span>
                    <span aria-hidden="true">·</span>
                  </>
                )}
                <span className="truncate text-slate-300">{imageMeta.name}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {imageMeta.naturalWidth}×{imageMeta.naturalHeight}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatBytes(imageMeta.originalBytes)}</span>
              </div>
            </>
          )}
        </nav>

        {/* Zone 3: Compare & Primary Export Action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={!hasImage}
            onPointerDown={onCompareStart}
            onPointerUp={onCompareEnd}
            onPointerLeave={onCompareEnd}
            onPointerCancel={onCompareEnd}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault();
                onCompareStart();
              }
            }}
            onKeyUp={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                onCompareEnd();
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 disabled:pointer-events-none select-none focus-visible:outline-2 focus-visible:outline-indigo-500 ${
              isComparing
                ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800 hover:border-slate-600'
            }`}
            title="Hold to view original image"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isComparing ? 'Original' : 'Before / After'}</span>
          </button>

          <button
            type="button"
            disabled={!hasImage || isExporting}
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-indigo-400"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isExporting ? 'Exporting...' : 'Export Image'}</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Header (< 1024px) — 52px tall */}
      <header className="flex lg:hidden h-[52px] shrink-0 items-center justify-between gap-1 border-b border-slate-800/80 bg-slate-900 px-2">
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onUploadClick}
            aria-label="New Image"
            className="inline-flex min-h-[44px] w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 active:bg-slate-700 transition-colors"
          >
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            className="inline-flex min-h-[44px] w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            className="inline-flex min-h-[44px] w-8 items-center justify-center rounded-lg text-slate-200 hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenSeoTools}
            aria-label="Google SEO"
            title="SEO & Google Search Console"
            className="inline-flex min-h-[44px] w-8 items-center justify-center rounded-lg text-indigo-300 hover:bg-slate-800 transition-colors"
          >
            <Globe className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <span className="text-[13px] font-semibold tracking-tight text-slate-100 whitespace-nowrap truncate min-w-0">
          FrameCraft
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={!hasImage}
            onClick={onToggleCompare}
            aria-label="Toggle Before and After"
            aria-pressed={isComparing}
            className={`inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap ${
              isComparing
                ? 'border-indigo-400 bg-indigo-500/20 text-indigo-200'
                : 'border-slate-700 bg-slate-800 text-slate-200'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">
              {isComparing ? 'Orig' : 'Compare'}
            </span>
          </button>

          <button
            type="button"
            disabled={!hasImage || isExporting}
            onClick={onExport}
            aria-label="Export Image"
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg bg-indigo-500 px-2.5 text-xs font-semibold text-white hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export</span>
          </button>
        </div>
      </header>
    </>
  );
};
