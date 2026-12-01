import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Crop as CropIcon,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Unlock,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { SAMPLE_IMAGES } from '../data/presets';
import {
  Adjustments,
  BgBrushStroke,
  BgRemovalState,
  BgSeedPoint,
  CanvasToolMode,
  CardElementDropPayload,
  CropRect,
  FilterId,
  PhotocardLayer,
  Preset,
  ScrimOverlay,
  TransformState,
} from '../types/editor';
import { createMaskedSourceCanvas } from '../utils/backgroundRemoval';
import {
  renderPhotocardLayersToCanvas,
  renderTransformedCanvas,
} from '../utils/canvasProcessor';
import {
  clamp,
  computeRotatedBoundingBox,
  computeSafeZoneBox,
  CropHandle,
  updateCropByHandle,
} from '../utils/editorMath';

interface CanvasWorkspaceProps {
  imageElement: HTMLImageElement | null;
  adjustments: Adjustments;
  transform: TransformState;
  filter: FilterId;
  crop: CropRect;
  cropAspectLocked: boolean;
  outputWidth: number;
  outputHeight: number;
  activePreset: Preset | null;
  bgRemoval: BgRemovalState;
  layers: PhotocardLayer[];
  selectedLayerId: string | null;
  scrimOverlay: ScrimOverlay;
  overlayImageCache: Map<string, HTMLImageElement>;
  overlayCacheVersion: number;
  lowPcMode: boolean;
  toolMode: CanvasToolMode;
  isComparing: boolean;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  onSelectLayer: (id: string | null) => void;
  onLayerLiveUpdate: (id: string, patch: Partial<PhotocardLayer>) => void;
  onLayerCommit: () => void;
  onBeginLayerDrag: () => void;
  onDropCardElement: (
    payload: CardElementDropPayload,
    normX: number,
    normY: number
  ) => void;
  onCropLiveChange: (crop: CropRect) => void;
  onCropCommit: (crop: CropRect) => void;
  onResetCrop: () => void;
  onToggleCropLock: () => void;
  onPickBgSeed: (pt: BgSeedPoint) => void;
  onCommitBrushStroke: (stroke: BgBrushStroke) => void;
  onExitTouchUpMode: () => void;
  onFilesDrop: (files: File[]) => void;
  onBrowseClick: () => void;
  onLoadSample: (index: number) => void;
  onLoadSampleBatch: () => void;
  onStartBlankPhotocard: () => void;
}

const HANDLES: { id: CropHandle; cursor: string; posClass: string }[] = [
  { id: 'nw', cursor: 'nwse-resize', posClass: '-top-2 -left-2' },
  { id: 'n', cursor: 'ns-resize', posClass: '-top-2 left-1/2 -translate-x-1/2' },
  { id: 'ne', cursor: 'nesw-resize', posClass: '-top-2 -right-2' },
  { id: 'e', cursor: 'ew-resize', posClass: 'top-1/2 -right-2 -translate-y-1/2' },
  { id: 'se', cursor: 'nwse-resize', posClass: '-bottom-2 -right-2' },
  { id: 's', cursor: 'ns-resize', posClass: '-bottom-2 left-1/2 -translate-x-1/2' },
  { id: 'sw', cursor: 'nesw-resize', posClass: '-bottom-2 -left-2' },
  { id: 'w', cursor: 'ew-resize', posClass: 'top-1/2 -left-2 -translate-y-1/2' },
];

type LayerDragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se';

const LAYER_CORNER_HANDLES: {
  id: Exclude<LayerDragMode, 'move'>;
  cursor: string;
  posClass: string;
}[] = [
  { id: 'nw', cursor: 'nwse-resize', posClass: '-top-1.5 -left-1.5' },
  { id: 'ne', cursor: 'nesw-resize', posClass: '-top-1.5 -right-1.5' },
  { id: 'sw', cursor: 'nesw-resize', posClass: '-bottom-1.5 -left-1.5' },
  { id: 'se', cursor: 'nwse-resize', posClass: '-bottom-1.5 -right-1.5' },
];

