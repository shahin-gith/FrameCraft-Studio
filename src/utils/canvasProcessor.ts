import {
  Adjustments,
  BgRemovalState,
  CropRect,
  ExportFormat,
  FilterId,
  TransformState,
} from '../types/editor';
import { createMaskedSourceCanvas } from './backgroundRemoval';
import {
  buildCssFilterString,
  computeRotatedBoundingBox,
} from './editorMath';

export function getMimeType(format: ExportFormat): string {
  switch (format) {
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'jpg':
    default:
      return 'image/jpeg';
  }
}

/**
 * Applies a 3x3 unsharp-like sharpening convolution kernel to canvas ImageData.
 */
function applySharpen(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  amount0To100: number
): void {
  if (amount0To100 <= 0 || width < 3 || height < 3) return;
  const strength = (amount0To100 / 100) * 1.35;
  const imgData = ctx.getImageData(0, 0, width, height);
  const src = imgData.data;
  const out = new Uint8ClampedArray(src.length);
  out.set(src);

  const centerWeight = 1 + 4 * strength;
  const sideWeight = -strength;

  for (let y = 1; y < height - 1; y++) {
    const rowOffset = y * width;
    for (let x = 1; x < width - 1; x++) {
      const idx = (rowOffset + x) * 4;
      const up = (rowOffset - width + x) * 4;
      const down = (rowOffset + width + x) * 4;
      const left = (rowOffset + (x - 1)) * 4;
      const right = (rowOffset + (x + 1)) * 4;

      for (let c = 0; c < 3; c++) {
        const val =
          src[idx + c] * centerWeight +
          (src[up + c] + src[down + c] + src[left + c] + src[right + c]) *
            sideWeight;
        out[idx + c] = val < 0 ? 0 : val > 255 ? 255 : val;
      }
      out[idx + 3] = src[idx + 3];
    }
  }

  imgData.data.set(out);
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders a source image (or pre-masked canvas) with transform, color/filter
 * adjustments, and optional solid background fill into targetCanvas.
 */
export function renderTransformedCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  transform: TransformState,
  adjustments: Adjustments,
  filterId: FilterId,
  options?: {
    naturalWidth?: number;
    naturalHeight?: number;
    maxLongEdge?: number;
    bypassFilters?: boolean;
    bgColor?: string;
  }
): { width: number; height: number } {
  const naturalW =
    options?.naturalWidth ??
    (source instanceof HTMLImageElement
      ? source.naturalWidth || source.width
      : source.width);
  const naturalH =
    options?.naturalHeight ??
    (source instanceof HTMLImageElement
      ? source.naturalHeight || source.height
      : source.height);

  const rotBox = computeRotatedBoundingBox(naturalW, naturalH, transform.rotate90);

  let scale = 1;
  if (
    options?.maxLongEdge &&
    Math.max(rotBox.width, rotBox.height) > options.maxLongEdge
  ) {
    scale = options.maxLongEdge / Math.max(rotBox.width, rotBox.height);
  }

  const outW = Math.max(1, Math.round(rotBox.width * scale));
  const outH = Math.max(1, Math.round(rotBox.height * scale));

  if (targetCanvas.width !== outW) targetCanvas.width = outW;
  if (targetCanvas.height !== outH) targetCanvas.height = outH;

  const ctx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { width: outW, height: outH };

  ctx.save();
  ctx.clearRect(0, 0, outW, outH);

  // Fill solid replacement background if requested (and not comparing original)
  if (
    !options?.bypassFilters &&
    options?.bgColor &&
    options.bgColor !== 'transparent'
  ) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const cssFilter = options?.bypassFilters
    ? 'none'
    : buildCssFilterString(adjustments, filterId);
  ctx.filter = cssFilter;

  ctx.translate(outW / 2, outH / 2);
  ctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);

  const straightenRad = (transform.straighten * Math.PI) / 180;
  if (Math.abs(transform.straighten) > 0.01) {
    const aspect = outW / outH;
    const zoom =
      Math.abs(Math.cos(straightenRad)) +
      Math.abs(Math.sin(straightenRad)) * Math.max(aspect, 1 / aspect);
    ctx.scale(zoom, zoom);
    ctx.rotate(straightenRad);
  }

  ctx.rotate((transform.rotate90 * Math.PI) / 180);

  const drawW = naturalW * scale;
  const drawH = naturalH * scale;
  ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (!options?.bypassFilters && adjustments.sharpness > 0) {
    applySharpen(ctx, outW, outH, adjustments.sharpness);
  }

  return { width: outW, height: outH };
}

/**
 * Renders the final cropped and resized output canvas at exact (outputWidth x outputHeight) pixels.
 */
