import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eraser,
  FileArchive,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import { AdjustmentsPanel } from './components/AdjustmentsPanel';
import { BatchFilmstrip, FilmstripItem } from './components/BatchFilmstrip';
import { CanvasWorkspace } from './components/CanvasWorkspace';
import { CardStudioPanel } from './components/CardStudioPanel';
import {
  MobileBottomNav,
  MobileBottomSheet,
} from './components/MobileNavAndSheet';
import { PresetSidebar } from './components/PresetSidebar';
import { RemoveBgPanel } from './components/RemoveBgPanel';
import { SeoToolsModal } from './components/SeoToolsModal';
import { TopBar } from './components/TopBar';
import { PRESETS, SAMPLE_IMAGES } from './data/presets';
import { TEMPLATES } from './data/templates';
import {
  Adjustments,
  BatchApplyScope,
  BatchPhotoItemState,
  BgBrushStroke,
  BgSeedPoint,
  CanvasToolMode,
  CardElementDropPayload,
  CropRect,
  DesktopInspectorTab,
  EditorState,
  ExportFormat,
  ExportSettings,
  FilterId,
  ImageSourceMeta,
  MobileSheetTab,
  PhotocardLayer,
  PhotocardTemplate,
  Preset,
  ScrimOverlay,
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
  generateGradientBackdropDataUrl,
  renderExportCanvas,
} from './utils/canvasProcessor';
import {
  buildExportFilename,
  computeAutoEnhanceAdjustments,
  computeCenteredCrop,
  computeRotatedBoundingBox,
  DEFAULT_ADJUSTMENTS,
  formatBytes,
  FULL_CROP,
  parseMaxSizeToBytes,
} from './utils/editorMath';
import {
  createOverlayImageLayer,
  createQuickElementLayer,
  materializeTemplate,
} from './utils/templateCatalog';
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
  revokeAfter?: boolean,
  isBlankCard?: boolean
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
          isBlankCard,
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
  card: 'Photocard & Text Layers',
  export: 'Format & Size Limit',
  all: 'All Settings',
};

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const overlayImageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [overlayCacheVersion, setOverlayCacheVersion] = useState(0);

  const [photos, setPhotos] = useState<PhotoQueueItem[]>([]);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [applyToAll, setApplyToAll] = useState<boolean>(false);

  const [desktopTab, setDesktopTab] = useState<DesktopInspectorTab>('card');
  const [toolMode, setToolMode] = useState<CanvasToolMode>('crop');
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [lowPcMode, setLowPcMode] = useState<boolean>(() => {
    if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
      return navigator.hardwareConcurrency <= 4;
    }
    return true;
  });

  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [isEstimating, setIsEstimating] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isBatchExporting, setIsBatchExporting] = useState<boolean>(false);
  const [batchExportProgress, setBatchExportProgress] = useState<string | null>(null);
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<MobileSheetTab>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [seoModalOpen, setSeoModalOpen] = useState<boolean>(false);

  // Sync canonical and OpenGraph URL dynamically to current origin + pathname
  useEffect(() => {
    const liveUrl = `${window.location.origin}${window.location.pathname}`;
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', liveUrl);
    const ogUrl = document.querySelector('meta[property="og:url"]');
    if (ogUrl) ogUrl.setAttribute('content', liveUrl);
  }, []);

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

  // Preload overlay images whenever any photo has image layers
  useEffect(() => {
    const cache = overlayImageCacheRef.current;
    for (const layer of editorState.layers) {
      if (layer.type === 'image' && !cache.has(layer.dataUrl)) {
        const img = new Image();
        img.onload = () => setOverlayCacheVersion((v) => v + 1);
        img.src = layer.dataUrl;
        cache.set(layer.dataUrl, img);
      }
    }
  }, [editorState.layers]);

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

  // Continuous slider/crop/layer drag helpers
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
    setToolMode(loaded[0].editorState.layers.length > 0 ? 'layers' : 'crop');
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

      // If user currently has a blank template card open and drops 1 photo, replace its backdrop seamlessly while keeping its card layers!
      if (activePhoto?.meta.isBlankCard && loaded.length === 1) {
        const replacement = loaded[0];
        setPhotos((prev) =>
          prev.map((p) => {
            if (p.id !== activePhoto.id) return p;
            const ed = cloneEditorState(p.editorState);
            const rot = computeRotatedBoundingBox(
              replacement.meta.naturalWidth,
              replacement.meta.naturalHeight,
              ed.transform.rotate90
            );
            ed.crop = computeCenteredCrop(
              rot.width,
              rot.height,
              ed.outputWidth / Math.max(1, ed.outputHeight)
            );
            return {
              ...p,
              imageElement: replacement.imageElement,
              thumbUrl: replacement.thumbUrl,
              meta: { ...replacement.meta, isBlankCard: false },
              editorState: ed,
            };
          })
        );
        showNotice(`Placed ${replacement.meta.name} inside your Photocard`);
        return;
      }

      appendLoadedPhotos(loaded);
    },
    [activePhoto, appendLoadedPhotos, showNotice]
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
      if (activePhoto?.meta.isBlankCard) {
        setPhotos((prev) =>
          prev.map((p) => {
            if (p.id !== activePhoto.id) return p;
            const ed = cloneEditorState(p.editorState);
            const rot = computeRotatedBoundingBox(
              item.meta.naturalWidth,
              item.meta.naturalHeight,
              ed.transform.rotate90
            );
            ed.crop = computeCenteredCrop(
              rot.width,
              rot.height,
              ed.outputWidth / Math.max(1, ed.outputHeight)
            );
            return {
              ...p,
              imageElement: item.imageElement,
              thumbUrl: item.thumbUrl,
              meta: { ...item.meta, isBlankCard: false },
              editorState: ed,
            };
          })
        );
        showNotice(`Placed ${item.meta.name} inside your Photocard`);
        return;
      }
      appendLoadedPhotos([item]);
    },
    [activePhoto, loadSampleItem, appendLoadedPhotos, showNotice]
  );

  const handleLoadSampleBatch = useCallback(async () => {
    const items = await Promise.all(
      SAMPLE_IMAGES.map((_, idx) => loadSampleItem(idx))
    );
    appendLoadedPhotos(items);
    showNotice(`Loaded ${items.length} sample photos`);
  }, [loadSampleItem, appendLoadedPhotos, showNotice]);

  const handleCreateBlankPhotocard = useCallback(
    async (
      width = 1080,
      height = 1080,
      colorA = '#1E1B4B',
      colorB = '#0F172A',
      template?: PhotocardTemplate
    ) => {
      const dataUrl = generateGradientBackdropDataUrl(width, height, colorA, colorB);
      const item = await loadImageElement(
        dataUrl,
        template ? `${template.name}.png` : 'blank-photocard.png',
        48 * 1024,
        'image/png',
        false,
        true
      );
      if (template) {
        const preset = PRESETS.find((pr) => pr.id === template.presetId);
        const { layers, scrimOverlay } = materializeTemplate(template);
        item.editorState = {
          ...item.editorState,
          activePresetId: preset?.id ?? null,
          activeTemplateId: template.id,
          outputWidth: template.width,
          outputHeight: template.height,
          cropAspectLocked: true,
          crop: { ...FULL_CROP },
          layers,
          scrimOverlay,
        };
        if (preset) {
          item.exportSettings = {
            ...item.exportSettings,
            format: preset.recommendedFormat,
            targetSizeEnabled: true,
            targetSizeValue: preset.maxSizeValue,
            targetSizeUnit: preset.maxSizeUnit,
          };
        }
        setSelectedLayerId(layers[0]?.id ?? null);
        setToolMode('layers');
        setDesktopTab('card');
      } else {
        setToolMode('layers');
        setDesktopTab('card');
      }
      setPhotos((prev) => [...prev, item]);
      setActivePhotoId(item.id);
      showNotice(
        template
          ? `Started "${template.name}" (${template.width}×${template.height})`
          : 'Blank photocard ready — drag text & badges onto canvas'
      );
    },
    [showNotice]
  );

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
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        toolMode === 'layers' &&
        selectedLayerId
      ) {
        e.preventDefault();
        commitPhotoUpdate((photo) => ({
          editorState: {
            ...photo.editorState,
            layers: photo.editorState.layers.filter((l) => l.id !== selectedLayerId),
          },
        }));
        setSelectedLayerId(null);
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
  }, [handleUndo, handleRedo, imageElement, toolMode, selectedLayerId, commitPhotoUpdate]);

  const handleSelectPhoto = useCallback(
    (id: string) => {
      setActivePhotoId(id);
      const target = photos.find((p) => p.id === id);
      setToolMode((target?.editorState.layers.length ?? 0) > 0 ? 'layers' : 'crop');
      setSelectedLayerId(null);
    },
    [photos]
  );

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

  const handleSelectTemplate = useCallback(
    async (template: PhotocardTemplate) => {
      if (!activePhoto) {
        await handleCreateBlankPhotocard(
          template.width,
          template.height,
          template.palette.primary,
          template.palette.secondary,
          template
        );
        return;
      }

      const preset = PRESETS.find((pr) => pr.id === template.presetId);
      const { layers, scrimOverlay } = materializeTemplate(template);

      let nextBlankImage: PhotoQueueItem | null = null;
      if (activePhoto.meta.isBlankCard) {
        const dataUrl = generateGradientBackdropDataUrl(
          template.width,
          template.height,
          template.palette.primary,
          template.palette.secondary
        );
        nextBlankImage = await loadImageElement(
          dataUrl,
          `${template.name}.png`,
          48 * 1024,
          'image/png',
          false,
          true
        );
      }

      commitPhotoUpdate((photo) => {
        const natW = nextBlankImage?.meta.naturalWidth ?? photo.meta.naturalWidth;
        const natH = nextBlankImage?.meta.naturalHeight ?? photo.meta.naturalHeight;
        const rot = computeRotatedBoundingBox(
          natW,
          natH,
          photo.editorState.transform.rotate90
        );
        const nextCrop = computeCenteredCrop(
          rot.width,
          rot.height,
          template.width / Math.max(1, template.height)
        );
        const nextEd: EditorState = {
          ...photo.editorState,
          activePresetId: preset?.id ?? null,
          activeTemplateId: template.id,
          outputWidth: template.width,
          outputHeight: template.height,
          crop: nextCrop,
          cropAspectLocked: true,
          layers,
          scrimOverlay,
        };
        const nextExp: ExportSettings = preset
          ? {
              ...photo.exportSettings,
              format: preset.recommendedFormat,
              targetSizeEnabled: true,
              targetSizeValue: preset.maxSizeValue,
              targetSizeUnit: preset.maxSizeUnit,
            }
          : photo.exportSettings;
        return {
          ...(nextBlankImage
            ? {
                imageElement: nextBlankImage.imageElement,
                thumbUrl: nextBlankImage.thumbUrl,
                meta: nextBlankImage.meta,
              }
            : {}),
          editorState: nextEd,
          exportSettings: nextExp,
        };
      });
      setSelectedLayerId(layers[0]?.id ?? null);
      setToolMode('layers');
      setDesktopTab('card');
      showNotice(`Applied "${template.name}" template`);
    },
    [activePhoto, commitPhotoUpdate, handleCreateBlankPhotocard, showNotice]
  );

  const handleAddQuickElement = useCallback(
    (
      payload: Exclude<CardElementDropPayload, { kind: 'template' }>,
      dropX = 0.5,
      dropY = 0.5
    ) => {
      if (!activePhoto) return;
      const newLayer = createQuickElementLayer(payload, dropX, dropY);
      commitPhotoUpdate((photo) => ({
        editorState: {
          ...photo.editorState,
          layers: [...photo.editorState.layers, newLayer],
        },
      }));
      setSelectedLayerId(newLayer.id);
      setToolMode('layers');
    },
    [activePhoto, commitPhotoUpdate]
  );

  const handleAddOverlayImageFile = useCallback(
    (file: File, dropX = 0.5, dropY = 0.5) => {
      if (!activePhoto || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          const aspect = (img.naturalWidth || 1) / (img.naturalHeight || 1);
          const layer = createOverlayImageLayer(
            file.name,
            dataUrl,
            aspect,
            dropX,
            dropY
          );
          overlayImageCacheRef.current.set(dataUrl, img);
          setOverlayCacheVersion((v) => v + 1);
          commitPhotoUpdate((photo) => ({
            editorState: {
              ...photo.editorState,
              layers: [...photo.editorState.layers, layer],
            },
          }));
          setSelectedLayerId(layer.id);
          setToolMode('layers');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [activePhoto, commitPhotoUpdate]
  );

  const handleDropCardElement = useCallback(
    (payload: CardElementDropPayload, normX: number, normY: number) => {
      if (payload.kind === 'template') {
        const tpl = TEMPLATES.find((t) => t.id === payload.templateId);
        if (tpl) handleSelectTemplate(tpl);
        return;
      }
      handleAddQuickElement(payload, normX, normY);
    },
    [handleSelectTemplate, handleAddQuickElement]
  );

  const handleUpdateLayer = useCallback(
    (id: string, patch: Partial<PhotocardLayer>) => {
      commitPhotoUpdate((photo) => ({
        editorState: {
          ...photo.editorState,
          layers: photo.editorState.layers.map((l) =>
            l.id === id ? ({ ...l, ...patch } as PhotocardLayer) : l
          ),
        },
      }));
    },
    [commitPhotoUpdate]
  );

  const handleLiveUpdateLayer = useCallback(
    (id: string, patch: Partial<PhotocardLayer>) => {
      livePhotoUpdate((photo) => ({
        ...photo.editorState,
        layers: photo.editorState.layers.map((l) =>
          l.id === id ? ({ ...l, ...patch } as PhotocardLayer) : l
        ),
      }));
    },
    [livePhotoUpdate]
  );

  const handleDeleteLayer = useCallback(
    (id: string) => {
      commitPhotoUpdate((photo) => ({
        editorState: {
          ...photo.editorState,
          layers: photo.editorState.layers.filter((l) => l.id !== id),
        },
      }));
      setSelectedLayerId((curr) => (curr === id ? null : curr));
    },
    [commitPhotoUpdate]
  );

  const handleDuplicateLayer = useCallback(
    (id: string) => {
      const target = editorState.layers.find((l) => l.id === id);
      if (!target) return;
      const copy: PhotocardLayer = {
        ...target,
        id: `${target.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: `${target.name} Copy`,
        x: Math.min(0.85, target.x + 0.03),
        y: Math.min(0.85, target.y + 0.03),
      };
      commitPhotoUpdate((photo) => ({
        editorState: {
          ...photo.editorState,
          layers: [...photo.editorState.layers, copy],
        },
      }));
      setSelectedLayerId(copy.id);
    },
    [editorState.layers, commitPhotoUpdate]
  );

  const handleMoveLayerOrder = useCallback(
    (id: string, direction: 'up' | 'down') => {
      commitPhotoUpdate((photo) => {
        const list = [...photo.editorState.layers];
        const idx = list.findIndex((l) => l.id === id);
        if (idx === -1) return {};
        const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (swapIdx < 0 || swapIdx >= list.length) return {};
        const [item] = list.splice(idx, 1);
        list.splice(swapIdx, 0, item);
        return { editorState: { ...photo.editorState, layers: list } };
      });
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

  const handleAutoEnhance = useCallback(() => {
    if (!activePhoto) return;
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = 128;
    sampleCanvas.height = 128;
    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(activePhoto.imageElement, 0, 0, 128, 128);
    const data = ctx.getImageData(0, 0, 128, 128).data;
    commitPhotoUpdate((photo) => ({
      editorState: {
        ...photo.editorState,
        adjustments: computeAutoEnhanceAdjustments(data, photo.editorState.adjustments),
      },
    }));
    showNotice('Applied smart Auto Enhance');
  }, [activePhoto, commitPhotoUpdate, showNotice]);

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
          ed.bgRemoval,
          ed.layers,
          ed.scrimOverlay,
          overlayImageCacheRef.current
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
    const timer = window.setTimeout(
      () => {
        void runCompressionPass(activePhoto.exportSettings.targetSizeEnabled);
      },
      lowPcMode ? 480 : 280
    );
    return () => window.clearTimeout(timer);
  }, [
    activePhoto?.id,
    activePhoto?.editorState,
    activePhoto?.exportSettings.format,
    activePhoto?.exportSettings.quality,
    activePhoto?.exportSettings.targetSizeEnabled,
    activePhoto?.exportSettings.targetSizeValue,
    activePhoto?.exportSettings.targetSizeUnit,
    lowPcMode,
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
        ed.bgRemoval,
        ed.layers,
        ed.scrimOverlay,
        overlayImageCacheRef.current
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
          ed.bgRemoval,
          ed.layers,
          ed.scrimOverlay,
          overlayImageCacheRef.current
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
      ? 'Templates & Sizes'
      : mobileTab === 'card'
        ? 'Photocard Designer'
        : mobileTab === 'removebg'
          ? 'Remove Background'
          : mobileTab === 'adjust'
            ? 'Pro Photo Edit'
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
        onOpenSeoTools={() => setSeoModalOpen(true)}
      />

      <main className="flex flex-1 min-h-0 overflow-hidden pb-[60px] lg:pb-0">
        {/* Desktop Left Sidebar (>= 1024px) */}
        <aside
          aria-label="Preset Selector and Templates"
          className="hidden lg:flex w-[312px] shrink-0 flex-col border-r border-slate-800/80 bg-slate-900 overflow-hidden"
        >
          <PresetSidebar
            activePresetId={editorState.activePresetId}
            activeTemplateId={editorState.activeTemplateId}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            initialTab="templates"
            onSelectPreset={handleSelectPreset}
            onApplyCustomSize={handleApplyCustomSize}
            onSelectTemplate={handleSelectTemplate}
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
            layers={editorState.layers}
            selectedLayerId={selectedLayerId}
            scrimOverlay={editorState.scrimOverlay}
            overlayImageCache={overlayImageCacheRef.current}
            overlayCacheVersion={overlayCacheVersion}
            lowPcMode={lowPcMode}
            toolMode={toolMode}
            isComparing={isComparing}
            onChangeToolMode={setToolMode}
            onSelectLayer={setSelectedLayerId}
            onBeginLayerDrag={() => beginContinuousEdit(false)}
            onLayerLiveUpdate={handleLiveUpdateLayer}
            onLayerCommit={endContinuousEdit}
            onDropCardElement={handleDropCardElement}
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
            onStartBlankPhotocard={() => void handleCreateBlankPhotocard()}
          />
        </div>

        {/* Desktop Right Sidebar (>= 1024px) */}
        <aside
          aria-label="Editor Tools and Export"
          className="hidden lg:flex w-[332px] shrink-0 flex-col border-l border-slate-800/80 bg-slate-900 overflow-hidden"
        >
          {/* 4 Concise Single-Line Tabs */}
          <div
            role="tablist"
            aria-label="Editing panels"
            className="shrink-0 grid grid-cols-4 gap-1 border-b border-slate-800/80 bg-slate-950/60 p-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'card'}
              onClick={() => setDesktopTab('card')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'card'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Card</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'removebg'}
              onClick={() => setDesktopTab('removebg')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'removebg'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              <span>BG</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'adjust'}
              onClick={() => setDesktopTab('adjust')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'adjust'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pro Edit</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={desktopTab === 'save'}
              onClick={() => setDesktopTab('save')}
              className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                desktopTab === 'save'
                  ? 'bg-indigo-500 text-white'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>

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
            {desktopTab === 'card' && (
              <CardStudioPanel
                hasImage={Boolean(imageElement)}
                photoCount={photos.length}
                layers={editorState.layers}
                selectedLayerId={selectedLayerId}
                scrimOverlay={editorState.scrimOverlay}
                onSelectLayer={(id) => {
                  setSelectedLayerId(id);
                  if (id) setToolMode('layers');
                }}
                onAddQuickElement={(payload) => handleAddQuickElement(payload)}
                onAddOverlayImageFile={(f) => handleAddOverlayImageFile(f)}
                onUpdateLayer={handleUpdateLayer}
                onDeleteLayer={handleDeleteLayer}
                onDuplicateLayer={handleDuplicateLayer}
                onMoveLayerOrder={handleMoveLayerOrder}
                onClearAllLayers={() => {
                  commitPhotoUpdate((photo) => ({
                    editorState: {
                      ...photo.editorState,
                      activeTemplateId: null,
                      layers: [],
                      scrimOverlay: { ...photo.editorState.scrimOverlay, type: 'none' },
                    },
                  }));
                  setSelectedLayerId(null);
                }}
                onChangeScrim={(next: ScrimOverlay) => {
                  commitPhotoUpdate((photo) => ({
                    editorState: { ...photo.editorState, scrimOverlay: next },
                  }));
                  setToolMode('layers');
                }}
                onApplyCardToAll={() => handleApplyScopeToAll('card')}
              />
            )}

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
                lowPcMode={lowPcMode}
                onToggleLowPcMode={() => setLowPcMode((v) => !v)}
                onAutoEnhance={handleAutoEnhance}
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
            activeTemplateId={editorState.activeTemplateId}
            outputWidth={editorState.outputWidth}
            outputHeight={editorState.outputHeight}
            initialTab="templates"
            onSelectPreset={(p) => {
              handleSelectPreset(p);
              setMobileTab(null);
            }}
            onApplyCustomSize={(w, h) => {
              handleApplyCustomSize(w, h);
              setMobileTab(null);
            }}
            onSelectTemplate={(tpl) => {
              handleSelectTemplate(tpl);
              setMobileTab(null);
            }}
            onMakeWhiteBackground={() => {
              handleMakeWhiteBackground();
              setMobileTab(null);
            }}
          />
        )}

        {mobileTab === 'card' && (
          <CardStudioPanel
            hasImage={Boolean(imageElement)}
            photoCount={photos.length}
            layers={editorState.layers}
            selectedLayerId={selectedLayerId}
            scrimOverlay={editorState.scrimOverlay}
            onSelectLayer={(id) => {
              setSelectedLayerId(id);
              if (id) setToolMode('layers');
            }}
            onAddQuickElement={(payload) => {
              handleAddQuickElement(payload);
              setMobileTab(null);
            }}
            onAddOverlayImageFile={(f) => {
              handleAddOverlayImageFile(f);
              setMobileTab(null);
            }}
            onUpdateLayer={handleUpdateLayer}
            onDeleteLayer={handleDeleteLayer}
            onDuplicateLayer={handleDuplicateLayer}
            onMoveLayerOrder={handleMoveLayerOrder}
            onClearAllLayers={() => {
              commitPhotoUpdate((photo) => ({
                editorState: {
                  ...photo.editorState,
                  activeTemplateId: null,
                  layers: [],
                  scrimOverlay: { ...photo.editorState.scrimOverlay, type: 'none' },
                },
              }));
              setSelectedLayerId(null);
            }}
            onChangeScrim={(next: ScrimOverlay) => {
              commitPhotoUpdate((photo) => ({
                editorState: { ...photo.editorState, scrimOverlay: next },
              }));
              setToolMode('layers');
            }}
            onApplyCardToAll={() => {
              handleApplyScopeToAll('card');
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

        {(mobileTab === 'adjust' || mobileTab === 'save') && (
          <AdjustmentsPanel
            section={mobileTab === 'adjust' ? 'edit' : 'save'}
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
            lowPcMode={lowPcMode}
            onToggleLowPcMode={() => setLowPcMode((v) => !v)}
            onAutoEnhance={handleAutoEnhance}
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

      <SeoToolsModal
        isOpen={seoModalOpen}
        onClose={() => setSeoModalOpen(false)}
      />
    </div>
  );
}
