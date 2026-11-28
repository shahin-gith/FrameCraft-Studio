import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  FileArchive,
  SlidersHorizontal,
} from 'lucide-react';
import { AdjustmentsPanel } from './components/AdjustmentsPanel';
import { BatchFilmstrip, FilmstripItem } from './components/BatchFilmstrip';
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
  BatchApplyScope,
  BatchPhotoItemState,
  BgBrushStroke,
  BgSeedPoint,
  CanvasToolMode,
  CropRect,
  DesktopInspectorTab,
  EditorState,
  ExportFormat,
  ExportSettings,
  FilterId,
  ImageSourceMeta,
  MobileSheetTab,
  Preset,
  SizeUnit,
} from './types/editor';
import {
  applyBatchScopeToPhotos,
  applyCustomSizeToEditorState,
  applyPresetToEditorState,
  cloneEditorState,
  createInitialEditorState,
  DEFAULT_EXPORT_SETTINGS,
  removePhotoFromBatch,
} from './utils/batchOperations';
import {
  compressCanvasToTarget,
  renderExportCanvas,
} from './utils/canvasProcessor';
import {
  buildExportFilename,
  computeCenteredCrop,
  computeRotatedBoundingBox,
  DEFAULT_ADJUSTMENTS,
  formatBytes,
  FULL_CROP,
  parseMaxSizeToBytes,
} from './utils/editorMath';
import { buildZipBlob } from './utils/zipBuilder';

interface PhotoSnapshot {
  editorState: EditorState;
  exportSettings: ExportSettings;
}

interface PhotoQueueItem extends BatchPhotoItemState {
  imageElement: HTMLImageElement;
  thumbUrl: string;
  undoStack: PhotoSnapshot[];
  redoStack: PhotoSnapshot[];
}

const FALLBACK_EDITOR_STATE: EditorState = createInitialEditorState(1280, 720);

function createThumbnailDataUrl(img: HTMLImageElement): string {
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const maxDim = 96;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.72);
}

function loadImageElement(
  url: string,
  name: string,
  byteSize: number,
  mimeType: string,
  revokeAfter?: boolean
): Promise<PhotoQueueItem> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      const thumbUrl = createThumbnailDataUrl(img);
      if (revokeAfter) URL.revokeObjectURL(url);
      resolve({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        imageElement: img,
        thumbUrl,
        meta: {
          name,
          naturalWidth: natW,
          naturalHeight: natH,
          originalBytes: byteSize,
          mimeType,
        },
        editorState: createInitialEditorState(natW, natH),
        exportSettings: { ...DEFAULT_EXPORT_SETTINGS },
        undoStack: [],
        redoStack: [],
      });
    };
    img.onerror = () => {
      if (revokeAfter) URL.revokeObjectURL(url);
      reject(new Error(`Could not load ${name}`));
    };
    img.src = url;
  });
}