export function renderExportCanvas(
  img: HTMLImageElement,
  transform: TransformState,
  adjustments: Adjustments,
  filterId: FilterId,
  crop: CropRect,
  outputWidth: number,
  outputHeight: number,
  bgRemoval?: BgRemovalState
): HTMLCanvasElement {
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const rotBox = computeRotatedBoundingBox(naturalW, naturalH, transform.rotate90);
  const desiredMaxEdge = Math.max(
    rotBox.width,
    rotBox.height,
    Math.ceil(outputWidth / Math.max(0.05, crop.width)),
    Math.ceil(outputHeight / Math.max(0.05, crop.height))
  );

  const cappedEdge = Math.min(4600, desiredMaxEdge);
  const source: HTMLImageElement | HTMLCanvasElement = bgRemoval?.enabled
    ? createMaskedSourceCanvas(img, bgRemoval, Math.min(2200, cappedEdge))
    : img;

  const intermediateCanvas = document.createElement('canvas');
  const { width: srcW, height: srcH } = renderTransformedCanvas(
    source,
    intermediateCanvas,
    transform,
    adjustments,
    filterId,
    {
      naturalWidth: naturalW,
      naturalHeight: naturalH,
      maxLongEdge: cappedEdge,
      bgColor: bgRemoval?.enabled ? bgRemoval.bgColor : undefined,
    }
  );

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = Math.max(1, Math.round(outputWidth));
  exportCanvas.height = Math.max(1, Math.round(outputHeight));
  const ctx = exportCanvas.getContext('2d');
  if (!ctx) return exportCanvas;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const sx = Math.max(0, Math.min(srcW - 1, crop.x * srcW));
  const sy = Math.max(0, Math.min(srcH - 1, crop.y * srcH));
  const sw = Math.max(1, Math.min(srcW - sx, crop.width * srcW));
  const sh = Math.max(1, Math.min(srcH - sy, crop.height * srcH));

  ctx.drawImage(
    intermediateCanvas,
    sx,
    sy,
    sw,
    sh,
    0,
    0,
    exportCanvas.width,
    exportCanvas.height
  );

  return exportCanvas;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  qualityPercent: number
): Promise<Blob> {
  const mime = getMimeType(format);
  const q = Math.max(0.05, Math.min(1, qualityPercent / 100));
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas export failed'));
      },
      mime,
      format === 'png' ? undefined : q
    );
  });
}

function createQuantizedCanvas(
  source: HTMLCanvasElement,
  levelsPerChannel: number
): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = source.width;
  copy.height = source.height;
  const ctx = copy.getContext('2d');
  if (!ctx) return source;
  ctx.drawImage(source, 0, 0);
  const imgData = ctx.getImageData(0, 0, copy.width, copy.height);
  const data = imgData.data;
  const step = 255 / Math.max(1, levelsPerChannel - 1);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.round(Math.round(data[i] / step) * step);
    data[i + 1] = Math.round(Math.round(data[i + 1] / step) * step);
    data[i + 2] = Math.round(Math.round(data[i + 2] / step) * step);
  }
  ctx.putImageData(imgData, 0, 0);
  return copy;
}

export interface CompressionResult {
  blob: Blob;
  qualityUsed: number;
  wasAutoOptimized: boolean;
  underLimit: boolean;
}

export async function compressCanvasToTarget(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  preferredQuality: number,
  targetMaxBytes: number,
  autoOptimize: boolean
): Promise<CompressionResult> {
  const initialBlob = await canvasToBlob(canvas, format, preferredQuality);

  if (!autoOptimize || targetMaxBytes <= 0 || initialBlob.size <= targetMaxBytes) {
    return {
      blob: initialBlob,
      qualityUsed: preferredQuality,
      wasAutoOptimized: false,
      underLimit: targetMaxBytes <= 0 || initialBlob.size <= targetMaxBytes,
    };
  }

  if (format === 'png') {
    const levels = [64, 32, 16, 8, 4];
    for (const lvl of levels) {
      const qCanvas = createQuantizedCanvas(canvas, lvl);
      const qBlob = await canvasToBlob(qCanvas, 'png', 100);
      if (qBlob.size <= targetMaxBytes) {
        return {
          blob: qBlob,
          qualityUsed: 100,
          wasAutoOptimized: true,
          underLimit: true,
        };
      }
    }
    return {
      blob: initialBlob,
      qualityUsed: 100,
      wasAutoOptimized: true,
      underLimit: false,
    };
  }

  let low = 10;
  let high = 95;
  let bestBlob: Blob | null = null;
  let bestQuality = 10;

  for (let i = 0; i < 7; i++) {
    const mid = Math.round((low + high) / 2);
    const candidate = await canvasToBlob(canvas, format, mid);
    if (candidate.size <= targetMaxBytes) {
      bestBlob = candidate;
      bestQuality = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (bestBlob) {
    return {
      blob: bestBlob,
      qualityUsed: bestQuality,
      wasAutoOptimized: true,
      underLimit: true,
    };
  }

  const minBlob = await canvasToBlob(canvas, format, 10);
  return {
    blob: minBlob,
    qualityUsed: 10,
    wasAutoOptimized: true,
    underLimit: minBlob.size <= targetMaxBytes,
  };
}