function displayNormToSourceNorm(
  nx: number,
  ny: number,
  transform: TransformState
): BgSeedPoint {
  let x = clamp(nx, 0, 1);
  let y = clamp(ny, 0, 1);

  if (transform.flipH) x = 1 - x;
  if (transform.flipV) y = 1 - y;

  if (transform.rotate90 === 90) {
    return { x: y, y: 1 - x };
  }
  if (transform.rotate90 === 180) {
    return { x: 1 - x, y: 1 - y };
  }
  if (transform.rotate90 === 270) {
    return { x: 1 - y, y: x };
  }
  return { x, y };
}

export const CanvasWorkspace: React.FC<CanvasWorkspaceProps> = ({
  imageElement,
  adjustments,
  transform,
  filter,
  crop,
  cropAspectLocked,
  outputWidth,
  outputHeight,
  activePreset,
  bgRemoval,
  layers,
  selectedLayerId,
  scrimOverlay,
  overlayImageCache,
  overlayCacheVersion,
  lowPcMode,
  toolMode,
  isComparing,
  onChangeToolMode,
  onSelectLayer,
  onLayerLiveUpdate,
  onLayerCommit,
  onBeginLayerDrag,
  onDropCardElement,
  onCropLiveChange,
  onCropCommit,
  onResetCrop,
  onToggleCropLock,
  onPickBgSeed,
  onCommitBrushStroke,
  onExitTouchUpMode,
  onFilesDrop,
  onBrowseClick,
  onLoadSample,
  onLoadSampleBatch,
  onStartBlankPhotocard,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoBufferRef = useRef<HTMLCanvasElement | null>(null);

  const [stageSize, setStageSize] = useState({ width: 800, height: 600 });
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [showSafeZone, setShowSafeZone] = useState<boolean>(true);
  const [showCropOverlay, setShowCropOverlay] = useState<boolean>(true);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [snapGuideX, setSnapGuideX] = useState<boolean>(false);
  const [snapGuideY, setSnapGuideY] = useState<boolean>(false);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);

  const [liveBrushStroke, setLiveBrushStroke] = useState<BgBrushStroke | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const isLayersPreview =
    toolMode === 'layers' && !isComparing && Boolean(imageElement);

  const maskedPreviewCanvas = useMemo(() => {
    if (!imageElement || !bgRemoval.enabled || isComparing) return null;
    const mergedBgRemoval: BgRemovalState = liveBrushStroke
      ? { ...bgRemoval, strokes: [...bgRemoval.strokes, liveBrushStroke] }
      : bgRemoval;
    return createMaskedSourceCanvas(
      imageElement,
      mergedBgRemoval,
      lowPcMode ? 760 : 1100
    );
  }, [
    imageElement,
    bgRemoval.enabled,
    bgRemoval.tolerance,
    bgRemoval.feather,
    bgRemoval.extraSeeds,
    bgRemoval.strokes,
    liveBrushStroke,
    isComparing,
    lowPcMode,
  ]);

  // Render preview canvas (optimized for low-configuration PCs)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imageElement) return;
    const natW = imageElement.naturalWidth || imageElement.width;
    const natH = imageElement.naturalHeight || imageElement.height;
    const src = !isComparing && maskedPreviewCanvas ? maskedPreviewCanvas : imageElement;
    const maxEdge = lowPcMode ? 760 : 1240;

    if (!isLayersPreview) {
      renderTransformedCanvas(
        src,
        canvas,
        isComparing
          ? { rotate90: 0, straighten: 0, flipH: false, flipV: false }
          : transform,
        adjustments,
        filter,
        {
          naturalWidth: natW,
          naturalHeight: natH,
          maxLongEdge: maxEdge,
          bypassFilters: isComparing,
          bgColor: !isComparing && bgRemoval.enabled ? bgRemoval.bgColor : undefined,
        }
      );
      return;
    }

    // Photocard WYSIWYG mode: render cropped output ratio + scrim + all layers!
    if (!photoBufferRef.current) {
      photoBufferRef.current = document.createElement('canvas');
    }
    const buf = photoBufferRef.current;
    const { width: bufW, height: bufH } = renderTransformedCanvas(
      src,
      buf,
      transform,
      adjustments,
      filter,
      {
        naturalWidth: natW,
        naturalHeight: natH,
        maxLongEdge: maxEdge,
        bgColor: bgRemoval.enabled ? bgRemoval.bgColor : undefined,
      }
    );

    const aspect = outputWidth > 0 && outputHeight > 0 ? outputWidth / outputHeight : 16 / 9;
    const targetPreviewEdge = lowPcMode ? 760 : 1160;
    const prevW = aspect >= 1 ? targetPreviewEdge : Math.round(targetPreviewEdge * aspect);
    const prevH = aspect >= 1 ? Math.round(targetPreviewEdge / aspect) : targetPreviewEdge;

    if (canvas.width !== prevW) canvas.width = Math.max(1, prevW);
    if (canvas.height !== prevH) canvas.height = Math.max(1, prevH);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = lowPcMode ? 'medium' : 'high';

    const sx = Math.max(0, Math.min(bufW - 1, crop.x * bufW));
    const sy = Math.max(0, Math.min(bufH - 1, crop.y * bufH));
    const sw = Math.max(1, Math.min(bufW - sx, crop.width * bufW));
    const sh = Math.max(1, Math.min(bufH - sy, crop.height * bufH));
    ctx.drawImage(buf, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

    renderPhotocardLayersToCanvas(
      ctx,
      canvas.width,
      canvas.height,
      layers,
      scrimOverlay,
      overlayImageCache
    );
  }, [
    imageElement,
    maskedPreviewCanvas,
    bgRemoval.enabled,
    bgRemoval.bgColor,
    transform,
    adjustments,
    filter,
    isComparing,
    isLayersPreview,
    crop,
    outputWidth,
    outputHeight,
    layers,
    scrimOverlay,
    overlayImageCache,
    overlayCacheVersion,
    lowPcMode,
  ]);

  const displayBox = useMemo(() => {
    if (!imageElement) return { width: 0, height: 0, aspect: 1 };
    const natW = imageElement.naturalWidth || imageElement.width;
    const natH = imageElement.naturalHeight || imageElement.height;
    const frameDims = isLayersPreview
      ? { width: Math.max(1, outputWidth), height: Math.max(1, outputHeight) }
      : isComparing
        ? { width: natW, height: natH }
        : computeRotatedBoundingBox(natW, natH, transform.rotate90);

    const padX = 40;
    const padY = 64;
    const availW = Math.max(120, stageSize.width - padX);
    const availH = Math.max(120, stageSize.height - padY);
    const fitScale = Math.min(availW / frameDims.width, availH / frameDims.height);

    const finalScale = fitScale * zoomScale;
    return {
      width: Math.max(80, Math.round(frameDims.width * finalScale)),
      height: Math.max(80, Math.round(frameDims.height * finalScale)),
      aspect: frameDims.width / frameDims.height,
    };
  }, [
    imageElement,
    transform.rotate90,
    stageSize,
    zoomScale,
    isComparing,
    isLayersPreview,
    outputWidth,
    outputHeight,
  ]);

  // Crop drag ref
  const cropDragRef = useRef<{
    handle: CropHandle;
    startX: number;
    startY: number;
    startCrop: CropRect;
    latestCrop: CropRect;
  } | null>(null);

  // Layer drag/resize ref
  const layerDragRef = useRef<{
    id: string;
    mode: LayerDragMode;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const handleCropPointerDown = useCallback(
    (e: React.PointerEvent, handle: CropHandle) => {
      if (isComparing || !showCropOverlay || toolMode !== 'crop') return;
      e.preventDefault();
      e.stopPropagation();
      cropDragRef.current = {
        handle,
        startX: e.clientX,
        startY: e.clientY,
        startCrop: crop,
        latestCrop: crop,
      };
    },
    [crop, isComparing, showCropOverlay, toolMode]
  );

  const handleLayerPointerDown = useCallback(
    (
      e: React.PointerEvent,
      layer: PhotocardLayer,
      mode: LayerDragMode
    ) => {
      if (isComparing || toolMode !== 'layers') return;
      e.preventDefault();
      e.stopPropagation();
      onSelectLayer(layer.id);
      if (layer.locked) return;
      onBeginLayerDrag();
      layerDragRef.current = {
        id: layer.id,
        mode,
        startX: e.clientX,
        startY: e.clientY,
        origX: layer.x,
        origY: layer.y,
        origW: layer.width,
        origH: layer.height,
      };
    },
    [isComparing, toolMode, onSelectLayer, onBeginLayerDrag]
  );

  const getStageNormalizedPoint = useCallback(
    (clientX: number, clientY: number): BgSeedPoint | null => {
      const box = stageBoxRef.current;
      if (!box) return null;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      return displayNormToSourceNorm(nx, ny, transform);
    },
    [transform]
  );

  const handleCanvasToolPointerDown = (e: React.PointerEvent) => {
    if (isComparing) return;
    if (toolMode === 'layers') {
      if (e.target === stageBoxRef.current || e.target === canvasRef.current) {
        onSelectLayer(null);
        setInlineEditingId(null);
      }
      return;
    }
    if (toolMode === 'crop') return;

    const pt = getStageNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;
    e.preventDefault();

    if (toolMode === 'pick-bg') {
      onPickBgSeed(pt);
    } else if (toolMode === 'erase-bg' || toolMode === 'restore-fg') {
      setLiveBrushStroke({
        mode: toolMode === 'erase-bg' ? 'erase' : 'restore',
        radiusNorm: 0.035,
        points: [pt],
      });
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (liveBrushStroke) {
        const pt = getStageNormalizedPoint(e.clientX, e.clientY);
        if (pt) {
          setLiveBrushStroke((prev) =>
            prev ? { ...prev, points: [...prev.points, pt] } : null
          );
        }
        return;
      }

      const lDrag = layerDragRef.current;
      if (lDrag && displayBox.width > 0 && displayBox.height > 0) {
        const dx = (e.clientX - lDrag.startX) / displayBox.width;
        const dy = (e.clientY - lDrag.startY) / displayBox.height;

        if (lDrag.mode === 'move') {
          let nx = clamp(lDrag.origX + dx, -0.25, 1.1 - lDrag.origW);
          let ny = clamp(lDrag.origY + dy, -0.25, 1.1 - lDrag.origH);

          // Magnetic center snap guides
          const cx = nx + lDrag.origW / 2;
          const cy = ny + lDrag.origH / 2;
          let snappedX = false;
          let snappedY = false;
          if (Math.abs(cx - 0.5) < 0.016) {
            nx = 0.5 - lDrag.origW / 2;
            snappedX = true;
          }
          if (Math.abs(cy - 0.5) < 0.016) {
            ny = 0.5 - lDrag.origH / 2;
            snappedY = true;
          }
          setSnapGuideX(snappedX);
          setSnapGuideY(snappedY);
          onLayerLiveUpdate(lDrag.id, { x: nx, y: ny });
          return;
        }

        // Corner resize
        let left = lDrag.origX;
        let top = lDrag.origY;
        let right = lDrag.origX + lDrag.origW;
        let bottom = lDrag.origY + lDrag.origH;
        const minSize = 0.04;

        if (lDrag.mode.includes('w')) left = Math.min(right - minSize, lDrag.origX + dx);
        if (lDrag.mode.includes('e')) right = Math.max(left + minSize, right + dx);
        if (lDrag.mode.includes('n')) top = Math.min(bottom - minSize, lDrag.origY + dy);
        if (lDrag.mode.includes('s')) bottom = Math.max(top + minSize, bottom + dy);

        onLayerLiveUpdate(lDrag.id, {
          x: left,
          y: top,
          width: Math.max(minSize, right - left),
          height: Math.max(minSize, bottom - top),
        });
        return;
      }

      const drag = cropDragRef.current;
      if (!drag || displayBox.width <= 0 || displayBox.height <= 0) return;

      const dxNorm = (e.clientX - drag.startX) / displayBox.width;
      const dyNorm = (e.clientY - drag.startY) / displayBox.height;
      const targetAspect =
        cropAspectLocked && outputWidth > 0 && outputHeight > 0
          ? outputWidth / outputHeight
          : null;

      const next = updateCropByHandle(
        drag.startCrop,
        drag.handle,
        dxNorm,
        dyNorm,
        displayBox.aspect,
        targetAspect
      );
      drag.latestCrop = next;
      onCropLiveChange(next);
    };

    const onPointerUp = () => {
      if (liveBrushStroke) {
        const committedStroke = liveBrushStroke;
        setLiveBrushStroke(null);
        onCommitBrushStroke(committedStroke);
        return;
      }

      if (layerDragRef.current) {
        layerDragRef.current = null;
        setSnapGuideX(false);
        setSnapGuideY(false);
        onLayerCommit();
        return;
      }

      if (!cropDragRef.current) return;
      const committed = cropDragRef.current.latestCrop;
      cropDragRef.current = null;
      onCropCommit(committed);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [
    liveBrushStroke,
    getStageNormalizedPoint,
    onCommitBrushStroke,
    onLayerLiveUpdate,
    onLayerCommit,
    displayBox.width,
    displayBox.height,
    displayBox.aspect,
    cropAspectLocked,
    outputWidth,
    outputHeight,
    onCropLiveChange,
    onCropCommit,
  ]);

  const safeZoneNorm = useMemo(() => {
    if (!activePreset?.safeZone) return null;
    return computeSafeZoneBox(
      outputWidth,
      outputHeight,
      activePreset.safeZone.width,
      activePreset.safeZone.height
    );
  }, [activePreset, outputWidth, outputHeight]);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);

    // 1. Dropped template or photocard element from left/right studio drawers
    const rawPayload = e.dataTransfer.getData('application/x-framecraft-element');
    if (rawPayload) {
      try {
        const payload = JSON.parse(rawPayload) as CardElementDropPayload;
        let dropX = 0.5;
        let dropY = 0.5;
        const box = stageBoxRef.current;
        if (box) {
          const rect = box.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            dropX = clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95);
            dropY = clamp((e.clientY - rect.top) / rect.height, 0.05, 0.95);
          }
        }
        onDropCardElement(payload, dropX, dropY);
        return;
      } catch {
        // Ignore malformed drop payload
      }
    }

    // 2. Dropped local image files
    const files = Array.from(e.dataTransfer.files ?? []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (files.length > 0) {
      onFilesDrop(files);
    }
  };

  return (
    <section
      ref={stageRef}
      aria-label="Interactive image canvas workspace"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      className="relative flex-1 min-h-0 h-full w-full overflow-hidden bg-slate-950 canvas-checkerboard flex flex-col items-center justify-center select-none"
    >
      {/* Empty Dropzone State */}
      {!imageElement ? (
        <div
          className={`mx-4 w-full max-w-lg rounded-2xl border border-dashed p-6 sm:p-8 text-center transition-colors ${
            isDragOver
              ? 'border-indigo-400 bg-indigo-500/10'
              : 'border-slate-700/90 bg-slate-900/90'
          }`}
        >
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 border border-indigo-500/25">
            <ImageIcon className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-100">
            Drop photos or start a Photocard
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-400">
            Upload photos, pick from 510+ trending templates on the left, or start a blank social media photocard.
          </p>

          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onBrowseClick}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-400 transition-colors"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Photos</span>
            </button>
            <button
              type="button"
              onClick={onStartBlankPhotocard}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-4 py-2.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 transition-colors"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Blank Photocard</span>
            </button>
            <button
              type="button"
              onClick={onLoadSampleBatch}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800/70 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
            >
              <span>Try 3 Photos</span>
            </button>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
            {SAMPLE_IMAGES.map((sample, idx) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => onLoadSample(idx)}
                className="hover:text-indigo-300 underline underline-offset-4 decoration-slate-700 hover:decoration-indigo-400 transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          {isDragOver && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 border-2 border-dashed border-indigo-400 m-3 rounded-xl pointer-events-none">
              <p className="text-sm font-semibold text-indigo-200">
                Drop template, card element, or photo files here
              </p>
            </div>
          )}

          {/* Active BG Touch-Up Mode Banner */}
          {(toolMode === 'pick-bg' ||
            toolMode === 'erase-bg' ||
            toolMode === 'restore-fg') &&
            !isComparing && (
              <div className="absolute top-3 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2.5 rounded-xl border border-indigo-400/50 bg-slate-900/95 px-3 py-1.5 text-xs text-indigo-100 shadow-lg max-w-[92%]">
                <span className="truncate">
                  {toolMode === 'pick-bg'
                    ? 'Tap any background spot to remove'
                    : toolMode === 'erase-bg'
                      ? 'Paint to erase background'
                      : 'Paint to restore subject'}
                </span>
                <button
                  type="button"
                  onClick={onExitTouchUpMode}
                  className="inline-flex items-center gap-1 rounded-md bg-indigo-500 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-400 shrink-0"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Done</span>
                </button>
              </div>
            )}

          {/* Scrollable Zoom Stage */}
          <div className="flex-1 w-full h-full overflow-auto studio-scroll flex items-center justify-center p-4 sm:p-6 pb-16">
            <div
              ref={stageBoxRef}
              onPointerDown={handleCanvasToolPointerDown}
              className={`relative shadow-2xl shadow-black/70 ring-1 ring-slate-800 ${
                bgRemoval.enabled && bgRemoval.bgColor === 'transparent' && !isComparing
                  ? 'canvas-checkerboard'
                  : ''
              } ${
                toolMode === 'pick-bg'
                  ? 'cursor-crosshair'
                  : toolMode === 'erase-bg' || toolMode === 'restore-fg'
                    ? 'cursor-cell'
                    : ''
              }`}
              style={{
                width: `${displayBox.width}px`,
                height: `${displayBox.height}px`,
                touchAction: toolMode !== 'crop' ? 'none' : undefined,
              }}
              data-testid="canvas-stage"
            >
              <canvas
                ref={canvasRef}
                data-testid="editor-canvas"
                className="block h-full w-full"
              />

              {isComparing && (
                <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 rounded-md bg-slate-950/85 border border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-100">
                  Original (Unedited)
                </div>
              )}

              {/* Magnetic Center Snap Guides */}
              {toolMode === 'layers' && snapGuideX && (
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-indigo-400 z-20" />
              )}
              {toolMode === 'layers' && snapGuideY && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 border-t border-dashed border-indigo-400 z-20" />
              )}

              {/* Interactive Draggable Photocard Layers Overlay */}
              {isLayersPreview && (
                <div className="absolute inset-0 z-10 overflow-hidden" data-testid="layers-overlay">
                  {layers.map((layer) => {
                    if (!layer.visible) return null;
                    const isSelected = layer.id === selectedLayerId;
                    const isInlineEditing =
                      inlineEditingId === layer.id && layer.type === 'text';

                    return (
                      <div
                        key={layer.id}
                        data-testid={`canvas-layer-${layer.id}`}
                        onPointerDown={(e) => handleLayerPointerDown(e, layer, 'move')}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          if (layer.type === 'text' && !layer.locked) {
                            onSelectLayer(layer.id);
                            setInlineEditingId(layer.id);
                          }
                        }}
                        style={{
                          left: `${layer.x * 100}%`,
                          top: `${layer.y * 100}%`,
                          width: `${layer.width * 100}%`,
                          height: `${layer.height * 100}%`,
                          transform: layer.rotation
                            ? `rotate(${layer.rotation}deg)`
                            : undefined,
                          touchAction: 'none',
                        }}
                        className={`absolute ${
                          layer.locked ? 'cursor-not-allowed' : 'cursor-move'
                        } ${
                          isSelected
                            ? 'ring-2 ring-indigo-400 bg-indigo-500/5'
                            : 'hover:ring-1 hover:ring-white/40'
                        }`}
                      >
                        {isInlineEditing && layer.type === 'text' && (
                          <textarea
                            autoFocus
                            value={layer.text}
                            onPointerDown={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              onLayerLiveUpdate(layer.id, { text: e.target.value })
                            }
                            onBlur={() => {
                              setInlineEditingId(null);
                              onLayerCommit();
                            }}
                            className="h-full w-full resize-none rounded bg-slate-950/90 p-1.5 text-xs text-white ring-2 ring-indigo-400 focus:outline-none"
                          />
                        )}

                        {isSelected && !layer.locked && !isInlineEditing && (
                          <>
                            {LAYER_CORNER_HANDLES.map((h) => (
                              <div
                                key={h.id}
                                onPointerDown={(e) =>
                                  handleLayerPointerDown(e, layer, h.id)
                                }
                                style={{ cursor: h.cursor, touchAction: 'none' }}
                                className={`absolute ${h.posClass} flex h-4 w-4 items-center justify-center`}
                              >
                                <span className="h-2.5 w-2.5 rounded-full bg-white border-2 border-indigo-500 shadow" />
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Interactive Crop & Safe-Zone Overlay */}
              {showCropOverlay && !isComparing && toolMode === 'crop' && (
                <div className="absolute inset-0 z-10" data-testid="crop-overlay">
                  <div
                    className="pointer-events-none absolute bg-slate-950/60"
                    style={{
                      left: 0,
                      top: 0,
                      right: 0,
                      height: `${crop.y * 100}%`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute bg-slate-950/60"
                    style={{
                      left: 0,
                      bottom: 0,
                      right: 0,
                      height: `${Math.max(0, 1 - crop.y - crop.height) * 100}%`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute bg-slate-950/60"
                    style={{
                      left: 0,
                      top: `${crop.y * 100}%`,
                      height: `${crop.height * 100}%`,
                      width: `${crop.x * 100}%`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute bg-slate-950/60"
                    style={{
                      right: 0,
                      top: `${crop.y * 100}%`,
                      height: `${crop.height * 100}%`,
                      width: `${Math.max(0, 1 - crop.x - crop.width) * 100}%`,
                    }}
                  />

                  <div
                    onPointerDown={(e) => handleCropPointerDown(e, 'move')}
                    data-testid="crop-box"
                    style={{
                      left: `${crop.x * 100}%`,
                      top: `${crop.y * 100}%`,
                      width: `${crop.width * 100}%`,
                      height: `${crop.height * 100}%`,
                      touchAction: 'none',
                    }}
                    className="absolute border border-white/90 cursor-move"
                  >
                    <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-r border-b border-white/25" />
                      <div className="border-b border-white/25" />
                      <div className="border-r border-white/25" />
                      <div className="border-r border-white/25" />
                      <div />
                    </div>

                    {showSafeZone && activePreset?.safeZone && safeZoneNorm && (
                      <div
                        data-testid="safe-zone-guide"
                        style={{
                          left: `${safeZoneNorm.x * 100}%`,
                          top: `${safeZoneNorm.y * 100}%`,
                          width: `${safeZoneNorm.width * 100}%`,
                          height: `${safeZoneNorm.height * 100}%`,
                        }}
                        className={`pointer-events-none absolute border border-dashed border-indigo-400 bg-indigo-500/10 flex items-end justify-center ${
                          activePreset.safeZone.shape === 'circle'
                            ? 'rounded-full'
                            : 'rounded-none'
                        }`}
                      >
                        <span className="mb-1.5 rounded bg-slate-950/85 px-1.5 py-0.5 text-[10px] font-mono text-indigo-200 whitespace-nowrap">
                          {activePreset.safeZone.label}
                        </span>
                      </div>
                    )}

                    {HANDLES.map((h) => (
                      <div
                        key={h.id}
                        role="slider"
                        aria-label={`Resize crop ${h.id}`}
                        aria-valuenow={Math.round(crop.width * 100)}
                        tabIndex={-1}
                        onPointerDown={(e) => handleCropPointerDown(e, h.id)}
                        style={{ cursor: h.cursor, touchAction: 'none' }}
                        className={`absolute ${h.posClass} flex h-4 w-4 items-center justify-center`}
                      >
                        <span className="h-2.5 w-2.5 rounded-xs bg-white border border-indigo-600 shadow-sm" />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Floating Bottom Canvas Toolbar */}
          <div className="absolute bottom-3 left-1/2 z-20 -translate-x-1/2 flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900/95 px-2 py-1 shadow-xl max-w-[96%]">
            {/* Switch between Crop vs Photocard Layer Drag Mode */}
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/80 p-0.5 border border-slate-800">
              <button
                type="button"
                onClick={() => onChangeToolMode('crop')}
                aria-pressed={toolMode === 'crop'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  toolMode === 'crop'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <CropIcon className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">Crop</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeToolMode('layers')}
                aria-pressed={toolMode === 'layers'}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  toolMode === 'layers'
                    ? 'bg-indigo-500 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span className="hidden sm:inline">
                  Card ({layers.length})
                </span>
              </button>
            </div>

            <div className="mx-0.5 h-4 w-px bg-slate-800" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.max(0.4, +(z - 0.2).toFixed(2)))}
              aria-label="Zoom out"
              className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoomScale(1)}
              className="px-1.5 py-1 rounded-lg text-[11px] font-mono tabular-nums text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              title="Reset zoom to fit"
            >
              {zoomScale === 1 ? 'Fit' : `${Math.round(zoomScale * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => setZoomScale((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))}
              aria-label="Zoom in"
              className="flex h-8 w-7 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {toolMode === 'crop' && (
              <>
                <div className="mx-0.5 h-4 w-px bg-slate-800" aria-hidden="true" />

                <button
                  type="button"
                  onClick={onToggleCropLock}
                  aria-pressed={cropAspectLocked}
                  title={
                    cropAspectLocked
                      ? 'Crop aspect locked to preset'
                      : 'Freeform crop aspect'
                  }
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    cropAspectLocked
                      ? 'bg-indigo-500/20 text-indigo-300'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {cropAspectLocked ? (
                    <Lock className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Unlock className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {cropAspectLocked ? 'Locked' : 'Free'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowCropOverlay((v) => !v)}
                  aria-pressed={showCropOverlay}
                  title="Toggle crop overlay"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Maximize2 className="h-3 w-3" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={onResetCrop}
                  title="Reset crop region"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
              </>
            )}

            {activePreset?.safeZone && toolMode === 'crop' && (
              <button
                type="button"
                onClick={() => setShowSafeZone((v) => !v)}
                aria-pressed={showSafeZone}
                title="Toggle safe-zone overlay"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                  showSafeZone
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              </button>
            )}

            <div className="hidden md:block mx-0.5 h-4 w-px bg-slate-800" aria-hidden="true" />
            <span className="hidden md:inline px-1.5 text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
              {outputWidth}×{outputHeight}
            </span>
          </div>
        </>
      )}
    </section>
  );
};
