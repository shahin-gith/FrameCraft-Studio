import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CopyCheck,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  RotateCcw,
  RotateCw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { QUICK_FILTERS } from '../data/presets';
import {
  Adjustments,
  ExportFormat,
  FilterId,
  ImageSourceMeta,
  SizeUnit,
  TransformState,
} from '../types/editor';
import { buildExportFilename, formatBytes } from '../utils/editorMath';

export type InspectorSection = 'crop' | 'edit' | 'save' | 'adjust-only' | 'filters-only';

interface AdjustmentsPanelProps {
  section: InspectorSection;
  hasImage: boolean;
  photoCount: number;
  imageMeta: ImageSourceMeta | null;
  adjustments: Adjustments;
  transform: TransformState;
  filter: FilterId;
  cropAspectLocked: boolean;
  outputWidth: number;
  outputHeight: number;
  activePresetSlug: string | null;
  activePresetName: string | null;
  exportFormat: ExportFormat;
  quality: number;
  targetSizeEnabled: boolean;
  targetSizeValue: number;
  targetSizeUnit: SizeUnit;
  estimatedBytes: number | null;
  isEstimating: boolean;
  underTargetLimit: boolean;
  isExporting: boolean;
  isBatchExporting: boolean;
  lowPcMode: boolean;
  onToggleLowPcMode: () => void;
  onAutoEnhance: () => void;
  onAdjustmentLive: (key: keyof Adjustments, value: number) => void;
  onAdjustmentCommit: () => void;
  onResetAdjustments: () => void;
  onRotate90: (delta: 90 | -90) => void;
  onFlip: (axis: 'h' | 'v') => void;
  onStraightenLive: (deg: number) => void;
  onStraightenCommit: () => void;
  onToggleCropLock: () => void;
  onResetCrop: () => void;
  onSelectFilter: (filter: FilterId) => void;
  onChangeFormat: (format: ExportFormat) => void;
  onChangeQuality: (quality: number) => void;
  onToggleTargetSize: (enabled: boolean) => void;
  onChangeTargetValue: (value: number) => void;
  onChangeTargetUnit: (unit: SizeUnit) => void;
  onAutoOptimize: () => void;
  onExport: () => void;
  onApplyLookToAll?: () => void;
  onApplyExportToAll?: () => void;
  onExportAllZip?: () => void;
}

const BASIC_SLIDERS: {
  key: keyof Adjustments;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}[] = [
  { key: 'brightness', label: 'Brightness', min: -100, max: 100, step: 1 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100, step: 1 },
  { key: 'saturation', label: 'Color (Saturation)', min: -100, max: 100, step: 1 },
  { key: 'exposure', label: 'Exposure', min: -100, max: 100, step: 1 },
  { key: 'sharpness', label: 'Sharpness', min: 0, max: 100, step: 1 },
  { key: 'blur', label: 'Blur', min: 0, max: 20, step: 0.5, unit: 'px' },
];

const PRO_SLIDERS: {
  key: keyof Adjustments;
  label: string;
  min: number;
  max: number;
  step: number;
}[] = [
  { key: 'highlights', label: 'Highlights', min: -100, max: 100, step: 1 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100, step: 1 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100, step: 1 },
  { key: 'temperature', label: 'Temperature (Warm/Cool)', min: -100, max: 100, step: 1 },
  { key: 'tint', label: 'Tint (Green/Magenta)', min: -100, max: 100, step: 1 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 100, step: 1 },
  { key: 'fade', label: 'Matte Fade', min: 0, max: 60, step: 1 },
  { key: 'grain', label: 'Film Grain', min: 0, max: 40, step: 1 },
];

