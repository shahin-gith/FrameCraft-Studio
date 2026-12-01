import {
  BatchApplyScope,
  BatchPhotoItemState,
  EditorState,
  ExportSettings,
  PhotocardLayer,
  Preset,
} from '../types/editor';
import { DEFAULT_BG_REMOVAL } from './backgroundRemoval';
import {
  computeCenteredCrop,
  computeRotatedBoundingBox,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_SCRIM_OVERLAY,
  DEFAULT_TRANSFORM,
  FULL_CROP,
} from './editorMath';

export const DEFAULT_EXPORT_SETTINGS: ExportSettings = {
  format: 'jpg',
  quality: 92,
  targetSizeEnabled: false,
  targetSizeValue: 2,
  targetSizeUnit: 'MB',
};

export function cloneLayers(layers: PhotocardLayer[]): PhotocardLayer[] {
  return layers.map((layer) => ({ ...layer }));
}

export function createInitialEditorState(
  naturalWidth = 1280,
  naturalHeight = 720
): EditorState {
  return {
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    transform: { ...DEFAULT_TRANSFORM },
    filter: 'none',
    crop: { ...FULL_CROP },
    cropAspectLocked: false,
    activePresetId: null,
    activeTemplateId: null,
    outputWidth: naturalWidth,
    outputHeight: naturalHeight,
    bgRemoval: {
      ...DEFAULT_BG_REMOVAL,
      extraSeeds: [],
      strokes: [],
    },
    layers: [],
    scrimOverlay: { ...DEFAULT_SCRIM_OVERLAY },
  };
}

export function cloneEditorState(state: EditorState): EditorState {
  return {
    adjustments: { ...state.adjustments },
    transform: { ...state.transform },
    filter: state.filter,
    crop: { ...state.crop },
    cropAspectLocked: state.cropAspectLocked,
    activePresetId: state.activePresetId,
    activeTemplateId: state.activeTemplateId,
    outputWidth: state.outputWidth,
    outputHeight: state.outputHeight,
    bgRemoval: {
      ...state.bgRemoval,
      extraSeeds: state.bgRemoval.extraSeeds.map((s) => ({ ...s })),
      strokes: state.bgRemoval.strokes.map((st) => ({
        ...st,
        points: st.points.map((p) => ({ ...p })),
      })),
    },
    layers: cloneLayers(state.layers),
    scrimOverlay: { ...state.scrimOverlay },
  };
}

/**
 * Applies a Preset onto an EditorState while computing an aspect-matched centered
 * crop specifically fitted to the target photo's rotated dimensions.
 */
export function applyPresetToEditorState(
  prev: EditorState,
  preset: Preset,
  naturalWidth: number,
  naturalHeight: number
): EditorState {
  const rot = computeRotatedBoundingBox(
    naturalWidth > 0 ? naturalWidth : preset.width,
    naturalHeight > 0 ? naturalHeight : preset.height,
    prev.transform.rotate90
  );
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
}

export function applyCustomSizeToEditorState(
  prev: EditorState,
  width: number,
  height: number,
  naturalWidth: number,
  naturalHeight: number
): EditorState {
  const rot = computeRotatedBoundingBox(
    naturalWidth > 0 ? naturalWidth : width,
    naturalHeight > 0 ? naturalHeight : height,
    prev.transform.rotate90
  );
  const nextCrop = computeCenteredCrop(rot.width, rot.height, width / height);
  return {
    ...prev,
    activePresetId: null,
    outputWidth: width,
    outputHeight: height,
    crop: nextCrop,
    cropAspectLocked: true,
  };
}

/**
 * Updates either only the active photo or every photo in the batch queue.
 */
export function mapBatchPhotos<T extends BatchPhotoItemState>(
  photos: T[],
  activePhotoId: string | null,
  applyToAll: boolean,
  updater: (photo: T) => T
): T[] {
  return photos.map((photo) => {
    if (!applyToAll && photo.id !== activePhotoId) return photo;
    return updater(photo);
  });
}

/**
 * Copies a chosen subset of edits (`preset`, `bg`, `adjustments`, `transform`, `card`, `export`, or `all`)
 * from `sourcePhotoId` to all other photos in the queue.
 */
export function applyBatchScopeToPhotos<T extends BatchPhotoItemState>(
  photos: T[],
  sourcePhotoId: string,
  scope: BatchApplyScope
): T[] {
  const source = photos.find((p) => p.id === sourcePhotoId);
  if (!source || photos.length <= 1) return photos;

  const srcEd = source.editorState;
  const srcExp = source.exportSettings;

  return photos.map((photo) => {
    if (photo.id === sourcePhotoId) return photo;

    let nextEd = cloneEditorState(photo.editorState);
    let nextExp = { ...photo.exportSettings };

    if (scope === 'transform' || scope === 'all') {
      nextEd.transform = { ...srcEd.transform };
    }

    if (scope === 'preset' || scope === 'all') {
      const rot = computeRotatedBoundingBox(
        photo.meta.naturalWidth,
        photo.meta.naturalHeight,
        nextEd.transform.rotate90
      );
      nextEd.activePresetId = srcEd.activePresetId;
      nextEd.outputWidth = srcEd.outputWidth;
      nextEd.outputHeight = srcEd.outputHeight;
      nextEd.cropAspectLocked = srcEd.cropAspectLocked;
      nextEd.crop = srcEd.cropAspectLocked
        ? computeCenteredCrop(rot.width, rot.height, srcEd.outputWidth / srcEd.outputHeight)
        : { ...srcEd.crop };
    }

    if (scope === 'bg' || scope === 'all') {
      nextEd.bgRemoval = {
        ...nextEd.bgRemoval,
        enabled: srcEd.bgRemoval.enabled,
        tolerance: srcEd.bgRemoval.tolerance,
        feather: srcEd.bgRemoval.feather,
        bgColor: srcEd.bgRemoval.bgColor,
      };
    }

    if (scope === 'adjustments' || scope === 'all') {
      nextEd.adjustments = { ...srcEd.adjustments };
      nextEd.filter = srcEd.filter;
    }

    if (scope === 'card' || scope === 'all') {
      nextEd.activeTemplateId = srcEd.activeTemplateId;
      nextEd.layers = cloneLayers(srcEd.layers);
      nextEd.scrimOverlay = { ...srcEd.scrimOverlay };
    }

    if (scope === 'export' || scope === 'all' || scope === 'preset') {
      nextExp = { ...srcExp };
    }

    return {
      ...photo,
      editorState: nextEd,
      exportSettings: nextExp,
    };
  });
}

/**
 * Removes a photo from the batch queue and selects a clean fallback active ID.
 */
export function removePhotoFromBatch<T extends { id: string }>(
  photos: T[],
  activePhotoId: string | null,
  removeId: string
): { nextPhotos: T[]; nextActiveId: string | null } {
  const idx = photos.findIndex((p) => p.id === removeId);
  if (idx === -1) {
    return { nextPhotos: photos, nextActiveId: activePhotoId };
  }
  const nextPhotos = photos.filter((p) => p.id !== removeId);
  if (nextPhotos.length === 0) {
    return { nextPhotos, nextActiveId: null };
  }
  if (activePhotoId !== removeId) {
    return { nextPhotos, nextActiveId: activePhotoId };
  }
  const fallbackIndex = Math.min(idx, nextPhotos.length - 1);
  return {
    nextPhotos,
    nextActiveId: nextPhotos[fallbackIndex].id,
  };
}
