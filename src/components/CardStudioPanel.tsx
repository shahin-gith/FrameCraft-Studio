import React, { useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  CopyCheck,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Lock,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import {
  CardElementDropPayload,
  PhotocardFontFamily,
  PhotocardLayer,
  ScrimOverlay,
} from '../types/editor';

interface CardStudioPanelProps {
  hasImage: boolean;
  photoCount: number;
  layers: PhotocardLayer[];
  selectedLayerId: string | null;
  scrimOverlay: ScrimOverlay;
  onSelectLayer: (id: string | null) => void;
  onAddQuickElement: (payload: Exclude<CardElementDropPayload, { kind: 'template' }>) => void;
  onAddOverlayImageFile: (file: File) => void;
  onUpdateLayer: (id: string, patch: Partial<PhotocardLayer>) => void;
  onDeleteLayer: (id: string) => void;
  onDuplicateLayer: (id: string) => void;
  onMoveLayerOrder: (id: string, direction: 'up' | 'down') => void;
  onClearAllLayers: () => void;
  onChangeScrim: (next: ScrimOverlay) => void;
  onApplyCardToAll?: () => void;
}

const TEXT_BLOCKS: {
  label: string;
  payload: Exclude<CardElementDropPayload, { kind: 'template' }>;
}[] = [
  { label: '+ Headline', payload: { kind: 'text', preset: 'headline' } },
  { label: '+ Subtext', payload: { kind: 'text', preset: 'subtext' } },
  { label: '+ Quote Box', payload: { kind: 'text', preset: 'quote' } },
  { label: '+ @Handle', payload: { kind: 'text', preset: 'handle' } },
];

const SHAPE_BLOCKS: {
  label: string;
  payload: Exclude<CardElementDropPayload, { kind: 'template' }>;
}[] = [
  {
    label: 'News Bar',
    payload: { kind: 'shape', shape: 'rounded-rect', name: 'News Lower Bar', fillColor: '#B91C1C' },
  },
  {
    label: 'Dark Box',
    payload: { kind: 'shape', shape: 'rounded-rect', name: 'Dark Card Box', fillColor: '#0F172A' },
  },
  {
    label: 'Card Border',
    payload: { kind: 'shape', shape: 'frame-border', name: 'Card Frame', fillColor: '#FACC15' },
  },
  {
    label: 'Divider',
    payload: { kind: 'shape', shape: 'divider', name: 'Accent Line', fillColor: '#F59E0B' },
  },
];

const BADGE_BLOCKS: {
  label: string;
  payload: Extract<CardElementDropPayload, { kind: 'badge' }>;
}[] = [
  {
    label: 'BREAKING',
    payload: { kind: 'badge', variant: 'breaking', label: 'BREAKING', bgColor: '#DC2626', textColor: '#FFFFFF' },
  },
  {
    label: 'LIVE',
    payload: { kind: 'badge', variant: 'live', label: 'LIVE', bgColor: '#EF4444', textColor: '#FFFFFF' },
  },
  {
    label: '50% OFF',
    payload: { kind: 'badge', variant: 'sale', label: '50% OFF', bgColor: '#F59E0B', textColor: '#0F172A' },
  },
  {
    label: 'WATCH NOW',
    payload: { kind: 'badge', variant: 'watch-now', label: 'WATCH NOW', bgColor: '#2563EB', textColor: '#FFFFFF' },
  },
  {
    label: 'NEW',
    payload: { kind: 'badge', variant: 'new', label: 'NEW', bgColor: '#10B981', textColor: '#022C22' },
  },
  {
    label: 'VERIFIED',
    payload: { kind: 'badge', variant: 'verified', label: 'VERIFIED', bgColor: '#6366F1', textColor: '#FFFFFF' },
  },
];

const QUICK_COLORS = [
  '#FFFFFF',
  '#FACC15',
  '#EF4444',
  '#38BDF8',
  '#10B981',
  '#0F172A',
];

const FONT_OPTIONS: { id: PhotocardFontFamily; label: string }[] = [
  { id: 'Plus Jakarta Sans', label: 'Modern Sans' },
  { id: 'Oswald', label: 'Impact Bold' },
  { id: 'Playfair Display', label: 'Editorial Serif' },
  { id: 'JetBrains Mono', label: 'Monospace' },
];

export const CardStudioPanel: React.FC<CardStudioPanelProps> = ({
  hasImage,
  photoCount,
  layers,
  selectedLayerId,
  scrimOverlay,
  onSelectLayer,
  onAddQuickElement,
  onAddOverlayImageFile,
  onUpdateLayer,
  onDeleteLayer,
  onDuplicateLayer,
  onMoveLayerOrder,
  onClearAllLayers,
  onChangeScrim,
  onApplyCardToAll,
}) => {
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const selectedLayer = layers.find((l) => l.id === selectedLayerId) ?? null;

  const setDragPayload = (
    e: React.DragEvent,
    payload: Exclude<CardElementDropPayload, { kind: 'template' }>
  ) => {
    e.dataTransfer.setData(
      'application/x-framecraft-element',
      JSON.stringify(payload)
    );
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <div className="flex flex-col divide-y divide-slate-800/80 text-slate-100">
      <input
        ref={logoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Upload logo or sticker image"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onAddOverlayImageFile(file);
          e.target.value = '';
        }}
      />

      {/* Drag & Drop Card Building Blocks */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Type className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
            <span>Drag or Click Elements</span>
          </span>
          {photoCount > 1 && onApplyCardToAll && (
            <button
              type="button"
              disabled={!hasImage}
              onClick={onApplyCardToAll}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-300 hover:text-indigo-200 disabled:opacity-35"
            >
              <CopyCheck className="h-3 w-3" aria-hidden="true" />
              <span>Copy Card to All</span>
            </button>
          )}
        </div>

        {/* Text Blocks */}
        <div className="grid grid-cols-2 gap-1.5">
          {TEXT_BLOCKS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!hasImage}
              draggable={hasImage}
              onDragStart={(e) => setDragPayload(e, item.payload)}
              onClick={() => onAddQuickElement(item.payload)}
              className="rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-2 text-xs font-medium text-slate-200 hover:border-indigo-500/50 hover:bg-indigo-500/10 disabled:opacity-35 transition-colors cursor-grab active:cursor-grabbing"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Shapes & Bars */}
        <div className="grid grid-cols-4 gap-1.5">
          {SHAPE_BLOCKS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={!hasImage}
              draggable={hasImage}
              onDragStart={(e) => setDragPayload(e, item.payload)}
              onClick={() => onAddQuickElement(item.payload)}
              className="rounded-lg border border-slate-800 bg-slate-950/60 px-1.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-indigo-500/50 hover:text-white disabled:opacity-35 transition-colors cursor-grab active:cursor-grabbing truncate"
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Trending Badges */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-medium text-slate-400">
            Badges &amp; Tags (Drag onto canvas)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {BADGE_BLOCKS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={!hasImage}
                draggable={hasImage}
                onDragStart={(e) => setDragPayload(e, item.payload)}
                onClick={() => onAddQuickElement(item.payload)}
                style={{
                  backgroundColor: item.payload.bgColor,
                  color: item.payload.textColor,
                }}
                className="rounded-md px-2 py-1 text-[10px] font-bold tracking-wide hover:opacity-90 disabled:opacity-35 transition-opacity cursor-grab active:cursor-grabbing"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Upload Logo / Watermark Layer */}
        <button
          type="button"
          disabled={!hasImage}
          onClick={() => logoInputRef.current?.click()}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-700 bg-slate-950/50 px-3 py-2 text-xs font-medium text-slate-200 hover:border-indigo-500/60 hover:bg-indigo-500/10 disabled:opacity-35 transition-colors"
        >
          <ImagePlus className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
          <span>Add Logo / Watermark / Sticker Image</span>
        </button>
      </div>

      {/* Background Scrim / Shadow Gradient */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-300">
            Photo Shadow Scrim
          </span>
          <span className="font-mono tabular-nums text-[11px] text-slate-400">
            {scrimOverlay.type === 'none'
              ? 'Off'
              : `${Math.round(scrimOverlay.opacity * 100)}%`}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {(['none', 'bottom', 'top', 'left-split', 'full'] as const).map((t) => (
            <button
              key={t}
              type="button"
              disabled={!hasImage}
              onClick={() => onChangeScrim({ ...scrimOverlay, type: t })}
              aria-pressed={scrimOverlay.type === t}
              className={`rounded-md py-1.5 text-[11px] font-medium capitalize transition-colors disabled:opacity-35 ${
                scrimOverlay.type === t
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
              }`}
            >
              {t === 'left-split' ? 'Left' : t}
            </button>
          ))}
        </div>

        {scrimOverlay.type !== 'none' && (
          <div className="flex items-center gap-2.5 pt-1">
            <input
              type="color"
              aria-label="Scrim tint color"
              value={scrimOverlay.color}
              onChange={(e) =>
                onChangeScrim({ ...scrimOverlay, color: e.target.value })
              }
              className="h-7 w-7 shrink-0 rounded border border-slate-700 bg-slate-900 cursor-pointer"
            />
            <input
              type="range"
              aria-label="Scrim opacity"
              min={0.1}
              max={0.95}
              step={0.05}
              value={scrimOverlay.opacity}
              onChange={(e) =>
                onChangeScrim({
                  ...scrimOverlay,
                  opacity: Number(e.target.value),
                })
              }
              className="studio-slider flex-1"
            />
          </div>
        )}
      </div>

      {/* Selected Layer Style Editor */}
      {selectedLayer && (
        <div className="p-4 space-y-3 bg-slate-950/35">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-indigo-300 truncate">
              Edit: {selectedLayer.name}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onMoveLayerOrder(selectedLayer.id, 'up')}
                title="Bring Forward"
                aria-label="Bring layer forward"
                className="p-1 rounded text-slate-300 hover:bg-slate-800"
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onMoveLayerOrder(selectedLayer.id, 'down')}
                title="Send Backward"
                aria-label="Send layer backward"
                className="p-1 rounded text-slate-300 hover:bg-slate-800"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateLayer(selectedLayer.id)}
                title="Duplicate Layer"
                aria-label="Duplicate layer"
                className="p-1 rounded text-slate-300 hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteLayer(selectedLayer.id)}
                title="Delete Layer"
                aria-label="Delete selected layer"
                className="p-1 rounded text-rose-400 hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Text Layer Properties */}
          {selectedLayer.type === 'text' && (
            <div className="space-y-2.5">
              <textarea
                rows={2}
                aria-label="Edit layer text"
                value={selectedLayer.text}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, { text: e.target.value })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />

              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Font family"
                  value={selectedLayer.fontFamily}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, {
                      fontFamily: e.target.value as PhotocardFontFamily,
                    })
                  }
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  {FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                  {(['left', 'center', 'right'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, { align: a })
                      }
                      aria-label={`Align ${a}`}
                      aria-pressed={selectedLayer.align === a}
                      className={`flex items-center justify-center rounded py-1 ${
                        selectedLayer.align === a
                          ? 'bg-indigo-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {a === 'left' ? (
                        <AlignLeft className="h-3.5 w-3.5" />
                      ) : a === 'center' ? (
                        <AlignCenter className="h-3.5 w-3.5" />
                      ) : (
                        <AlignRight className="h-3.5 w-3.5" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400">Text Color</span>
                <div className="flex items-center gap-1">
                  {QUICK_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, { color: c })
                      }
                      aria-label={`Text color ${c}`}
                      style={{ backgroundColor: c }}
                      className={`h-5 w-5 rounded border ${
                        selectedLayer.color.toLowerCase() === c.toLowerCase()
                          ? 'border-indigo-400 ring-1 ring-indigo-400'
                          : 'border-slate-700'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom text color"
                    value={selectedLayer.color}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { color: e.target.value })
                    }
                    className="h-5 w-6 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">Font Size</span>
                  <span className="font-mono text-slate-300">
                    {Math.round(selectedLayer.fontSizeRatio * 1000)}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Font size"
                  min={0.018}
                  max={0.14}
                  step={0.002}
                  value={selectedLayer.fontSizeRatio}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, {
                      fontSizeRatio: Number(e.target.value),
                    })
                  }
                  className="studio-slider w-full"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, {
                      bgColor: selectedLayer.bgColor ? null : '#DC2626',
                    })
                  }
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    selectedLayer.bgColor
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  {selectedLayer.bgColor ? 'Highlight On' : 'Highlight Off'}
                </button>
                {selectedLayer.bgColor && (
                  <input
                    type="color"
                    aria-label="Highlight box color"
                    value={
                      selectedLayer.bgColor.startsWith('#')
                        ? selectedLayer.bgColor
                        : '#0f172a'
                    }
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { bgColor: e.target.value })
                    }
                    className="h-6 w-7 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                  />
                )}
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, {
                      strokeColor: selectedLayer.strokeColor ? null : '#000000',
                      strokeWidth: selectedLayer.strokeColor ? 0 : 6,
                    })
                  }
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    selectedLayer.strokeColor
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  Outline
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, {
                      uppercase: !selectedLayer.uppercase,
                    })
                  }
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    selectedLayer.uppercase
                      ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  }`}
                >
                  AA
                </button>
              </div>
            </div>
          )}

          {/* Badge Layer Properties */}
          {selectedLayer.type === 'badge' && (
            <div className="space-y-2.5">
              <input
                type="text"
                aria-label="Badge label text"
                value={selectedLayer.label}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, { label: e.target.value })
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400">Badge / Text Colors</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="Badge background color"
                    value={selectedLayer.bgColor}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { bgColor: e.target.value })
                    }
                    className="h-6 w-7 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                  />
                  <input
                    type="color"
                    aria-label="Badge text color"
                    value={selectedLayer.textColor}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        textColor: e.target.value,
                      })
                    }
                    className="h-6 w-7 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Shape Layer Properties */}
          {selectedLayer.type === 'shape' && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">Shape Fill / Border</span>
              <div className="flex items-center gap-2">
                {selectedLayer.shape !== 'frame-border' && (
                  <input
                    type="color"
                    aria-label="Shape fill color"
                    value={
                      selectedLayer.fillColor.startsWith('#')
                        ? selectedLayer.fillColor
                        : '#0f172a'
                    }
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        fillColor: e.target.value,
                      })
                    }
                    className="h-6 w-7 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                  />
                )}
                <input
                  type="color"
                  aria-label="Shape stroke color"
                  value={selectedLayer.strokeColor || '#FACC15'}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, {
                      strokeColor: e.target.value,
                      strokeWidth: Math.max(4, selectedLayer.strokeWidth),
                    })
                  }
                  className="h-6 w-7 rounded border border-slate-700 bg-slate-900 cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* Common Opacity & Rotation */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Opacity</span>
                <span className="font-mono">
                  {Math.round(selectedLayer.opacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Layer opacity"
                min={0.1}
                max={1}
                step={0.05}
                value={selectedLayer.opacity}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, {
                    opacity: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span>Rotate</span>
                <span className="font-mono">{selectedLayer.rotation}°</span>
              </div>
              <input
                type="range"
                aria-label="Layer rotation"
                min={-45}
                max={45}
                step={1}
                value={selectedLayer.rotation}
                onChange={(e) =>
                  onUpdateLayer(selectedLayer.id, {
                    rotation: Number(e.target.value),
                  })
                }
                className="studio-slider w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Layer Stack */}
      <div className="p-4 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-300 flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Layers ({layers.length})</span>
          </span>
          {layers.length > 0 && (
            <button
              type="button"
              onClick={onClearAllLayers}
              className="text-[11px] font-medium text-slate-400 hover:text-rose-400"
            >
              Clear Card
            </button>
          )}
        </div>

        {layers.length === 0 ? (
          <p className="text-[11px] text-slate-400 py-2">
            Pick a template from <strong className="text-slate-200">510+ Templates</strong> or drag elements above onto the photo.
          </p>
        ) : (
          <div className="space-y-1">
            {[...layers].reverse().map((layer) => {
              const isSelected = layer.id === selectedLayerId;
              return (
                <div
                  key={layer.id}
                  onClick={() => onSelectLayer(layer.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectLayer(layer.id);
                    }
                  }}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-500/15 text-white'
                      : 'border-slate-800/80 bg-slate-950/50 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <span className="truncate font-medium">
                    {layer.type === 'text'
                      ? layer.text
                      : layer.type === 'badge'
                        ? layer.label
                        : layer.name}
                  </span>
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(layer.id, { visible: !layer.visible })
                      }
                      aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      {layer.visible ? (
                        <Eye className="h-3 w-3" />
                      ) : (
                        <EyeOff className="h-3 w-3 text-slate-600" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateLayer(layer.id, { locked: !layer.locked })
                      }
                      aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      {layer.locked ? (
                        <Lock className="h-3 w-3 text-amber-400" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLayer(layer.id)}
                      aria-label={`Delete ${layer.name}`}
                      className="p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