export const AdjustmentsPanel: React.FC<AdjustmentsPanelProps> = ({
  section,
  hasImage,
  photoCount,
  imageMeta,
  adjustments,
  transform,
  filter,
  cropAspectLocked,
  outputWidth,
  outputHeight,
  activePresetSlug,
  activePresetName,
  exportFormat,
  quality,
  targetSizeEnabled,
  targetSizeValue,
  targetSizeUnit,
  estimatedBytes,
  isEstimating,
  underTargetLimit,
  isExporting,
  isBatchExporting,
  lowPcMode,
  onToggleLowPcMode,
  onAutoEnhance,
  onAdjustmentLive,
  onAdjustmentCommit,
  onResetAdjustments,
  onRotate90,
  onFlip,
  onStraightenLive,
  onStraightenCommit,
  onToggleCropLock,
  onResetCrop,
  onSelectFilter,
  onChangeFormat,
  onChangeQuality,
  onToggleTargetSize,
  onChangeTargetValue,
  onChangeTargetUnit,
  onAutoOptimize,
  onExport,
  onApplyLookToAll,
  onApplyExportToAll,
  onExportAllZip,
}) => {
  const [showProSliders, setShowProSliders] = useState(true);

  const showTransform = section === 'crop' || section === 'edit';
  const showFilters = section === 'edit' || section === 'filters-only';
  const showAdjust = section === 'edit' || section === 'adjust-only';
  const showCompress = section === 'save';

  const outputFilename = buildExportFilename(
    activePresetSlug,
    outputWidth,
    outputHeight,
    exportFormat
  );

  return (
    <div className="flex flex-col divide-y divide-slate-800/80 text-slate-100">
      {/* Quick Auto-Enhance + Low-PC Fast Mode Strip */}
      {showAdjust && (
        <div className="p-3.5 flex items-center justify-between gap-2 bg-slate-950/35">
          <button
            type="button"
            disabled={!hasImage}
            onClick={onAutoEnhance}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Auto Enhance</span>
          </button>

          <button
            type="button"
            onClick={onToggleLowPcMode}
            aria-pressed={lowPcMode}
            title="Uses lighter preview resolution during slider drags for smooth editing on low-config PCs"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors whitespace-nowrap ${
              lowPcMode
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{lowPcMode ? 'Fast PC' : 'HD View'}</span>
          </button>
        </div>
      )}

      {/* Transform & Crop Controls */}
      {showTransform && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300">
              Rotate &amp; Flip
            </span>
            {section === 'crop' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onToggleCropLock}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    cropAspectLocked
                      ? 'bg-indigo-500/20 text-indigo-300'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {cropAspectLocked ? 'Aspect Locked' : 'Freeform'}
                </button>
                <button
                  type="button"
                  onClick={onResetCrop}
                  className="rounded-md bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white"
                >
                  Reset Crop
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              disabled={!hasImage}
              onClick={() => onRotate90(-90)}
              aria-label="Rotate 90 degrees left"
              className="flex flex-col items-center justify-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 py-2 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>-90°</span>
            </button>
            <button
              type="button"
              disabled={!hasImage}
              onClick={() => onRotate90(90)}
              aria-label="Rotate 90 degrees right"
              className="flex flex-col items-center justify-center gap-1 rounded-lg border border-slate-800 bg-slate-950/60 py-2 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-35 transition-colors"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>+90°</span>
            </button>
            <button
              type="button"
              disabled={!hasImage}
              onClick={() => onFlip('h')}
              aria-label="Flip horizontally"
              aria-pressed={transform.flipH}
              className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] transition-colors disabled:opacity-35 ${
                transform.flipH
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Flip H</span>
            </button>
            <button
              type="button"
              disabled={!hasImage}
              onClick={() => onFlip('v')}
              aria-label="Flip vertically"
              aria-pressed={transform.flipV}
              className={`flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] transition-colors disabled:opacity-35 ${
                transform.flipV
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Flip V</span>
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`straighten-${section}`} className="text-slate-300">
                Straighten Angle
              </label>
              <span className="font-mono tabular-nums text-slate-400">
                {transform.straighten > 0 ? `+${transform.straighten}°` : `${transform.straighten}°`}
              </span>
            </div>
            <input
              id={`straighten-${section}`}
              type="range"
              min={-45}
              max={45}
              step={1}
              disabled={!hasImage}
              value={transform.straighten}
              onChange={(e) => onStraightenLive(Number(e.target.value))}
              onPointerUp={onStraightenCommit}
              onKeyUp={onStraightenCommit}
              className="studio-slider w-full disabled:opacity-40"
            />
          </div>
        </div>
      )}

      {/* Quick Filters */}
      {showFilters && (
        <div className="p-4 space-y-2.5">
          <span className="block text-xs font-semibold text-slate-300">
            Creative Filters ({QUICK_FILTERS.length})
          </span>
          <div className="grid grid-cols-3 gap-1.5">
            {QUICK_FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  disabled={!hasImage}
                  onClick={() => onSelectFilter(f.id)}
                  aria-pressed={active}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-1.5 text-[11px] transition-colors disabled:opacity-35 ${
                    active
                      ? 'border-indigo-500 bg-indigo-500/15 text-white font-medium'
                      : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  <span
                    className="h-4 w-full rounded-sm bg-gradient-to-br from-amber-400 via-indigo-500 to-cyan-500"
                    style={{ filter: f.cssPreview }}
                    aria-hidden="true"
                  />
                  <span className="w-full text-center truncate">
                    {f.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Light, Color & Advanced Pro Tone */}
      {showAdjust && (
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">
              Light &amp; Color
            </span>
            <div className="flex items-center gap-2.5">
              {photoCount > 1 && onApplyLookToAll && (
                <button
                  type="button"
                  disabled={!hasImage}
                  onClick={onApplyLookToAll}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 disabled:opacity-35 transition-colors"
                >
                  <CopyCheck className="h-3 w-3" aria-hidden="true" />
                  <span>Apply to All</span>
                </button>
              )}
              <button
                type="button"
                disabled={!hasImage}
                onClick={onResetAdjustments}
                className="text-xs font-medium text-slate-400 hover:text-slate-200 disabled:opacity-35 transition-colors"
              >
                Reset
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {BASIC_SLIDERS.map((item) => {
              const val = adjustments[item.key];
              return (
                <div key={item.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={`adj-${item.key}-${section}`}
                      className="text-slate-300"
                    >
                      {item.label}
                    </label>
                    <span className="font-mono tabular-nums text-slate-400">
                      {val > 0 && item.min < 0 ? `+${val}` : val}
                      {item.unit ?? ''}
                    </span>
                  </div>
                  <input
                    id={`adj-${item.key}-${section}`}
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={item.step}
                    disabled={!hasImage}
                    value={val}
                    onChange={(e) =>
                      onAdjustmentLive(item.key, Number(e.target.value))
                    }
                    onPointerUp={onAdjustmentCommit}
                    onKeyUp={onAdjustmentCommit}
                    className="studio-slider w-full disabled:opacity-40"
                  />
                </div>
              );
            })}
          </div>

          {/* Collapsible Advanced Pro Tone & Effects */}
          <div className="pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setShowProSliders((v) => !v)}
              aria-expanded={showProSliders}
              className="w-full flex items-center justify-between py-1 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
            >
              <span>Advanced Pro Tone &amp; Effects</span>
              {showProSliders ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {showProSliders && (
              <div className="mt-2.5 space-y-2.5">
                {PRO_SLIDERS.map((item) => {
                  const val = adjustments[item.key];
                  return (
                    <div key={item.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor={`adj-pro-${item.key}-${section}`}
                          className="text-slate-300"
                        >
                          {item.label}
                        </label>
                        <span className="font-mono tabular-nums text-slate-400">
                          {val > 0 && item.min < 0 ? `+${val}` : val}
                        </span>
                      </div>
                      <input
                        id={`adj-pro-${item.key}-${section}`}
                        type="range"
                        min={item.min}
                        max={item.max}
                        step={item.step}
                        disabled={!hasImage}
                        value={val}
                        onChange={(e) =>
                          onAdjustmentLive(item.key, Number(e.target.value))
                        }
                        onPointerUp={onAdjustmentCommit}
                        onKeyUp={onAdjustmentCommit}
                        className="studio-slider w-full disabled:opacity-40"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Smart Target Size Compressor & Export */}
      {showCompress && (
        <div className="p-4 space-y-4">
          {activePresetName && (
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Selected Preset</span>
              <span className="font-medium text-indigo-300 truncate max-w-[160px]">
                {activePresetName}
              </span>
            </div>
          )}

          {/* Format Segmented Control */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">
              File Format
            </span>
            <div
              className="grid grid-cols-3 gap-1 rounded-lg bg-slate-950 p-1 border border-slate-800/80"
              role="group"
              aria-label="Export file format"
            >
              {(['jpg', 'png', 'webp'] as ExportFormat[]).map((fmt) => {
                const active = exportFormat === fmt;
                return (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onChangeFormat(fmt)}
                    aria-pressed={active}
                    className={`rounded-md py-1.5 text-xs font-semibold uppercase transition-colors ${
                      active
                        ? 'bg-indigo-500 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fmt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={`quality-${section}`} className="text-slate-300">
                Image Quality
              </label>
              <span className="font-mono tabular-nums text-slate-300">
                {exportFormat === 'png' ? 'Lossless (PNG)' : `${quality}%`}
              </span>
            </div>
            <input
              id={`quality-${section}`}
              type="range"
              min={10}
              max={100}
              step={1}
              disabled={!hasImage || exportFormat === 'png'}
              value={quality}
              onChange={(e) => onChangeQuality(Number(e.target.value))}
              className="studio-slider w-full disabled:opacity-40"
            />
          </div>

          {/* Target Max File Size */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`target-toggle-${section}`}
                className="flex items-center gap-2 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <input
                  id={`target-toggle-${section}`}
                  type="checkbox"
                  checked={targetSizeEnabled}
                  onChange={(e) => onToggleTargetSize(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-700 bg-slate-900 accent-indigo-500"
                />
                <span>Limit Max File Size</span>
              </label>

              <button
                type="button"
                disabled={!hasImage || !targetSizeEnabled}
                onClick={onAutoOptimize}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-500/15 border border-indigo-500/30 px-2 py-1 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/25 disabled:opacity-35 transition-colors"
              >
                <Wand2 className="h-3 w-3" aria-hidden="true" />
                <span>Auto-Fit</span>
              </button>
            </div>

            {targetSizeEnabled && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={50000}
                  aria-label="Target max file size value"
                  value={targetSizeValue}
                  onChange={(e) =>
                    onChangeTargetValue(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
                <div className="grid grid-cols-2 rounded-lg border border-slate-800 bg-slate-900 p-0.5 shrink-0">
                  {(['KB', 'MB'] as SizeUnit[]).map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => onChangeTargetUnit(u)}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                        targetSizeUnit === u
                          ? 'bg-indigo-500 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* File Size Comparison & Status */}
          {hasImage && (
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between text-slate-400">
                <span>Original file</span>
                <span className="font-mono tabular-nums text-slate-300">
                  {imageMeta ? formatBytes(imageMeta.originalBytes) : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-300 font-medium">
                  Output size
                </span>
                <span className="font-mono tabular-nums font-semibold text-slate-100">
                  {isEstimating
                    ? 'Calculating...'
                    : estimatedBytes !== null
                      ? formatBytes(estimatedBytes)
                      : '—'}
                </span>
              </div>

              {targetSizeEnabled && estimatedBytes !== null && !isEstimating && (
                <div
                  className={`flex items-center gap-1.5 text-[11px] font-medium ${
                    underTargetLimit ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {underTargetLimit ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Under {targetSizeValue} {targetSizeUnit} limit
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Exceeds {targetSizeValue} {targetSizeUnit} — switch to JPG/WebP
                      </span>
                    </>
                  )}
                </div>
              )}

              <div className="pt-1 text-[11px] font-mono text-slate-400 truncate">
                {outputFilename}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <button
              type="button"
              disabled={!hasImage || isExporting}
              onClick={onExport}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>
                {isExporting
                  ? 'Saving Photo...'
                  : `Download ${exportFormat.toUpperCase()} (${outputWidth}×${outputHeight})`}
              </span>
            </button>

            {photoCount > 1 && onExportAllZip && (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={!hasImage || isBatchExporting}
                  onClick={onExportAllZip}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isBatchExporting
                      ? 'Building ZIP...'
                      : `Export All ${photoCount} Photos (.zip)`}
                  </span>
                </button>
                {onApplyExportToAll && (
                  <button
                    type="button"
                    disabled={!hasImage}
                    onClick={onApplyExportToAll}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-1.5 text-[11px] font-medium text-indigo-300 hover:border-indigo-500/40 hover:bg-indigo-500/10 transition-colors"
                  >
                    <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Apply Format &amp; Limit to All {photoCount}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
