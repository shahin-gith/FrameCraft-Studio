import React from 'react';
import {
  Brush,
  CopyCheck,
  Crop,
  Eraser,
  Pipette,
  RotateCcw,
  Wand2,
} from 'lucide-react';
import { BG_COLOR_SWATCHES } from '../data/presets';
import { BgRemovalState, CanvasToolMode } from '../types/editor';

interface RemoveBgPanelProps {
  hasImage: boolean;
  photoCount: number;
  bgRemoval: BgRemovalState;
  toolMode: CanvasToolMode;
  onToggleRemoveBg: () => void;
  onSelectBgColor: (color: string) => void;
  onToleranceLive: (val: number) => void;
  onToleranceCommit: () => void;
  onFeatherLive: (val: number) => void;
  onFeatherCommit: () => void;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  onClearTouchUps: () => void;
  onApplyBgToAll?: () => void;
}

export const RemoveBgPanel: React.FC<RemoveBgPanelProps> = ({
  hasImage,
  photoCount,
  bgRemoval,
  toolMode,
  onToggleRemoveBg,
  onSelectBgColor,
  onToleranceLive,
  onToleranceCommit,
  onFeatherLive,
  onFeatherCommit,
  onChangeToolMode,
  onClearTouchUps,
  onApplyBgToAll,
}) => {
  const hasTouchUps =
    bgRemoval.extraSeeds.length > 0 || bgRemoval.strokes.length > 0;

  return (
    <div className="p-4 space-y-4 text-slate-100">
      {/* Main 1-Click Action */}
      <div className="space-y-2">
        <p className="text-xs text-slate-400 leading-relaxed">
          Remove photo background locally in your browser, then replace it with transparent or solid passport white.
        </p>

        <button
          type="button"
          disabled={!hasImage}
          onClick={onToggleRemoveBg}
          aria-pressed={bgRemoval.enabled}
          className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-40 disabled:pointer-events-none ${
            bgRemoval.enabled
              ? 'border border-indigo-400/60 bg-indigo-500/20 text-indigo-200 hover:bg-indigo-500/30'
              : 'bg-indigo-500 text-white hover:bg-indigo-400 active:bg-indigo-600'
          }`}
        >
          <Wand2 className="h-4 w-4" aria-hidden="true" />
          <span>
            {bgRemoval.enabled
              ? 'Restore Original Background'
              : 'Remove Background'}
          </span>
        </button>

        {photoCount > 1 && onApplyBgToAll && (
          <button
            type="button"
            disabled={!hasImage}
            onClick={onApplyBgToAll}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-700/90 bg-slate-950/60 px-3 py-2 text-[11px] font-medium text-indigo-300 hover:bg-indigo-500/15 hover:border-indigo-500/40 disabled:opacity-40 transition-colors"
          >
            <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Apply BG Settings to All {photoCount} Photos</span>
          </button>
        )}
      </div>

      {/* Replacement Background Color Swatches */}
      <div className="space-y-2 pt-3 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">
            New Background
          </span>
          <span className="text-[11px] font-mono text-slate-400">
            {bgRemoval.bgColor === 'transparent'
              ? 'Transparent'
              : bgRemoval.bgColor.toUpperCase()}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {BG_COLOR_SWATCHES.map((swatch) => {
            const active =
              bgRemoval.enabled &&
              bgRemoval.bgColor.toLowerCase() === swatch.value.toLowerCase();
            return (
              <button
                key={swatch.id}
                type="button"
                disabled={!hasImage}
                onClick={() => onSelectBgColor(swatch.value)}
                aria-pressed={active}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-[11px] transition-colors disabled:opacity-35 ${
                  active
                    ? 'border-indigo-400 bg-indigo-500/15 text-white font-medium'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 rounded-sm border border-slate-600 ${
                    swatch.value === 'transparent' ? 'canvas-checkerboard' : ''
                  }`}
                  style={
                    swatch.value === 'transparent'
                      ? undefined
                      : { backgroundColor: swatch.value }
                  }
                />
                <span className="truncate">{swatch.label}</span>
              </button>
            );
          })}

          <label
            className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] cursor-pointer transition-colors ${
              !hasImage ? 'opacity-35 pointer-events-none' : ''
            } border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-white`}
          >
            <input
              type="color"
              disabled={!hasImage}
              value={
                bgRemoval.bgColor === 'transparent'
                  ? '#ffffff'
                  : bgRemoval.bgColor
              }
              onChange={(e) => onSelectBgColor(e.target.value)}
              aria-label="Pick custom background color"
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
            />
            <span className="truncate">Custom</span>
          </label>
        </div>
      </div>

      {/* Strength & Smoothness Sliders */}
      <div className="space-y-3 pt-3 border-t border-slate-800/80">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="bg-tolerance" className="text-slate-300">
              Removal Strength
            </label>
            <span className="font-mono tabular-nums text-slate-400">
              {bgRemoval.tolerance}%
            </span>
          </div>
          <input
            id="bg-tolerance"
            type="range"
            min={10}
            max={90}
            step={1}
            disabled={!hasImage || !bgRemoval.enabled}
            value={bgRemoval.tolerance}
            onChange={(e) => onToleranceLive(Number(e.target.value))}
            onPointerUp={onToleranceCommit}
            onKeyUp={onToleranceCommit}
            className="studio-slider w-full disabled:opacity-40"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="bg-feather" className="text-slate-300">
              Edge Smoothness
            </label>
            <span className="font-mono tabular-nums text-slate-400">
              {bgRemoval.feather} px
            </span>
          </div>
          <input
            id="bg-feather"
            type="range"
            min={0}
            max={6}
            step={1}
            disabled={!hasImage || !bgRemoval.enabled}
            value={bgRemoval.feather}
            onChange={(e) => onFeatherLive(Number(e.target.value))}
            onPointerUp={onFeatherCommit}
            onKeyUp={onFeatherCommit}
            className="studio-slider w-full disabled:opacity-40"
          />
        </div>
      </div>

      {/* Touch-Up Brush & Magic Click Tools */}
      <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">
            Canvas Touch-Up
          </span>
          {hasTouchUps && (
            <button
              type="button"
              onClick={onClearTouchUps}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Clear Edits</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!hasImage}
            onClick={() => onChangeToolMode('crop')}
            aria-pressed={toolMode === 'crop'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35 ${
              toolMode === 'crop'
                ? 'border-indigo-400 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Crop className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Crop Box</span>
          </button>

          <button
            type="button"
            disabled={!hasImage || !bgRemoval.enabled}
            onClick={() => onChangeToolMode('pick-bg')}
            aria-pressed={toolMode === 'pick-bg'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35 ${
              toolMode === 'pick-bg'
                ? 'border-indigo-400 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Pipette className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Click BG Area</span>
          </button>

          <button
            type="button"
            disabled={!hasImage || !bgRemoval.enabled}
            onClick={() => onChangeToolMode('erase-bg')}
            aria-pressed={toolMode === 'erase-bg'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35 ${
              toolMode === 'erase-bg'
                ? 'border-indigo-400 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Erase Brush</span>
          </button>

          <button
            type="button"
            disabled={!hasImage || !bgRemoval.enabled}
            onClick={() => onChangeToolMode('restore-fg')}
            aria-pressed={toolMode === 'restore-fg'}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-medium transition-colors disabled:opacity-35 ${
              toolMode === 'restore-fg'
                ? 'border-indigo-400 bg-indigo-500/15 text-indigo-200'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <Brush className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Restore Brush</span>
          </button>
        </div>

        {toolMode !== 'crop' && (
          <p className="text-[11px] text-indigo-300">
            {toolMode === 'pick-bg'
              ? 'Tap any trapped background spot on the photo to remove it.'
              : toolMode === 'erase-bg'
                ? 'Paint over areas you want to erase from the background.'
                : 'Paint over parts of the subject you want to bring back.'}
          </p>
        )}
      </div>
    </div>
  );
};