const SCOPE_LABELS: Record<BatchApplyScope, string> = {
  preset: 'Preset & Size',
  bg: 'Background Removal',
  adjustments: 'Filters & Light',
  transform: 'Rotate & Flip',
  export: 'Format & Size Limit',
  all: 'All Settings',
};

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [photos, setPhotos] = useState<PhotoQueueItem[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [applyToAll, setApplyToAll] = useState<boolean>(false);

  const [desktopTab, setDesktopTab] = useState<DesktopInspectorTab>('removebg');
  const [toolMode, setToolMode] = useState<CanvasToolMode>('crop');

  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [isEstimating, setIsEstimating] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isBatchExporting, setIsBatchExporting] = useState<boolean>(false);
  const [batchExportProgress, setBatchExportProgress] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileSheetTab>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setExportNotice(msg);
    window.setTimeout(() => {
      setExportNotice((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const activePhotoIndex = useMemo(
    () => photos.findIndex((p) => p.id === activePhotoId),
    [photos, activePhotoId]
  );

  const activePhoto = useMemo(
    () => (activePhotoIndex >= 0 ? photos[activePhotoIndex] : null),
    [photos, activePhotoIndex]
  );

  const imageElement = activePhoto?.imageElement ?? null;
  const imageMeta: ImageSourceMeta | null = activePhoto?.meta ?? null;
  const editorState = activePhoto?.editorState ?? FALLBACK_EDITOR_STATE;
  const exportSettings = activePhoto?.exportSettings ?? DEFAULT_EXPORT_SETTINGS;

  const activePreset = useMemo<Preset | null>(
    () => PRESETS.find((p) => p.id === editorState.activePresetId) ?? null,
    [editorState.activePresetId]
  );

  // Commit discrete edit (with Undo snapshot) to either active photo or all photos
  const commitPhotoUpdate = useCallback(
    (
      updater: (photo: PhotoQueueItem) => {
        editorState?: EditorState;
        exportSettings?: ExportSettings;
      },
      options?: { forceAll?: boolean; forceSingle?: boolean }
    ) => {
      setPhotos((prev) =>
        prev.map((photo) => {
          const isTarget = options?.forceAll
            ? true
            : options?.forceSingle
              ? photo.id === activePhotoId
              : applyToAll || photo.id === activePhotoId;
          if (!isTarget) return photo;

          const snapshot: PhotoSnapshot = {
            editorState: cloneEditorState(photo.editorState),
            exportSettings: { ...photo.exportSettings },
          };
          const patch = updater(photo);
          return {
            ...photo,
            editorState: patch.editorState ?? photo.editorState,
            exportSettings: patch.exportSettings ?? photo.exportSettings,
            undoStack: [...photo.undoStack.slice(-29), snapshot],
            redoStack: [],
          };
        })
      );
    },
    [activePhotoId, applyToAll]
  );

  // Continuous slider/crop drag helpers
  const dragOriginsRef = useRef<Map<string, PhotoSnapshot> | null>(null);

  const beginContinuousEdit = useCallback(
    (forceSingle = false) => {
      if (dragOriginsRef.current) return;
      setPhotos((curr) => {
        const origins = new Map<string, PhotoSnapshot>();
        for (const p of curr) {
          if (forceSingle ? p.id === activePhotoId : applyToAll || p.id === activePhotoId) {
            origins.set(p.id, {
              editorState: cloneEditorState(p.editorState),
              exportSettings: { ...p.exportSettings },
            });
          }
        }
        dragOriginsRef.current = origins;
        return curr;
      });
    },
    [activePhotoId, applyToAll]
  );

  const livePhotoUpdate = useCallback(
    (
      updater: (photo: PhotoQueueItem) => EditorState,
      forceSingle = false
    ) => {
      setPhotos((prev) =>
        prev.map((p) => {
          const isTarget = forceSingle
            ? p.id === activePhotoId
            : applyToAll || p.id === activePhotoId;
          if (!isTarget) return p;
          return {
            ...p,
            editorState: updater(p),
          };
        })
      );
    },
    [activePhotoId, applyToAll]
  );

  const endContinuousEdit = useCallback(() => {
    const origins = dragOriginsRef.current;
    if (!origins || origins.size === 0) {
      dragOriginsRef.current = null;
      return;
    }
    dragOriginsRef.current = null;
    setPhotos((prev) =>
      prev.map((p) => {
        const orig = origins.get(p.id);
        if (!orig) return p;
        return {
          ...p,
          undoStack: [...p.undoStack.slice(-29), orig],
          redoStack: [],
        };
      })
    );
  }, []);

  const handleUndo = useCallback(() => {
    if (!activePhotoId) return;
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhotoId || p.undoStack.length === 0) return p;
        const previous = p.undoStack[p.undoStack.length - 1];
        const currentSnap: PhotoSnapshot = {
          editorState: cloneEditorState(p.editorState),
          exportSettings: { ...p.exportSettings },
        };
        return {
          ...p,
          editorState: previous.editorState,
          exportSettings: previous.exportSettings,
          undoStack: p.undoStack.slice(0, -1),
          redoStack: [...p.redoStack, currentSnap],
        };
      })
    );
  }, [activePhotoId]);

  const handleRedo = useCallback(() => {
    if (!activePhotoId) return;
    setPhotos((prev) =>
      prev.map((p) => {
        if (p.id !== activePhotoId || p.redoStack.length === 0) return p;
        const next = p.redoStack[p.redoStack.length - 1];
        const currentSnap: PhotoSnapshot = {
          editorState: cloneEditorState(p.editorState),
          exportSettings: { ...p.exportSettings },
        };
        return {
          ...p,
          editorState: next.editorState,
          exportSettings: next.exportSettings,
          undoStack: [...p.undoStack, currentSnap],
          redoStack: p.redoStack.slice(0, -1),
        };
      })
    );
  }, [activePhotoId]);

  const appendLoadedPhotos = useCallback((loaded: PhotoQueueItem[]) => {
    if (loaded.length === 0) return;
    setPhotos((prev) => [...prev, ...loaded]);
    setActivePhotoId(loaded[0].id);
    setToolMode('crop');
  }, []);

  const handleFilesLoad = useCallback(
    async (files: File[]) => {
      const imageFiles = files.filter((f) => f.type.startsWith('image/'));
      if (imageFiles.length === 0) return;
      const loaded = await Promise.all(
        imageFiles.map((file) => {
          const objUrl = URL.createObjectURL(file);
          return loadImageElement(
            objUrl,
            file.name,
            file.size,
            file.type || 'image/jpeg',
            true
          );
        })
      );
      appendLoadedPhotos(loaded);
    },
    [appendLoadedPhotos]
  );

  const loadSampleItem = useCallback(async (index: number): Promise<PhotoQueueItem> => {
    const sample = SAMPLE_IMAGES[index] ?? SAMPLE_IMAGES[0];
    try {
      const res = await fetch(sample.url);
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      return await loadImageElement(
        objUrl,
        sample.fileName,
        blob.size,
        blob.type || 'image/jpeg',
        true
      );
    } catch {
      return await loadImageElement(
        sample.url,
        sample.fileName,
        420 * 1024,
        'image/jpeg',
        false
      );
    }
  }, []);

  const handleLoadSample = useCallback(
    async (index = 0) => {
      const item = await loadSampleItem(index);
      appendLoadedPhotos([item]);
    },
    [loadSampleItem, appendLoadedPhotos]
  );

  const handleLoadSampleBatch = useCallback(async () => {
    const items = await Promise.all(
      SAMPLE_IMAGES.map((_, idx) => loadSampleItem(idx))
    );
    appendLoadedPhotos(items);
    showNotice(`Loaded ${items.length} sample photos`);
  }, [loadSampleItem, appendLoadedPhotos, showNotice]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const auto = params.get('autostart');
    if (auto === 'batch') {
      void handleLoadSampleBatch();
    } else if (auto === '1') {
      void handleLoadSample(0);
    }
  }, [handleLoadSample, handleLoadSampleBatch]);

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

  const handleSelectPhoto = useCallback((id: string) => {
    setActivePhotoId(id);
    setToolMode('crop');
  }, []);

  const handleRemovePhoto = useCallback(
    (id: string) => {
      setPhotos((prev) => {
        const { nextPhotos, nextActiveId } = removePhotoFromBatch(
          prev,
          activePhotoId,
          id
        );
        setActivePhotoId(nextActiveId);
        if (nextPhotos.length <= 1) {
          setApplyToAll(false);
        }
        return nextPhotos;
      });
    },
    [activePhotoId]
  );

  const handleApplyScopeToAll = useCallback(
    (scope: BatchApplyScope) => {
      if (!activePhotoId || photos.length <= 1) return;
      setPhotos((prev) => {
        const withSnapshots = prev.map((p) => {
          if (p.id === activePhotoId) return p;
          return {
            ...p,
            undoStack: [
              ...p.undoStack.slice(-29),
              {
                editorState: cloneEditorState(p.editorState),
                exportSettings: { ...p.exportSettings },
              },
            ],
            redoStack: [],
          };
        });
        return applyBatchScopeToPhotos(withSnapshots, activePhotoId, scope);
      });
      showNotice(`Applied ${SCOPE_LABELS[scope]} to all ${photos.length} photos`);
    },
    [activePhotoId, photos.length, showNotice]
  );

  const handleSelectPreset = useCallback(
    (preset: Preset) => {
      commitPhotoUpdate((photo) => {
        const nextEd = applyPresetToEditorState(
          photo.editorState,
          preset,
          photo.meta.naturalWidth,
          photo.meta.naturalHeight
        );
        const keepPngForTransparency =
          photo.editorState.bgRemoval.enabled &&
          photo.editorState.bgRemoval.bgColor === 'transparent';
        const nextExport: ExportSettings = {
          ...photo.exportSettings,
          format: keepPngForTransparency
            ? photo.exportSettings.format
            : preset.recommendedFormat,
          targetSizeEnabled: true,
          targetSizeValue: preset.maxSizeValue,
          targetSizeUnit: preset.maxSizeUnit,
        };
        return { editorState: nextEd, exportSettings: nextExport };
      });
      setToolMode('crop');
    },
    [commitPhotoUpdate]
  );

  const handleApplyCustomSize = useCallback(
    (width: number, height: number) => {
      commitPhotoUpdate((photo) => ({
        editorState: applyCustomSizeToEditorState(
          photo.editorState,
          width,
          height,
          photo.meta.naturalWidth,
          photo.meta.naturalHeight
        ),
      }));
      setToolMode('crop');
    },
    [commitPhotoUpdate]
  );

  const handleToggleRemoveBg = useCallback(() => {
    commitPhotoUpdate((photo) => {
      const nextEnabled = !photo.editorState.bgRemoval.enabled;
      const shouldSwitchToPng =
        nextEnabled &&
        photo.editorState.bgRemoval.bgColor === 'transparent' &&
        photo.exportSettings.format === 'jpg';
      if (!nextEnabled) {
        setToolMode('crop');
      }
      return {
        editorState: {
          ...photo.editorState,
          bgRemoval: {
            ...photo.editorState.bgRemoval,
            enabled: nextEnabled,
          },
        },
        exportSettings: shouldSwitchToPng
          ? { ...photo.exportSettings, format: 'png' }
          : photo.exportSettings,
      };
    });
  }, [commitPhotoUpdate]);

  const handleSelectBgColor = useCallback(
    (color: string) => {
      commitPhotoUpdate((photo) => {
        const photoPreset = PRESETS.find(
          (pr) => pr.id === photo.editorState.activePresetId
        );
        let nextFormat = photo.exportSettings.format;
        if (color === 'transparent' && nextFormat === 'jpg') {
          nextFormat = 'png';
        } else if (color !== 'transparent' && photoPreset?.recommendedFormat) {
          nextFormat = photoPreset.recommendedFormat;
        }
        return {
          editorState: {
            ...photo.editorState,
            bgRemoval: {
              ...photo.editorState.bgRemoval,
              enabled: true,
              bgColor: color,
            },
          },
          exportSettings: {
            ...photo.exportSettings,
            format: nextFormat,
          },
        };
      });
    },
    [commitPhotoUpdate]
  );

  const handleMakeWhiteBackground = useCallback(() => {
    if (!imageElement) return;
    handleSelectBgColor('#FFFFFF');
  }, [imageElement, handleSelectBgColor]);

  const updateExportSettings = useCallback(
    (updater: (prev: ExportSettings) => ExportSettings) => {
      commitPhotoUpdate((photo) => ({
        exportSettings: updater(photo.exportSettings),
      }));
    },
    [commitPhotoUpdate]
  );

  const targetMaxBytes = useMemo(
    () =>
      exportSettings.targetSizeEnabled
        ? parseMaxSizeToBytes(
            exportSettings.targetSizeValue,
            exportSettings.targetSizeUnit
          )
        : 0,
    [
      exportSettings.targetSizeEnabled,
      exportSettings.targetSizeValue,
      exportSettings.targetSizeUnit,
    ]
  );

  const runCompressionPass = useCallback(
    async (applyOptimalQuality: boolean) => {
      if (!activePhoto) return;
      setIsEstimating(true);
      try {
        const { imageElement: img, editorState: ed, exportSettings: exp } = activePhoto;
        const maxBytes = exp.targetSizeEnabled
          ? parseMaxSizeToBytes(exp.targetSizeValue, exp.targetSizeUnit)
          : 0;
        const exportCanvas = renderExportCanvas(
          img,
          ed.transform,
          ed.adjustments,
          ed.filter,
          ed.crop,
          ed.outputWidth,
          ed.outputHeight,
          ed.bgRemoval
        );
        const result = await compressCanvasToTarget(
          exportCanvas,
          exp.format,
          exp.quality,
          maxBytes,
          applyOptimalQuality && exp.targetSizeEnabled
        );
        setEstimatedBytes(result.blob.size);
        if (
          applyOptimalQuality &&
          result.wasAutoOptimized &&
          exp.format !== 'png' &&
          result.qualityUsed !== exp.quality
        ) {
          setPhotos((prev) =>
            prev.map((p) =>
              p.id === activePhoto.id
                ? {
                    ...p,
                    exportSettings: {
                      ...p.exportSettings,
                      quality: result.qualityUsed,
                    },
                  }
                : p
            )
          );
        }
      } finally {
        setIsEstimating(false);
      }
    },
    [activePhoto]
  );

  useEffect(() => {
    if (!activePhoto) {
      setEstimatedBytes(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void runCompressionPass(activePhoto.exportSettings.targetSizeEnabled);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [
    activePhoto?.id,
    activePhoto?.editorState,
    activePhoto?.exportSettings.format,
    activePhoto?.exportSettings.quality,
    activePhoto?.exportSettings.targetSizeEnabled,
    activePhoto?.exportSettings.targetSizeValue,
    activePhoto?.exportSettings.targetSizeUnit,
    runCompressionPass,
  ]);

  const handleExport = useCallback(async () => {
    if (!activePhoto) return;
    setIsExporting(true);
    try {
      const { imageElement: img, editorState: ed, exportSettings: exp } = activePhoto;
      const maxBytes = exp.targetSizeEnabled
        ? parseMaxSizeToBytes(exp.targetSizeValue, exp.targetSizeUnit)
        : 0;
      const exportCanvas = renderExportCanvas(
        img,
        ed.transform,
        ed.adjustments,
        ed.filter,
        ed.crop,
        ed.outputWidth,
        ed.outputHeight,
        ed.bgRemoval
      );
      const result = await compressCanvasToTarget(
        exportCanvas,
        exp.format,
        exp.quality,
        maxBytes,
        exp.targetSizeEnabled
      );
      setEstimatedBytes(result.blob.size);
      const photoPreset = PRESETS.find((p) => p.id === ed.activePresetId);
      const baseName = activePhoto.meta.name.replace(/\.[^.]+$/, '');
      const filename = buildExportFilename(
        photoPreset?.slug ?? baseName,
        ed.outputWidth,
        ed.outputHeight,
        exp.format
      );

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      showNotice(`Saved ${filename}`);
    } finally {
      setIsExporting(false);
    }
  }, [activePhoto, showNotice]);

  const handleExportAllZip = useCallback(async () => {
    if (photos.length === 0) return;
    setIsBatchExporting(true);
    try {
      const entries: { filename: string; data: Uint8Array }[] = [];
      for (let i = 0; i < photos.length; i++) {
        const photo = photos[i];
        setBatchExportProgress(`${i + 1}/${photos.length}`);
        const ed = photo.editorState;
        const exp = photo.exportSettings;
        const maxBytes = exp.targetSizeEnabled
          ? parseMaxSizeToBytes(exp.targetSizeValue, exp.targetSizeUnit)
          : 0;
        const exportCanvas = renderExportCanvas(
          photo.imageElement,
          ed.transform,
          ed.adjustments,
          ed.filter,
          ed.crop,
          ed.outputWidth,
          ed.outputHeight,
          ed.bgRemoval
        );
        const result = await compressCanvasToTarget(
          exportCanvas,
          exp.format,
          exp.quality,
          maxBytes,
          exp.targetSizeEnabled
        );
        const buffer = await result.blob.arrayBuffer();
        const photoPreset = PRESETS.find((p) => p.id === ed.activePresetId);
        const rawBase = photo.meta.name.replace(/\.[^.]+$/, '');
        const label = photoPreset ? `${rawBase}-${photoPreset.slug}` : rawBase;
        const filename = buildExportFilename(
          label,
          ed.outputWidth,
          ed.outputHeight,
          exp.format
        );
        entries.push({ filename, data: new Uint8Array(buffer) });
      }

      const zipBlob = buildZipBlob(entries);
      const zipName = `framecraft-batch-${photos.length}-photos.zip`;
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = zipName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      showNotice(`Saved ${photos.length} photos in ${zipName}`);
    } finally {
      setIsBatchExporting(false);
      setBatchExportProgress(null);
    }
  }, [photos, showNotice]);

  const filmstripItems = useMemo<FilmstripItem[]>(
    () =>
      photos.map((p) => ({
        id: p.id,
        thumbUrl: p.thumbUrl,
        meta: p.meta,
        outputWidth: p.editorState.outputWidth,
        outputHeight: p.editorState.outputHeight,
        bgRemoved: p.editorState.bgRemoval.enabled,
        filterActive: p.editorState.filter !== 'none',
      })),
    [photos]
  );

  const underTargetLimit =
    !exportSettings.targetSizeEnabled ||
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
        multiple
        className="hidden"
        aria-label="Upload image files"
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          if (list.length > 0) void handleFilesLoad(list);
          e.target.value = '';
        }}
      />

      <TopBar
        hasImage={Boolean(imageElement)}
        imageMeta={imageMeta}
        photoCount={photos.length}
        activePhotoIndex={activePhotoIndex}
        canUndo={(activePhoto?.undoStack.length ?? 0) > 0}
        canRedo={(activePhoto?.redoStack.length ?? 0) > 0}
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

        {/* Center Multi-Photo Queue Strip + Interactive Canvas */}
        <div className="flex flex-1 min-w-0 min-h-0 flex-col h-full">
          <BatchFilmstrip
            items={filmstripItems}
            activePhotoId={activePhotoId}
            applyToAll={applyToAll}
            isBatchExporting={isBatchExporting}
            batchExportProgress={batchExportProgress}
            onSelectPhoto={handleSelectPhoto}
            onRemovePhoto={handleRemovePhoto}
            onAddPhotosClick={() => fileInputRef.current?.click()}
            onLoadSampleBatch={() => void handleLoadSampleBatch()}
            onToggleApplyToAll={(enabled) => setApplyToAll(enabled)}
            onApplyScopeToAll={handleApplyScopeToAll}
            onExportAllZip={() => void handleExportAllZip()}
          />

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
              beginContinuousEdit(true);
              livePhotoUpdate((p) => ({ ...p.editorState, crop }), true);
            }}
            onCropCommit={(crop: CropRect) => {
              livePhotoUpdate((p) => ({ ...p.editorState, crop }), true);
              endContinuousEdit();
            }}
            onResetCrop={() =>
              commitPhotoUpdate(
                (photo) => {
                  const prev = photo.editorState;
                  if (prev.cropAspectLocked && prev.outputWidth && prev.outputHeight) {
                    const rot = computeRotatedBoundingBox(
                      photo.meta.naturalWidth,
                      photo.meta.naturalHeight,
                      prev.transform.rotate90
                    );
                    return {
                      editorState: {
                        ...prev,
                        crop: computeCenteredCrop(
                          rot.width,
                          rot.height,
                          prev.outputWidth / prev.outputHeight
                        ),
                      },
                    };
                  }
                  return { editorState: { ...prev, crop: { ...FULL_CROP } } };
                },
                { forceSingle: true }
              )
            }
            onToggleCropLock={() =>
              commitPhotoUpdate((photo) => ({
                editorState: {
                  ...photo.editorState,
                  cropAspectLocked: !photo.editorState.cropAspectLocked,
                },
              }))
            }
            onPickBgSeed={(pt: BgSeedPoint) =>
              commitPhotoUpdate(
                (photo) => ({
                  editorState: {
                    ...photo.editorState,
                    bgRemoval: {
                      ...photo.editorState.bgRemoval,
                      enabled: true,
                      extraSeeds: [...photo.editorState.bgRemoval.extraSeeds, pt],
                    },
                  },
                }),
                { forceSingle: true }
              )
            }
            onCommitBrushStroke={(stroke: BgBrushStroke) =>
              commitPhotoUpdate(
                (photo) => ({
                  editorState: {
                    ...photo.editorState,
                    bgRemoval: {
                      ...photo.editorState.bgRemoval,
                      enabled: true,
                      strokes: [...photo.editorState.bgRemoval.strokes, stroke],
                    },
                  },
                }),
                { forceSingle: true }
              )
            }
            onExitTouchUpMode={() => setToolMode('crop')}
            onFilesDrop={(files) => void handleFilesLoad(files)}
            onBrowseClick={() => fileInputRef.current?.click()}
            onLoadSample={(idx) => void handleLoadSample(idx)}
            onLoadSampleBatch={() => void handleLoadSampleBatch()}
          />
        </div>

        {/* Desktop Right Sidebar (>= 1024px) */}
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

          {/* Scope Cue Banner when Editing All Photos Live */}
          {photos.length > 1 && applyToAll && (
            <div className="shrink-0 bg-indigo-500/15 border-b border-indigo-500/30 px-3 py-1.5 flex items-center justify-between text-[11px] text-indigo-200">
              <span>Syncing changes to all {photos.length} photos</span>
              <button
                type="button"
                onClick={() => setApplyToAll(false)}
                className="font-semibold text-indigo-300 hover:text-white underline underline-offset-2"
              >
                Single
              </button>
            </div>
          )}

          {/* Active Tab Body */}
          <div className="flex-1 overflow-y-auto studio-scroll">
            {desktopTab === 'removebg' && (
              <RemoveBgPanel
                hasImage={Boolean(imageElement)}
                photoCount={photos.length}
                bgRemoval={editorState.bgRemoval}
                toolMode={toolMode}
                onToggleRemoveBg={handleToggleRemoveBg}
                onSelectBgColor={handleSelectBgColor}
                onToleranceLive={(val) => {
                  beginContinuousEdit();
                  livePhotoUpdate((p) => ({
                    ...p.editorState,
                    bgRemoval: { ...p.editorState.bgRemoval, tolerance: val },
                  }));
                }}
                onToleranceCommit={endContinuousEdit}
                onFeatherLive={(val) => {
                  beginContinuousEdit();
                  livePhotoUpdate((p) => ({
                    ...p.editorState,
                    bgRemoval: { ...p.editorState.bgRemoval, feather: val },
                  }));
                }}
                onFeatherCommit={endContinuousEdit}
                onChangeToolMode={setToolMode}
                onClearTouchUps={() =>
                  commitPhotoUpdate(
                    (photo) => ({
                      editorState: {
                        ...photo.editorState,
                        bgRemoval: {
                          ...photo.editorState.bgRemoval,
                          extraSeeds: [],
                          strokes: [],
                        },
                      },
                    }),
                    { forceSingle: true }
                  )
                }
                onApplyBgToAll={() => handleApplyScopeToAll('bg')}
              />
            )}

            {(desktopTab === 'adjust' || desktopTab === 'save') && (
              <AdjustmentsPanel
                section={desktopTab === 'adjust' ? 'edit' : 'save'}
                hasImage={Boolean(imageElement)}
                photoCount={photos.length}
                imageMeta={imageMeta}
                adjustments={editorState.adjustments}
                transform={editorState.transform}
                filter={editorState.filter}
                cropAspectLocked={editorState.cropAspectLocked}
                outputWidth={editorState.outputWidth}
                outputHeight={editorState.outputHeight}
                activePresetSlug={activePreset?.slug ?? null}
                activePresetName={activePreset?.name ?? null}
                exportFormat={exportSettings.format}
                quality={exportSettings.quality}
                targetSizeEnabled={exportSettings.targetSizeEnabled}
                targetSizeValue={exportSettings.targetSizeValue}
                targetSizeUnit={exportSettings.targetSizeUnit}
                estimatedBytes={estimatedBytes}
                isEstimating={isEstimating}
                underTargetLimit={underTargetLimit}
                isExporting={isExporting}
                isBatchExporting={isBatchExporting}
                onAdjustmentLive={(key: keyof Adjustments, val: number) => {
                  beginContinuousEdit();
                  livePhotoUpdate((p) => ({
                    ...p.editorState,
                    adjustments: { ...p.editorState.adjustments, [key]: val },
                  }));
                }}
                onAdjustmentCommit={endContinuousEdit}
                onResetAdjustments={() =>
                  commitPhotoUpdate((photo) => ({
                    editorState: {
                      ...photo.editorState,
                      adjustments: { ...DEFAULT_ADJUSTMENTS },
                      filter: 'none',
                    },
                  }))
                }
                onRotate90={(delta) =>
                  commitPhotoUpdate((photo) => {
                    const nextRot = (((photo.editorState.transform.rotate90 + delta) % 360) +
                      360) %
                      360 as 0 | 90 | 180 | 270;
                    return {
                      editorState: {
                        ...photo.editorState,
                        transform: {
                          ...photo.editorState.transform,
                          rotate90: nextRot,
                        },
                      },
                    };
                  })
                }
                onFlip={(axis) =>
                  commitPhotoUpdate((photo) => ({
                    editorState: {
                      ...photo.editorState,
                      transform: {
                        ...photo.editorState.transform,
                        flipH:
                          axis === 'h'
                            ? !photo.editorState.transform.flipH
                            : photo.editorState.transform.flipH,
                        flipV:
                          axis === 'v'
                            ? !photo.editorState.transform.flipV
                            : photo.editorState.transform.flipV,
                      },
                    },
                  }))
                }
                onStraightenLive={(deg) => {
                  beginContinuousEdit();
                  livePhotoUpdate((p) => ({
                    ...p.editorState,
                    transform: { ...p.editorState.transform, straighten: deg },
                  }));
                }}
                onStraightenCommit={endContinuousEdit}
                onToggleCropLock={() =>
                  commitPhotoUpdate((photo) => ({
                    editorState: {
                      ...photo.editorState,
                      cropAspectLocked: !photo.editorState.cropAspectLocked,
                    },
                  }))
                }
                onResetCrop={() =>
                  commitPhotoUpdate(
                    (photo) => ({
                      editorState: { ...photo.editorState, crop: { ...FULL_CROP } },
                    }),
                    { forceSingle: true }
                  )
                }
                onSelectFilter={(filter: FilterId) =>
                  commitPhotoUpdate((photo) => ({
                    editorState: { ...photo.editorState, filter },
                  }))
                }
                onChangeFormat={(fmt: ExportFormat) =>
                  updateExportSettings((prev) => ({ ...prev, format: fmt }))
                }
                onChangeQuality={(q) =>
                  updateExportSettings((prev) => ({
                    ...prev,
                    targetSizeEnabled: false,
                    quality: q,
                  }))
                }
                onToggleTargetSize={(enabled) =>
                  updateExportSettings((prev) => ({
                    ...prev,
                    targetSizeEnabled: enabled,
                  }))
                }
                onChangeTargetValue={(val) =>
                  updateExportSettings((prev) => ({
                    ...prev,
                    targetSizeValue: val,
                  }))
                }
                onChangeTargetUnit={(unit: SizeUnit) =>
                  updateExportSettings((prev) => ({
                    ...prev,
                    targetSizeUnit: unit,
                  }))
                }
                onAutoOptimize={() => void runCompressionPass(true)}
                onExport={() => void handleExport()}
                onApplyLookToAll={() => handleApplyScopeToAll('adjustments')}
                onApplyExportToAll={() => handleApplyScopeToAll('export')}
                onExportAllZip={() => void handleExportAllZip()}
              />
            )}
          </div>

          {/* Pinned Bottom Summary & Quick Save */}
          {desktopTab !== 'save' && (
            <div className="shrink-0 border-t border-slate-800/80 bg-slate-950/60 p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-mono tabular-nums">
                  {editorState.outputWidth}×{editorState.outputHeight} ·{' '}
                  {exportSettings.format.toUpperCase()}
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
              <div
                className={`grid gap-2 ${
                  photos.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  disabled={!imageElement || isExporting}
                  onClick={() => void handleExport()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-400 active:bg-indigo-600 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isExporting ? 'Saving...' : 'Download Photo'}</span>
                </button>
                {photos.length > 1 && (
                  <button
                    type="button"
                    disabled={!imageElement || isBatchExporting}
                    onClick={() => void handleExportAllZip()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isBatchExporting
                        ? batchExportProgress || 'Zipping...'
                        : `All (${photos.length}) ZIP`}
                    </span>
                  </button>
                )}
              </div>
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
            photoCount={photos.length}
            bgRemoval={editorState.bgRemoval}
            toolMode={toolMode}
            onToggleRemoveBg={handleToggleRemoveBg}
            onSelectBgColor={handleSelectBgColor}
            onToleranceLive={(val) => {
              beginContinuousEdit();
              livePhotoUpdate((p) => ({
                ...p.editorState,
                bgRemoval: { ...p.editorState.bgRemoval, tolerance: val },
              }));
            }}
            onToleranceCommit={endContinuousEdit}
            onFeatherLive={(val) => {
              beginContinuousEdit();
              livePhotoUpdate((p) => ({
                ...p.editorState,
                bgRemoval: { ...p.editorState.bgRemoval, feather: val },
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
              commitPhotoUpdate(
                (photo) => ({
                  editorState: {
                    ...photo.editorState,
                    bgRemoval: {
                      ...photo.editorState.bgRemoval,
                      extraSeeds: [],
                      strokes: [],
                    },
                  },
                }),
                { forceSingle: true }
              )
            }
            onApplyBgToAll={() => {
              handleApplyScopeToAll('bg');
              setMobileTab(null);
            }}
          />
        )}

        {(mobileTab === 'crop' || mobileTab === 'adjust' || mobileTab === 'save') && (
          <AdjustmentsPanel
            section={
              mobileTab === 'crop' ? 'crop' : mobileTab === 'adjust' ? 'edit' : 'save'
            }
            hasImage={Boolean(imageElement)}
            photoCount={photos.length}
            imageMeta={imageMeta}
            adjustments={editorState.adjustments}
            transform={editorState.transform}
            filter={editorState.filter}
            cropAspectLocked={editorState.cropAspectLocked}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            activePresetSlug={activePreset?.slug ?? null}
            activePresetName={activePreset?.name ?? null}
            exportFormat={exportSettings.format}
            quality={exportSettings.quality}
            targetSizeEnabled={exportSettings.targetSizeEnabled}
            targetSizeValue={exportSettings.targetSizeValue}
            targetSizeUnit={exportSettings.targetSizeUnit}
            estimatedBytes={estimatedBytes}
            isEstimating={isEstimating}
            underTargetLimit={underTargetLimit}
            isExporting={isExporting}
            isBatchExporting={isBatchExporting}
            onAdjustmentLive={(key: keyof Adjustments, val: number) => {
              beginContinuousEdit();
              livePhotoUpdate((p) => ({
                ...p.editorState,
                adjustments: { ...p.editorState.adjustments, [key]: val },
              }));
            }}
            onAdjustmentCommit={endContinuousEdit}
            onResetAdjustments={() =>
              commitPhotoUpdate((photo) => ({
                editorState: {
                  ...photo.editorState,
                  adjustments: { ...DEFAULT_ADJUSTMENTS },
                  filter: 'none',
                },
              }))
            }
            onRotate90={(delta) =>
              commitPhotoUpdate((photo) => {
                const nextRot = (((photo.editorState.transform.rotate90 + delta) % 360) +
                  360) %
                  360 as 0 | 90 | 180 | 270;
                return {
                  editorState: {
                    ...photo.editorState,
                    transform: {
                      ...photo.editorState.transform,
                      rotate90: nextRot,
                    },
                  },
                };
              })
            }
            onFlip={(axis) =>
              commitPhotoUpdate((photo) => ({
                editorState: {
                  ...photo.editorState,
                  transform: {
                    ...photo.editorState.transform,
                    flipH:
                      axis === 'h'
                        ? !photo.editorState.transform.flipH
                        : photo.editorState.transform.flipH,
                    flipV:
                      axis === 'v'
                        ? !photo.editorState.transform.flipV
                        : photo.editorState.transform.flipV,
                  },
                },
              }))
            }
            onStraightenLive={(deg) => {
              beginContinuousEdit();
              livePhotoUpdate((p) => ({
                ...p.editorState,
                transform: { ...p.editorState.transform, straighten: deg },
              }));
            }}
            onStraightenCommit={endContinuousEdit}
            onToggleCropLock={() =>
              commitPhotoUpdate((photo) => ({
                editorState: {
                  ...photo.editorState,
                  cropAspectLocked: !photo.editorState.cropAspectLocked,
                },
              }))
            }
            onResetCrop={() =>
              commitPhotoUpdate(
                (photo) => ({
                  editorState: { ...photo.editorState, crop: { ...FULL_CROP } },
                }),
                { forceSingle: true }
              )
            }
            onSelectFilter={(filter: FilterId) =>
              commitPhotoUpdate((photo) => ({
                editorState: { ...photo.editorState, filter },
              }))
            }
            onChangeFormat={(fmt: ExportFormat) =>
              updateExportSettings((prev) => ({ ...prev, format: fmt }))
            }
            onChangeQuality={(q) =>
              updateExportSettings((prev) => ({
                ...prev,
                targetSizeEnabled: false,
                quality: q,
              }))
            }
            onToggleTargetSize={(enabled) =>
              updateExportSettings((prev) => ({
                ...prev,
                targetSizeEnabled: enabled,
              }))
            }
            onChangeTargetValue={(val) =>
              updateExportSettings((prev) => ({
                ...prev,
                targetSizeValue: val,
              }))
            }
            onChangeTargetUnit={(unit: SizeUnit) =>
              updateExportSettings((prev) => ({
                ...prev,
                targetSizeUnit: unit,
              }))
            }
            onAutoOptimize={() => void runCompressionPass(true)}
            onExport={() => void handleExport()}
            onApplyLookToAll={() => {
              handleApplyScopeToAll('adjustments');
              setMobileTab(null);
            }}
            onApplyExportToAll={() => {
              handleApplyScopeToAll('export');
              setMobileTab(null);
            }}
            onExportAllZip={() => void handleExportAllZip()}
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
