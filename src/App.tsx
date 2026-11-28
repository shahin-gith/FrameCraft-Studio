import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  FileArchive,
  SlidersHorizontal,
} from 'lucide-react';
import { AdjustmentsPanel } from './components/AdjustmentsPanel';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import {
  MobileBottomNav,
  MobileBottomSheet,
} from './components/MobileNavAndSheet';
import { PresetSidebar } from './components/PresetSidebar';
import { RemoveBgPanel } from './components/RemoveBgPanel';
import { TopBar } from './components/TopBar';
import { PRESETS, SAMPLE_IMAGES } from './data/presets';
import {
  Adjustments,
  BgBrushStroke,
  BgSeedPoint,
  CanvasToolMode,
  CropRect,
  DesktopInspectorTab,
  EditorState,
  ExportFormat,
  FilterId,
  ImageSourceMeta,
  MobileSheetTab,
  Preset,
  SizeUnit,
} from './types/editor';
import { DEFAULT_BG_REMOVAL } from './utils/backgroundRemoval';
import {
  compressCanvasToTarget,
  renderExportCanvas,
} from './utils/canvasProcessor';
import {
  buildExportFilename,
  computeCenteredCrop,
  computeRotatedBoundingBox,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_TRANSFORM,
  formatBytes,
  FULL_CROP,
  parseMaxSizeToBytes,
} from './utils/editorMath';

