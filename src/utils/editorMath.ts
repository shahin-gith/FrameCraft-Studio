import {
  Adjustments,
  CropRect,
  ExportFormat,
  FilterCategory,
  FilterId,
  Preset,
  ScrimOverlay,
  SizeUnit,
  TransformState,
} from '../types/editor';

export const DEFAULT_ADJUSTMENTS: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  exposure: 0,
  sharpness: 0,
  blur: 0,
  highlights: 0,
  shadows: 0,
  vibrance: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  fade: 0,
  grain: 0,
};

export const DEFAULT_TRANSFORM: TransformState = {
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
};

export const FULL_CROP: CropRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

export const DEFAULT_SCRIM_OVERLAY: ScrimOverlay = {
  type: 'none',
  color: '#020617',
  opacity: 0.72,
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) {
    return kb >= 100 ? `${Math.round(kb)} KB` : `${kb.toFixed(1)} KB`;
  }
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function parseMaxSizeToBytes(value: number, unit: SizeUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unit === 'MB' ? Math.round(value * 1024 * 1024) : Math.round(value * 1024);
}

export function computeRotatedBoundingBox(
  width: number,
  height: number,
  rotate90: 0 | 90 | 180 | 270
): { width: number; height: number } {
  if (rotate90 === 90 || rotate90 === 270) {
    return { width: height, height: width };
  }
  return { width, height };
}

/**
 * Computes the largest centered normalized crop rect [0..1] inside an image
 * of (imageWidth x imageHeight) that matches targetAspectRatio (w / h).
 */
export function computeCenteredCrop(
  imageWidth: number,
  imageHeight: number,
  targetAspectRatio: number
): CropRect {
  if (imageWidth <= 0 || imageHeight <= 0 || targetAspectRatio <= 0) {
    return { ...FULL_CROP };
  }
  const imageAspect = imageWidth / imageHeight;

  if (Math.abs(imageAspect - targetAspectRatio) < 0.001) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }

  if (imageAspect > targetAspectRatio) {
    const normWidth = Math.min(1, Math.max(0.05, targetAspectRatio / imageAspect));
    return {
      x: (1 - normWidth) / 2,
      y: 0,
      width: normWidth,
      height: 1,
    };
  } else {
    const normHeight = Math.min(1, Math.max(0.05, imageAspect / targetAspectRatio));
    return {
      x: 0,
      y: (1 - normHeight) / 2,
      width: 1,
      height: normHeight,
    };
  }
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export type CropHandle =
  | 'move'
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w';

/**
 * Updates a normalized crop rectangle when dragging either the box or one of its 8 handles.
 * When lockedTargetAspect (outputW / outputH) is provided, maintains exact visual aspect ratio
 * relative to imageAspect (displayedImageW / displayedImageH).
 */
export function updateCropByHandle(
  startRect: CropRect,
  handle: CropHandle,
  dxNorm: number,
  dyNorm: number,
  imageAspect: number,
  lockedTargetAspect: number | null,
  minNormSize = 0.06
): CropRect {
  if (handle === 'move') {
    const x = clamp(startRect.x + dxNorm, 0, 1 - startRect.width);
    const y = clamp(startRect.y + dyNorm, 0, 1 - startRect.height);
    return { ...startRect, x, y };
  }

  let left = startRect.x;
  let top = startRect.y;
  let right = startRect.x + startRect.width;
  let bottom = startRect.y + startRect.height;

  if (handle.includes('w')) left = clamp(left + dxNorm, 0, right - minNormSize);
  if (handle.includes('e')) right = clamp(right + dxNorm, left + minNormSize, 1);
  if (handle.includes('n')) top = clamp(top + dyNorm, 0, bottom - minNormSize);
  if (handle.includes('s')) bottom = clamp(bottom + dyNorm, top + minNormSize, 1);

  let w = right - left;
  let h = bottom - top;

  if (lockedTargetAspect && lockedTargetAspect > 0 && imageAspect > 0) {
    const normRatio = lockedTargetAspect / imageAspect;

    if (handle === 'n' || handle === 's') {
      w = h * normRatio;
      const centerX = (left + right) / 2;
      left = centerX - w / 2;
      right = centerX + w / 2;
      if (left < 0) {
        left = 0;
        right = w;
      }
      if (right > 1) {
        right = 1;
        left = 1 - w;
      }
      if (left < 0) {
        left = 0;
        right = 1;
        w = 1;
        h = w / normRatio;
        if (handle === 'n') top = bottom - h;
        else bottom = top + h;
      }
    } else if (handle === 'e' || handle === 'w') {
      h = w / normRatio;
      const centerY = (top + bottom) / 2;
      top = centerY - h / 2;
      bottom = centerY + h / 2;
      if (top < 0) {
        top = 0;
        bottom = h;
      }
      if (bottom > 1) {
        bottom = 1;
        top = 1 - h;
      }
      if (top < 0) {
        top = 0;
        bottom = 1;
        h = 1;
        w = h * normRatio;
        if (handle === 'w') left = right - w;
        else right = left + w;
      }
    } else {
      const currentRatio = w / h;
      if (currentRatio > normRatio) {
        h = w / normRatio;
      } else {
        w = h * normRatio;
      }

      if (handle.includes('w')) left = right - w;
      else right = left + w;

      if (handle.includes('n')) top = bottom - h;
      else bottom = top + h;

      if (left < 0) {
        left = 0;
        w = right - left;
        h = w / normRatio;
        if (handle.includes('n')) top = bottom - h;
        else bottom = top + h;
      }
      if (right > 1) {
        right = 1;
        w = right - left;
        h = w / normRatio;
        if (handle.includes('n')) top = bottom - h;
        else bottom = top + h;
      }
      if (top < 0) {
        top = 0;
        h = bottom - top;
        w = h * normRatio;
        if (handle.includes('w')) left = right - w;
        else right = left + w;
      }
      if (bottom > 1) {
        bottom = 1;
        h = bottom - top;
        w = h * normRatio;
        if (handle.includes('w')) left = right - w;
        else right = left + w;
      }
    }
  }

  return {
    x: clamp(left, 0, 1 - minNormSize),
    y: clamp(top, 0, 1 - minNormSize),
    width: clamp(right - left, minNormSize, 1),
    height: clamp(bottom - top, minNormSize, 1),
  };
}

export function computeSafeZoneBox(
  outputWidth: number,
  outputHeight: number,
  safeWidth: number,
  safeHeight: number
): { x: number; y: number; width: number; height: number } {
  if (outputWidth <= 0 || outputHeight <= 0) {
    return { x: 0, y: 0, width: 1, height: 1 };
  }
  const w = clamp(safeWidth / outputWidth, 0, 1);
  const h = clamp(safeHeight / outputHeight, 0, 1);
  return {
    x: (1 - w) / 2,
    y: (1 - h) / 2,
    width: w,
    height: h,
  };
}

export function buildExportFilename(
  presetSlugOrName: string | null,
  width: number,
  height: number,
  format: ExportFormat
): string {
  const baseSlug = (presetSlugOrName || 'custom-image')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const cleanSlug = baseSlug || 'custom-image';
  const ext = format === 'jpg' ? 'jpg' : format;
  return `edited-${cleanSlug}-${Math.round(width)}x${Math.round(height)}.${ext}`;
}

export function filterPresets(
  presets: Preset[],
  query: string,
  category: FilterCategory
): Preset[] {
  const q = query.trim().toLowerCase();
  return presets.filter((p) => {
    if (category !== 'All' && category !== 'Custom' && p.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = `${p.name} ${p.category} ${p.width}x${p.height} ${p.aspectLabel} ${p.maxSizeValue}${p.maxSizeUnit}`.toLowerCase();
    return haystack.includes(q);
  });
}

export function hasAdvancedPixelAdjustments(adj: Adjustments): boolean {
  return (
    Math.abs(adj.highlights) > 0.5 ||
    Math.abs(adj.shadows) > 0.5 ||
    Math.abs(adj.vibrance) > 0.5 ||
    Math.abs(adj.temperature) > 0.5 ||
    Math.abs(adj.tint) > 0.5 ||
    adj.fade > 0.5 ||
    adj.grain > 0.5 ||
    adj.vignette > 0.5
  );
}

/**
 * Fast 1-click Auto Enhance analyzer: inspects RGBA sample bytes (e.g. from a tiny
 * 128x128 preview canvas) and suggests balanced exposure, contrast, shadows,
 * highlights, vibrance, and crispness in <2ms on low-config PCs.
 */
export function computeAutoEnhanceAdjustments(
  rgba: Uint8ClampedArray,
  current: Adjustments
): Adjustments {
  if (rgba.length < 4) return { ...current };

  let sumLum = 0;
  let sumSat = 0;
  let darkCount = 0;
  let brightCount = 0;
  let minLum = 255;
  let maxLum = 0;
  const totalPixels = Math.floor(rgba.length / 4);

  for (let i = 0; i < rgba.length; i += 4) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    sumLum += lum;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
    if (lum < 55) darkCount++;
    if (lum > 215) brightCount++;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    sumSat += maxC > 0 ? (maxC - minC) / maxC : 0;
  }

  const avgLum = sumLum / Math.max(1, totalPixels);
  const avgSat = sumSat / Math.max(1, totalPixels);
  const spread = maxLum - minLum;

  // Lift exposure gently if dark, tame if over-bright
  const exposure = clamp(Math.round((132 - avgLum) * 0.28), -22, 26);
  // Boost contrast when dynamic range is flat
  const contrast = clamp(Math.round(spread < 170 ? 20 : 12), 4, 24);
  // Recover shadows if dark pixels dominate
  const darkRatio = darkCount / Math.max(1, totalPixels);
  const shadows = darkRatio > 0.22 ? clamp(Math.round(darkRatio * 48), 8, 28) : 6;
  // Pull highlights slightly if bright clipping exists
  const brightRatio = brightCount / Math.max(1, totalPixels);
  const highlights = brightRatio > 0.18 ? -16 : -6;
  // Boost vibrance slightly when muted
  const vibrance = avgSat < 0.35 ? 20 : 10;

  return {
    ...current,
    exposure,
    contrast,
    shadows,
    highlights,
    vibrance,
    sharpness: Math.max(current.sharpness, 16),
  };
}