const INITIAL_EDITOR_STATE: EditorState = {
  adjustments: { ...DEFAULT_ADJUSTMENTS },
  transform: { ...DEFAULT_TRANSFORM },
  filter: 'none',
  crop: { ...FULL_CROP },
  cropAspectLocked: false,
  activePresetId: null,
  outputWidth: 1280,
  outputHeight: 720,
  bgRemoval: { ...DEFAULT_BG_REMOVAL },
};

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [imageElement, setImageElement] = useState<HTMLImageElement | null>(null);
  const [imageMeta, setImageMeta] = useState<ImageSourceMeta | null>(null);
  const [editorState, setEditorState] = useState<EditorState>(INITIAL_EDITOR_STATE);

  const [undoStack, setUndoStack] = useState<EditorState[]>([]);
  const [redoStack, setRedoStack] = useState<EditorState[]>([]);

  // Simplified Desktop Inspector Tabs + Canvas Touch-Up Mode
  const [desktopTab, setDesktopTab] = useState<DesktopInspectorTab>('removebg');
  const [toolMode, setToolMode] = useState<CanvasToolMode>('crop');

  // Export & Smart Compressor settings
  const [exportFormat, setExportFormat] = useState<ExportFormat>('jpg');
  const [quality, setQuality] = useState<number>(90);
  const [targetSizeEnabled, setTargetSizeEnabled] = useState<boolean>(false);
  const [targetSizeValue, setTargetSizeValue] = useState<number>(2);
  const [targetSizeUnit, setTargetSizeUnit] = useState<SizeUnit>('MB');
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [isEstimating, setIsEstimating] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileSheetTab>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const activePreset = useMemo<Preset | null>(
    () => PRESETS.find((p) => p.id === editorState.activePresetId) ?? null,
    [editorState.activePresetId]
  );

  const commitState = useCallback(
    (updater: (prev: EditorState) => EditorState) => {
      setEditorState((prev) => {
        const next = updater(prev);
        setUndoStack((u) => [...u.slice(-29), prev]);
        setRedoStack([]);
        return next;
      });
    },
    []
  );

  const dragOriginRef = useRef<EditorState | null>(null);
  const beginContinuousEdit = useCallback(() => {
    setEditorState((curr) => {
      if (!dragOriginRef.current) {
        dragOriginRef.current = curr;
      }
      return curr;
    });
  }, []);

  const endContinuousEdit = useCallback(() => {
    if (dragOriginRef.current) {
      const origin = dragOriginRef.current;
      dragOriginRef.current = null;
      setUndoStack((u) => [...u.slice(-29), origin]);
      setRedoStack([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prevUndo) => {
      if (prevUndo.length === 0) return prevUndo;
      const previous = prevUndo[prevUndo.length - 1];
      setEditorState((curr) => {
        setRedoStack((r) => [...r, curr]);
        return previous;
      });
      return prevUndo.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((prevRedo) => {
      if (prevRedo.length === 0) return prevRedo;
      const next = prevRedo[prevRedo.length - 1];
      setEditorState((curr) => {
        setUndoStack((u) => [...u, curr]);
        return next;
      });
      return prevRedo.slice(0, -1);
    });
  }, []);

  const loadImageFromUrl = useCallback(
    (url: string, name: string, byteSize: number, mimeType: string, revokeAfter?: boolean) => {
      const img = new Image();
      img.onload = () => {
        setImageElement(img);
        setImageMeta({
          name,
          naturalWidth: img.naturalWidth,
          naturalHeight: img.naturalHeight,
          originalBytes: byteSize,
          mimeType,
        });
        setEditorState({
          adjustments: { ...DEFAULT_ADJUSTMENTS },
          transform: { ...DEFAULT_TRANSFORM },
          filter: 'none',
          crop: { ...FULL_CROP },
          cropAspectLocked: false,
          activePresetId: null,
          outputWidth: img.naturalWidth,
          outputHeight: img.naturalHeight,
          bgRemoval: { ...DEFAULT_BG_REMOVAL },
        });
        setToolMode('crop');
        setUndoStack([]);
        setRedoStack([]);
        setTargetSizeEnabled(false);
        setQuality(92);
        if (revokeAfter) URL.revokeObjectURL(url);
      };
      img.src = url;
    },
    []
  );

  const handleFileLoad = useCallback(
    (file: File) => {
      const objUrl = URL.createObjectURL(file);
      loadImageFromUrl(objUrl, file.name, file.size, file.type || 'image/jpeg', true);
    },
    [loadImageFromUrl]
  );

  const handleLoadSample = useCallback(
    async (index = 0) => {
      const sample = SAMPLE_IMAGES[index] ?? SAMPLE_IMAGES[0];
      try {
        const res = await fetch(sample.url);
        const blob = await res.blob();
        const objUrl = URL.createObjectURL(blob);
        loadImageFromUrl(objUrl, sample.fileName, blob.size, blob.type || 'image/jpeg', true);
      } catch {
        loadImageFromUrl(sample.url, sample.fileName, 420 * 1024, 'image/jpeg', false);
      }
    },
    [loadImageFromUrl]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      void handleLoadSample(0);
    }
  }, [handleLoadSample]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (isInput) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.code === 'Space' && imageElement) {
        e.preventDefault();
        setIsComparing(true);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsComparing(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [handleUndo, handleRedo, imageElement]);

  const handleSelectPreset = useCallback(
    (preset: Preset) => {
      commitState((prev) => {
        const natW = imageElement?.naturalWidth ?? preset.width;
        const natH = imageElement?.naturalHeight ?? preset.height;
        const rot = computeRotatedBoundingBox(natW, natH, prev.transform.rotate90);
        const nextCrop = computeCenteredCrop(
          rot.width,
          rot.height,
          preset.width / preset.height
        );
        return {
          ...prev,
          activePresetId: preset.id,
          outputWidth: preset.width,
          outputHeight: preset.height,
          crop: nextCrop,
          cropAspectLocked: true,
        };
      });
      setToolMode('crop');
      if (
        !(editorState.bgRemoval.enabled && editorState.bgRemoval.bgColor === 'transparent')
      ) {
        setExportFormat(preset.recommendedFormat);
      }
      setTargetSizeEnabled(true);
      setTargetSizeValue(preset.maxSizeValue);
      setTargetSizeUnit(preset.maxSizeUnit);
    },
    [commitState, imageElement, editorState.bgRemoval.enabled, editorState.bgRemoval.bgColor]
  );

  const handleApplyCustomSize = useCallback(
    (width: number, height: number) => {
      commitState((prev) => {
        const natW = imageElement?.naturalWidth ?? width;
        const natH = imageElement?.naturalHeight ?? height;
        const rot = computeRotatedBoundingBox(natW, natH, prev.transform.rotate90);
        const nextCrop = computeCenteredCrop(rot.width, rot.height, width / height);
        return {
          ...prev,
          activePresetId: null,
          outputWidth: width,
          outputHeight: height,
          crop: nextCrop,
          cropAspectLocked: true,
        };
      });
      setToolMode('crop');
    },
    [commitState, imageElement]
  );

  // Background removal handlers
  const handleToggleRemoveBg = useCallback(() => {
    commitState((prev) => {
      const nextEnabled = !prev.bgRemoval.enabled;
      if (nextEnabled && prev.bgRemoval.bgColor === 'transparent' && exportFormat === 'jpg') {
        setExportFormat('png');
      }
      if (!nextEnabled) {
        setToolMode('crop');
      }
      return {
        ...prev,
        bgRemoval: {
          ...prev.bgRemoval,
          enabled: nextEnabled,
        },
      };
    });
  }, [commitState, exportFormat]);

  const handleSelectBgColor = useCallback(
    (color: string) => {
      commitState((prev) => ({
        ...prev,
        bgRemoval: {
          ...prev.bgRemoval,
          enabled: true,
          bgColor: color,
        },
      }));
      if (color === 'transparent' && exportFormat === 'jpg') {
        setExportFormat('png');
      } else if (color !== 'transparent' && activePreset?.recommendedFormat) {
        setExportFormat(activePreset.recommendedFormat);
      }
    },
    [commitState, exportFormat, activePreset]
  );

  const handleMakeWhiteBackground = useCallback(() => {
    if (!imageElement) return;
    handleSelectBgColor('#FFFFFF');
  }, [imageElement, handleSelectBgColor]);

  const targetMaxBytes = useMemo(
    () => (targetSizeEnabled ? parseMaxSizeToBytes(targetSizeValue, targetSizeUnit) : 0),
    [targetSizeEnabled, targetSizeValue, targetSizeUnit]
  );

  const runCompressionPass = useCallback(
    async (applyOptimalQuality: boolean) => {
      if (!imageElement) return;
      setIsEstimating(true);
      try {
        const exportCanvas = renderExportCanvas(
          imageElement,
          editorState.transform,
          editorState.adjustments,
          editorState.filter,
          editorState.crop,
          editorState.outputWidth,
          editorState.outputHeight,
          editorState.bgRemoval
        );
        const result = await compressCanvasToTarget(
          exportCanvas,
          exportFormat,
          quality,
          targetMaxBytes,
          applyOptimalQuality && targetSizeEnabled
        );
        setEstimatedBytes(result.blob.size);
        if (applyOptimalQuality && result.wasAutoOptimized && exportFormat !== 'png') {
          setQuality(result.qualityUsed);
        }
      } finally {
        setIsEstimating(false);
      }
    },
    [imageElement, editorState, exportFormat, quality, targetMaxBytes, targetSizeEnabled]
  );

  useEffect(() => {
    if (!imageElement) {
      setEstimatedBytes(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runCompressionPass(targetSizeEnabled);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [imageElement, editorState, exportFormat, quality, targetMaxBytes, targetSizeEnabled, runCompressionPass]);

  const handleExport = useCallback(async () => {
    if (!imageElement) return;
    setIsExporting(true);
    try {
      const exportCanvas = renderExportCanvas(
        imageElement,
        editorState.transform,
        editorState.adjustments,
        editorState.filter,
        editorState.crop,
        editorState.outputWidth,
        editorState.outputHeight,
        editorState.bgRemoval
      );
      const result = await compressCanvasToTarget(
        exportCanvas,
        exportFormat,
        quality,
        targetMaxBytes,
        targetSizeEnabled
      );
      setEstimatedBytes(result.blob.size);
      const filename = buildExportFilename(
        activePreset?.slug ?? null,
        editorState.outputWidth,
        editorState.outputHeight,
        exportFormat
      );

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setExportNotice(`Saved ${filename}`);
      window.setTimeout(() => setExportNotice(null), 3000);
    } finally {
      setIsExporting(false);
    }
  }, [
    imageElement,
    editorState,
    exportFormat,
    quality,
    targetMaxBytes,
    targetSizeEnabled,
    activePreset,
  ]);

  const underTargetLimit =
    !targetSizeEnabled ||
    targetMaxBytes <= 0 ||
    estimatedBytes === null ||
    estimatedBytes <= targetMaxBytes;

  const mobileSheetTitle =
    mobileTab === 'presets'
      ? 'Pick Size or Passport Preset'
      : mobileTab === 'removebg'
        ? 'Remove Background'
        : mobileTab === 'crop'
          ? 'Crop, Rotate & Flip'
          : mobileTab === 'adjust'
            ? 'Filters & Light'
            : mobileTab === 'save'
              ? 'Compress & Save'
              : '';

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-slate-950 text-slate-100">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Upload image file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileLoad(file);
          e.target.value = '';
        }}
      />

      <TopBar
        hasImage={Boolean(imageElement)}
        imageMeta={imageMeta}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        isComparing={isComparing}
        isExporting={isExporting}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onCompareStart={() => setIsComparing(true)}
        onCompareEnd={() => setIsComparing(false)}
        onToggleCompare={() => setIsComparing((v) => !v)}
        onUploadClick={() => fileInputRef.current?.click()}
        onLoadSample={(idx) => void handleLoadSample(idx)}
        onExport={() => void handleExport()}
      />

      <main className="flex flex-1 min-h-0 overflow-hidden pb-[60px] lg:pb-0">
        {/* Desktop Left Sidebar (>= 1024px) */}
        <aside
          aria-label="Preset Selector"
          className="hidden lg:flex w-[304px] shrink-0 flex-col border-r border-slate-800/80 bg-slate-900 overflow-hidden"
        >
          <PresetSidebar
            activePresetId={editorState.activePresetId}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            onSelectPreset={handleSelectPreset}
            onApplyCustomSize={handleApplyCustomSize}
            onMakeWhiteBackground={handleMakeWhiteBackground}
          />
        </aside>

        {/* Center Interactive Canvas */}
        <div className="flex flex-1 min-w-0 flex-col min-h-[65dvh] h-full">
          <CanvasWorkspace
            imageElement={imageElement}
            adjustments={editorState.adjustments}
            transform={editorState.transform}
            filter={editorState.filter}
            crop={editorState.crop}
            cropAspectLocked={editorState.cropAspectLocked}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            activePreset={activePreset}
            bgRemoval={editorState.bgRemoval}
            toolMode={toolMode}
            isComparing={isComparing}
            onCropLiveChange={(crop: CropRect) => {
              beginContinuousEdit();
              setEditorState((prev) => ({ ...prev, crop }));
            }}
            onCropCommit={(crop: CropRect) => {
              setEditorState((prev) => ({ ...prev, crop }));
              endContinuousEdit();
            }}
            onResetCrop={() =>
              commitState((prev) => {
                if (prev.cropAspectLocked && prev.outputWidth && prev.outputHeight && imageElement) {
                  const rot = computeRotatedBoundingBox(
                    imageElement.naturalWidth,
                    imageElement.naturalHeight,
                    prev.transform.rotate90
                  );
                  return {
                    ...prev,
                    crop: computeCenteredCrop(
                      rot.width,
                      rot.height,
                      prev.outputWidth / prev.outputHeight
                    ),
                  };
                }
                return { ...prev, crop: { ...FULL_CROP } };
              })
            }
            onToggleCropLock={() =>
              commitState((prev) => ({
                ...prev,
                cropAspectLocked: !prev.cropAspectLocked,
              }))
            }
            onPickBgSeed={(pt: BgSeedPoint) =>
              commitState((prev) => ({
                ...prev,
                bgRemoval: {
                  ...prev.bgRemoval,
                  enabled: true,
                  extraSeeds: [...prev.bgRemoval.extraSeeds, pt],
                },
              }))
            }
            onCommitBrushStroke={(stroke: BgBrushStroke) =>
              commitState((prev) => ({
                ...prev,
                bgRemoval: {
                  ...prev.bgRemoval,
                  enabled: true,
                  strokes: [...prev.bgRemoval.strokes, stroke],
                },
              }))
            }
            onExitTouchUpMode={() => setToolMode('crop')}
            onFileDrop={handleFileLoad}
            onBrowseClick={() => fileInputRef.current?.click()}
            onLoadSample={(idx) => void handleLoadSample(idx)}
          />
        </div>

        {/* Desktop Right Sidebar (>= 1024px) — Tabbed for clarity */}
        <aside
          aria-label="Editor Tools and Export"
          className="hidden lg:flex w-[324px] shrink-0 flex-col border-l border-slate-800/80 bg-slate-900 overflow-hidden"
        >
          {/* 3 Simple Top Tabs */}
          <div
            role="tablist"
            aria-label="Editing panels"
            className="shrink-0 grid grid-cols-3 gap-1 border-b border-slate-800/80 bg-slate-950/60 p-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'removebg'}
              onClick={() => setDesktopTab('removebg')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'removebg'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Remove BG</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'adjust'}
              onClick={() => setDesktopTab('adjust')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'adjust'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Adjust</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'save'}
              onClick={() => setDesktopTab('save')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'save'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Size &amp; Save</span>
            </button>
          </div>

          {/* Active Tab Body */}
          <div className="flex-1 overflow-y-auto studio-scroll">
            {desktopTab === 'removebg' && (
              <RemoveBgPanel
                hasImage={Boolean(imageElement)}
                bgRemoval={editorState.bgRemoval}
                toolMode={toolMode}
                onToggleRemoveBg={handleToggleRemoveBg}
                onSelectBgColor={handleSelectBgColor}
                onToleranceLive={(val) => {
                  beginContinuousEdit();
                  setEditorState((prev) => ({
                    ...prev,
                    bgRemoval: { ...prev.bgRemoval, tolerance: val },
                  }));
                }}
                onToleranceCommit={endContinuousEdit}
                onFeatherLive={(val) => {
                  beginContinuousEdit();
                  setEditorState((prev) => ({
                    ...prev,
                    bgRemoval: { ...prev.bgRemoval, feather: val },
                  }));
                }}
                onFeatherCommit={endContinuousEdit}
                onChangeToolMode={setToolMode}
                onClearTouchUps={() =>
                  commitState((prev) => ({
                    ...prev,
                    bgRemoval: {
                      ...prev.bgRemoval,
                      extraSeeds: [],
                      strokes: [],
                    },
                  }))
                }
              />
            )}

            {(desktopTab === 'adjust' || desktopTab === 'save') && (
              <AdjustmentsPanel
                section={desktopTab === 'adjust' ? 'edit' : 'save'}
                hasImage={Boolean(imageElement)}
                imageMeta={imageMeta}
                adjustments={editorState.adjustments}
                transform={editorState.transform}
                filter={editorState.filter}
                cropAspectLocked={editorState.cropAspectLocked}
                outputWidth={editorState.outputWidth}
                outputHeight={editorState.outputHeight}
                activePresetSlug={activePreset?.slug ?? null}
                activePresetName={activePreset?.name ?? null}
                exportFormat={exportFormat}
                quality={quality}
                targetSizeEnabled={targetSizeEnabled}
                targetSizeValue={targetSizeValue}
                targetSizeUnit={targetSizeUnit}
                estimatedBytes={estimatedBytes}
                isEstimating={isEstimating}
                underTargetLimit={underTargetLimit}
                isExporting={isExporting}
                onAdjustmentLive={(key: keyof Adjustments, val: number) => {
                  beginContinuousEdit();
                  setEditorState((prev) => ({
                    ...prev,
                    adjustments: { ...prev.adjustments, [key]: val },
                  }));
                }}
                onAdjustmentCommit={endContinuousEdit}
                onResetAdjustments={() =>
                  commitState((prev) => ({
                    ...prev,
                    adjustments: { ...DEFAULT_ADJUSTMENTS },
                    filter: 'none',
                  }))
                }
                onRotate90={(delta) =>
                  commitState((prev) => {
                    const nextRot = (((prev.transform.rotate90 + delta) % 360) + 360) % 360 as
                      | 0
                      | 90
                      | 180
                      | 270;
                    return {
                      ...prev,
                      transform: { ...prev.transform, rotate90: nextRot },
                    };
                  })
                }
                onFlip={(axis) =>
                  commitState((prev) => ({
                    ...prev,
                    transform: {
                      ...prev.transform,
                      flipH: axis === 'h' ? !prev.transform.flipH : prev.transform.flipH,
                      flipV: axis === 'v' ? !prev.transform.flipV : prev.transform.flipV,
                    },
                  }))
                }
                onStraightenLive={(deg) => {
                  beginContinuousEdit();
                  setEditorState((prev) => ({
                    ...prev,
                    transform: { ...prev.transform, straighten: deg },
                  }));
                }}
                onStraightenCommit={endContinuousEdit}
                onToggleCropLock={() =>
                  commitState((prev) => ({
                    ...prev,
                    cropAspectLocked: !prev.cropAspectLocked,
                  }))
                }
                onResetCrop={() =>
                  commitState((prev) => ({ ...prev, crop: { ...FULL_CROP } }))
                }
                onSelectFilter={(filter: FilterId) =>
                  commitState((prev) => ({ ...prev, filter }))
                }
                onChangeFormat={setExportFormat}
                onChangeQuality={(q) => {
                  setTargetSizeEnabled(false);
                  setQuality(q);
                }}
                onToggleTargetSize={setTargetSizeEnabled}
                onChangeTargetValue={setTargetSizeValue}
                onChangeTargetUnit={setTargetSizeUnit}
                onAutoOptimize={() => void runCompressionPass(true)}
                onExport={() => void handleExport()}
              />
            )}
          </div>

          {/* Pinned Bottom Summary & Quick Save */}
          {desktopTab !== 'save' && (
            <div className="shrink-0 border-t border-slate-800/80 bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-mono tabular-nums">
                  {editorState.outputWidth}×{editorState.outputHeight} · {exportFormat.toUpperCase()}
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-200">
                  {imageElement
                    ? isEstimating
                      ? 'Calculating...'
                      : estimatedBytes !== null
                        ? `Est. ${formatBytes(estimatedBytes)}`
                        : '—'
                    : 'No photo'}
                </span>
              </div>
              <button
                type="button"
                disabled={!imageElement || isExporting}
                onClick={() => void handleExport()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-40 disabled:pointer-events-none transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isExporting ? 'Saving...' : 'Download Photo'}</span>
              </button>
            </div>
          )}
        </aside>
      </main>

      {/* Mobile Bottom Sheet Controls (< 1024px) */}
      <MobileBottomSheet
        activeTab={mobileTab}
        title={mobileSheetTitle}
        onClose={() => setMobileTab(null)}
      >
        {mobileTab === 'presets' && (
          <PresetSidebar
            activePresetId={editorState.activePresetId}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            onSelectPreset={(p) => {
              handleSelectPreset(p);
              setMobileTab(null);
            }}
            onApplyCustomSize={(w, h) => {
              handleApplyCustomSize(w, h);
              setMobileTab(null);
            }}
            onMakeWhiteBackground={() => {
              handleMakeWhiteBackground();
              setMobileTab(null);
            }}
          />
        )}

        {mobileTab === 'removebg' && (
          <RemoveBgPanel
            hasImage={Boolean(imageElement)}
            bgRemoval={editorState.bgRemoval}
            toolMode={toolMode}
            onToggleRemoveBg={handleToggleRemoveBg}
            onSelectBgColor={handleSelectBgColor}
            onToleranceLive={(val) => {
              beginContinuousEdit();
              setEditorState((prev) => ({
                ...prev,
                bgRemoval: { ...prev.bgRemoval, tolerance: val },
              }));
            }}
            onToleranceCommit={endContinuousEdit}
            onFeatherLive={(val) => {
              beginContinuousEdit();
              setEditorState((prev) => ({
                ...prev,
                bgRemoval: { ...prev.bgRemoval, feather: val },
              }));
            }}
            onFeatherCommit={endContinuousEdit}
            onChangeToolMode={(mode) => {
              setToolMode(mode);
              if (mode !== 'crop') {
                setMobileTab(null);
              }
            }}
            onClearTouchUps={() =>
              commitState((prev) => ({
                ...prev,
                bgRemoval: {
                  ...prev.bgRemoval,
                  extraSeeds: [],
                  strokes: [],
                },
              }))
            }
          />
        )}

        {(mobileTab === 'crop' || mobileTab === 'adjust' || mobileTab === 'save') && (
          <AdjustmentsPanel
            section={mobileTab === 'crop' ? 'crop' : mobileTab === 'adjust' ? 'edit' : 'save'}
            hasImage={Boolean(imageElement)}
            imageMeta={imageMeta}
            adjustments={editorState.adjustments}
            transform={editorState.transform}
            filter={editorState.filter}
            cropAspectLocked={editorState.cropAspectLocked}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            activePresetSlug={activePreset?.slug ?? null}
            activePresetName={activePreset?.name ?? null}
            exportFormat={exportFormat}
            quality={quality}
            targetSizeEnabled={targetSizeEnabled}
            targetSizeValue={targetSizeValue}
            targetSizeUnit={targetSizeUnit}
            estimatedBytes={estimatedBytes}
            isEstimating={isEstimating}
            underTargetLimit={underTargetLimit}
            isExporting={isExporting}
            onAdjustmentLive={(key: keyof Adjustments, val: number) => {
              beginContinuousEdit();
              setEditorState((prev) => ({
                ...prev,
                adjustments: { ...prev.adjustments, [key]: val },
              }));
            }}
            onAdjustmentCommit={endContinuousEdit}
            onResetAdjustments={() =>
              commitState((prev) => ({
                ...prev,
                adjustments: { ...DEFAULT_ADJUSTMENTS },
                filter: 'none',
              }))
            }
            onRotate90={(delta) =>
              commitState((prev) => {
                const nextRot = (((prev.transform.rotate90 + delta) % 360) + 360) % 360 as
                  | 0
                  | 90
                  | 180
                  | 270;
                return {
                  ...prev,
                  transform: { ...prev.transform, rotate90: nextRot },
                };
              })
            }
            onFlip={(axis) =>
              commitState((prev) => ({
                ...prev,
                transform: {
                  ...prev.transform,
                  flipH: axis === 'h' ? !prev.transform.flipH : prev.transform.flipH,
                  flipV: axis === 'v' ? !prev.transform.flipV : prev.transform.flipV,
                },
              }))
            }
            onStraightenLive={(deg) => {
              beginContinuousEdit();
              setEditorState((prev) => ({
                ...prev,
                transform: { ...prev.transform, straighten: deg },
              }));
            }}
            onStraightenCommit={endContinuousEdit}
            onToggleCropLock={() =>
              commitState((prev) => ({
                ...prev,
                cropAspectLocked: !prev.cropAspectLocked,
              }))
            }
            onResetCrop={() =>
              commitState((prev) => ({ ...prev, crop: { ...FULL_CROP } }))
            }
            onSelectFilter={(filter: FilterId) =>
              commitState((prev) => ({ ...prev, filter }))
            }
            onChangeFormat={setExportFormat}
            onChangeQuality={(q) => {
              setTargetSizeEnabled(false);
              setQuality(q);
            }}
            onToggleTargetSize={setTargetSizeEnabled}
            onChangeTargetValue={setTargetSizeValue}
            onChangeTargetUnit={setTargetSizeUnit}
            onAutoOptimize={() => void runCompressionPass(true)}
            onExport={() => void handleExport()}
          />
        )}
      </MobileBottomSheet>

      <MobileBottomNav
        activeTab={mobileTab}
        onSelectTab={(tab) => setMobileTab((curr) => (curr === tab ? null : tab))}
      />

      {exportNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-5 right-4 z-50 rounded-lg border border-emerald-500/40 bg-slate-900/95 px-3.5 py-2 text-xs font-medium text-emerald-300 shadow-lg"
        >
          {exportNotice}
        </div>
      )}
    </div>
  );
}