export function buildCssFilterString(
  adjustments: Adjustments,
  filterId: FilterId
): string {
  const brightnessFactor = clamp(
    1 + adjustments.brightness / 100 + adjustments.exposure / 150,
    0.1,
    3
  );
  const contrastFactor = clamp(1 + adjustments.contrast / 100, 0.1, 3);
  const saturationFactor = clamp(1 + adjustments.saturation / 100, 0, 3);
  const blurPx = clamp(adjustments.blur, 0, 20);

  const parts: string[] = [];

  if (Math.abs(brightnessFactor - 1) > 0.005) {
    parts.push(`brightness(${brightnessFactor.toFixed(3)})`);
  }
  if (Math.abs(contrastFactor - 1) > 0.005) {
    parts.push(`contrast(${contrastFactor.toFixed(3)})`);
  }
  if (Math.abs(saturationFactor - 1) > 0.005) {
    parts.push(`saturate(${saturationFactor.toFixed(3)})`);
  }
  if (blurPx > 0.05) {
    parts.push(`blur(${blurPx.toFixed(1)}px)`);
  }

  switch (filterId) {
    case 'vivid':
      parts.push('saturate(1.38) contrast(1.12) brightness(1.04)');
      break;
    case 'warm':
      parts.push('sepia(0.28) saturate(1.2) brightness(1.03)');
      break;
    case 'cool':
      parts.push('sepia(0.1) hue-rotate(185deg) saturate(0.9) contrast(1.06)');
      break;
    case 'bw':
      parts.push('grayscale(1) contrast(1.12)');
      break;
    case 'high-contrast':
      parts.push('contrast(1.42) saturate(1.08)');
      break;
    case 'vintage':
      parts.push('sepia(0.45) contrast(0.92) brightness(1.04) saturate(0.84)');
      break;
    case 'cinematic':
      parts.push('contrast(1.24) saturate(0.92) sepia(0.14) brightness(0.96)');
      break;
    case 'golden-hour':
      parts.push('sepia(0.32) saturate(1.38) brightness(1.08) contrast(1.04)');
      break;
    case 'teal-orange':
      parts.push('contrast(1.22) saturate(1.28) hue-rotate(-8deg)');
      break;
    case 'crisp-studio':
      parts.push('contrast(1.18) brightness(1.05) saturate(1.08)');
      break;
    case 'matte-fade':
      parts.push('contrast(0.86) brightness(1.06) saturate(0.9)');
      break;
    case 'noir':
      parts.push('grayscale(1) contrast(1.48) brightness(0.92)');
      break;
    case 'none':
    default:
      break;
  }

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function computeAspectLockedHeight(
  newWidth: number,
  ratio: number
): number {
  if (!Number.isFinite(newWidth) || newWidth <= 0 || !Number.isFinite(ratio) || ratio <= 0) {
    return 1;
  }
  return Math.max(1, Math.round(newWidth / ratio));
}

export function computeAspectLockedWidth(
  newHeight: number,
  ratio: number
): number {
  if (!Number.isFinite(newHeight) || newHeight <= 0 || !Number.isFinite(ratio) || ratio <= 0) {
    return 1;
  }
  return Math.max(1, Math.round(newHeight * ratio));
}
