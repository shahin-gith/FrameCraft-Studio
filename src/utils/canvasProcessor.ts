import {
  Adjustments,
  BadgePhotocardLayer,
  BgRemovalState,
  CropRect,
  ExportFormat,
  FilterId,
  PhotocardLayer,
  ScrimOverlay,
  ShapePhotocardLayer,
  TextPhotocardLayer,
  TransformState,
} from '../types/editor';
import { createMaskedSourceCanvas } from './backgroundRemoval';
import {
  buildCssFilterString,
  clamp,
  computeRotatedBoundingBox,
  hasAdvancedPixelAdjustments,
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
 * Fast single-pass LUT pixel tone engine for Highlights, Shadows, Temperature,
 * Tint, Vibrance, Matte Fade, Film Grain, and Radial Vignette. Designed to stay
 * super fast on low-configuration PCs.
 */
function applyAdvancedPixelTone(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  adj: Adjustments
): void {
  if (!hasAdvancedPixelAdjustments(adj) || width < 2 || height < 2) return;

  const hasPerPixel =
    Math.abs(adj.highlights) > 0.5 ||
    Math.abs(adj.shadows) > 0.5 ||
    Math.abs(adj.vibrance) > 0.5 ||
    Math.abs(adj.temperature) > 0.5 ||
    Math.abs(adj.tint) > 0.5 ||
    adj.fade > 0.5 ||
    adj.grain > 0.5;

  if (hasPerPixel) {
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    // Precompute 256-entry tone curve LUT (shadows, highlights, fade)
    const toneLut = new Uint8ClampedArray(256);
    const shadowLift = adj.shadows * 0.55;
    const highlightPull = adj.highlights * 0.55;
    const fadeLift = adj.fade * 0.65;

    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      // Smooth bell curves focusing on darks vs lights
      const shadowWeight = (1 - t) * (1 - t);
      const highlightWeight = t * t;
      let v = i + shadowLift * shadowWeight + highlightPull * highlightWeight;
      if (fadeLift > 0) {
        v = fadeLift + v * (1 - fadeLift / 340);
      }
      toneLut[i] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
    }

    const tempShift = adj.temperature * 0.42;
    const tintShift = adj.tint * 0.35;
    const vibranceAmt = adj.vibrance / 100;
    const grainAmt = adj.grain * 1.1;

    // Deterministic fast LCG noise so grain stays consistent
    let seed = 1337;

    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;

      let r = toneLut[data[i]];
      let g = toneLut[data[i + 1]];
      let b = toneLut[data[i + 2]];

      // Temperature (warm = +R, -B) and Tint (magenta = +R/+B, green = +G)
      if (tempShift !== 0 || tintShift !== 0) {
        r = clamp(r + tempShift + tintShift * 0.45, 0, 255);
        g = clamp(g - tintShift * 0.55, 0, 255);
        b = clamp(b - tempShift + tintShift * 0.45, 0, 255);
      }

      // Smart Vibrance (boosts less-saturated pixels more, protects already saturated skin/colors)
      if (vibranceAmt !== 0) {
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC > 0 ? (maxC - minC) / 255 : 0;
        const avg = (r + g + b) / 3;
        const amt = vibranceAmt * (1 - sat * 0.65);
        r = clamp(r + (r - avg) * amt, 0, 255);
        g = clamp(g + (g - avg) * amt, 0, 255);
        b = clamp(b + (b - avg) * amt, 0, 255);
      }

      if (grainAmt > 0.5) {
        seed = (seed * 1664525 + 1013904223) | 0;
        const n = (((seed >>> 16) & 0xff) / 255 - 0.5) * grainAmt;
        r = clamp(r + n, 0, 255);
        g = clamp(g + n, 0, 255);
        b = clamp(b + n, 0, 255);
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }

    ctx.putImageData(imgData, 0, 0);
  }

  // Vignette via fast GPU-accelerated radial gradient
  if (adj.vignette > 0.5) {
    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.hypot(cx, cy);
    const innerR = outerR * (0.38 - (adj.vignette / 100) * 0.14);
    const strength = Math.min(0.88, (adj.vignette / 100) * 0.82);

    const grad = ctx.createRadialGradient(cx, cy, Math.max(1, innerR), cx, cy, outerR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.65, `rgba(0,0,0,${(strength * 0.35).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0,0,0,${strength.toFixed(3)})`);

    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex || !hex.startsWith('#')) {
    return `rgba(2, 6, 23, ${alpha})`;
  }
  let clean = hex.slice(1);
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  if (Number.isNaN(num)) return `rgba(2, 6, 23, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let currentLine = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${currentLine} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        currentLine = candidate;
      } else {
        lines.push(currentLine);
        currentLine = words[i];
      }
    }
    lines.push(currentLine);
  }

  return lines;
}

function drawShapeLayer(
  ctx: CanvasRenderingContext2D,
  layer: ShapePhotocardLayer,
  w: number,
  h: number
): void {
  const scaleFactor = Math.min(w, h) / 1000;
  const radius = Math.max(0, layer.borderRadius * scaleFactor);

  if (layer.shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
    if (layer.fillColor && layer.fillColor !== 'transparent') {
      ctx.fillStyle = layer.fillColor;
      ctx.fill();
    }
    if (layer.strokeColor && layer.strokeWidth > 0) {
      ctx.lineWidth = Math.max(1, layer.strokeWidth * scaleFactor);
      ctx.strokeStyle = layer.strokeColor;
      ctx.stroke();
    }
    return;
  }

  drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, layer.shape === 'rect' || layer.shape === 'divider' ? 0 : radius);
  if (layer.fillColor && layer.fillColor !== 'transparent') {
    ctx.fillStyle = layer.fillColor;
    ctx.fill();
  }
  if (layer.strokeColor && layer.strokeWidth > 0) {
    ctx.lineWidth = Math.max(1, layer.strokeWidth * scaleFactor);
    ctx.strokeStyle = layer.strokeColor;
    ctx.stroke();
  }
}

function drawBadgeLayer(
  ctx: CanvasRenderingContext2D,
  layer: BadgePhotocardLayer,
  w: number,
  h: number
): void {
  const r = Math.min(h * 0.25, 16 * (Math.min(w, h) / 100));
  drawRoundedRectPath(ctx, -w / 2, -h / 2, w, h, r);
  ctx.fillStyle = layer.bgColor;
  ctx.fill();

  // Subtle accent dot for live/breaking badges
  const showDot = layer.variant === 'live' || layer.variant === 'breaking';
  const fontSize = Math.max(10, Math.round(h * 0.46));
  ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let displayText = layer.label;
  if (layer.variant === 'quote-mark') {
    displayText = `❝ ${layer.label}`;
  } else if (layer.variant === 'verified') {
    displayText = `✓ ${layer.label}`;
  }

  if (showDot) {
    const dotR = Math.max(3, h * 0.12);
    const textW = ctx.measureText(displayText).width;
    const totalW = dotR * 2 + dotR * 1.4 + textW;
    const dotX = -totalW / 2 + dotR;
    ctx.beginPath();
    ctx.arc(dotX, 0, dotR, 0, Math.PI * 2);
    ctx.fillStyle = layer.accentColor || '#FDE047';
    ctx.fill();
    ctx.fillStyle = layer.textColor;
    ctx.fillText(displayText, dotX + dotR * 2.4 + textW / 2, 1, w - 16);
  } else {
    ctx.fillStyle = layer.textColor;
    ctx.fillText(displayText, 0, 1, w - 12);
  }
}

function drawTextLayer(
  ctx: CanvasRenderingContext2D,
  layer: TextPhotocardLayer,
  w: number,
  h: number,
  canvasShortEdge: number
): void {
  const fontSize = Math.max(11, Math.round(layer.fontSizeRatio * canvasShortEdge));
  const rawText = layer.uppercase ? layer.text.toUpperCase() : layer.text;
  ctx.font = `${layer.fontWeight} ${fontSize}px "${layer.fontFamily}", ui-sans-serif, system-ui, sans-serif`;

  const pad = layer.bgColor ? Math.max(6, layer.bgPadding * (canvasShortEdge / 1000)) : 0;
  const maxTextWidth = Math.max(24, w - pad * 2);
  const lines = wrapTextLines(ctx, rawText, maxTextWidth);
  const lineHeightPx = fontSize * layer.lineHeight;
  const totalTextHeight = lines.length * lineHeightPx;

  if (layer.bgColor) {
    const boxH = Math.max(h, totalTextHeight + pad * 1.4);
    const radius = Math.max(0, layer.bgRadius * (canvasShortEdge / 1000));
    drawRoundedRectPath(ctx, -w / 2, -h / 2, w, boxH, radius);
    ctx.fillStyle = layer.bgColor;
    ctx.fill();
  }

  if (layer.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = Math.max(4, fontSize * 0.24);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(2, fontSize * 0.08);
  }

  ctx.textBaseline = 'top';
  ctx.textAlign = layer.align;

  const textX =
    layer.align === 'left'
      ? -w / 2 + pad
      : layer.align === 'right'
        ? w / 2 - pad
        : 0;
  const startY = -h / 2 + pad * 0.7;

  lines.forEach((line, idx) => {
    const ly = startY + idx * lineHeightPx;
    if (layer.strokeColor && layer.strokeWidth > 0) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1, layer.strokeWidth * (canvasShortEdge / 1000));
      ctx.strokeStyle = layer.strokeColor;
      ctx.strokeText(line, textX, ly);
    }
    ctx.fillStyle = layer.color;
    ctx.fillText(line, textX, ly);
  });
}

/**
 * Renders the photocard scrim overlay and all ordered interactive layers onto
 * a destination canvas of exact size (width x height).
 */
export function renderPhotocardLayersToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layers: PhotocardLayer[],
  scrimOverlay?: ScrimOverlay,
  overlayImageCache?: Map<string, HTMLImageElement>
): void {
  // 1. Scrim gradient overlay
  if (scrimOverlay && scrimOverlay.type !== 'none' && scrimOverlay.opacity > 0.01) {
    ctx.save();
    const op = clamp(scrimOverlay.opacity, 0, 0.95);
    if (scrimOverlay.type === 'full') {
      ctx.fillStyle = hexToRgba(scrimOverlay.color, op * 0.78);
      ctx.fillRect(0, 0, width, height);
    } else if (scrimOverlay.type === 'bottom') {
      const grad = ctx.createLinearGradient(0, height * 0.25, 0, height);
      grad.addColorStop(0, hexToRgba(scrimOverlay.color, 0));
      grad.addColorStop(0.5, hexToRgba(scrimOverlay.color, op * 0.55));
      grad.addColorStop(1, hexToRgba(scrimOverlay.color, op));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (scrimOverlay.type === 'top') {
      const grad = ctx.createLinearGradient(0, 0, 0, height * 0.72);
      grad.addColorStop(0, hexToRgba(scrimOverlay.color, op));
      grad.addColorStop(0.55, hexToRgba(scrimOverlay.color, op * 0.5));
      grad.addColorStop(1, hexToRgba(scrimOverlay.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    } else if (scrimOverlay.type === 'left-split') {
      const grad = ctx.createLinearGradient(0, 0, width * 0.75, 0);
      grad.addColorStop(0, hexToRgba(scrimOverlay.color, op));
      grad.addColorStop(0.55, hexToRgba(scrimOverlay.color, op * 0.65));
      grad.addColorStop(1, hexToRgba(scrimOverlay.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.restore();
  }

  // 2. Layers
  const shortEdge = Math.min(width, height);
  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0.01) continue;
    const lw = Math.max(4, layer.width * width);
    const lh = Math.max(4, layer.height * height);
    const cx = layer.x * width + lw / 2;
    const cy = layer.y * height + lh / 2;

    ctx.save();
    ctx.globalAlpha = clamp(layer.opacity, 0, 1);
    ctx.translate(cx, cy);
    if (layer.rotation) {
      ctx.rotate((layer.rotation * Math.PI) / 180);
    }

    if (layer.type === 'shape') {
      drawShapeLayer(ctx, layer, lw, lh);
    } else if (layer.type === 'badge') {
      drawBadgeLayer(ctx, layer, lw, lh);
    } else if (layer.type === 'text') {
      drawTextLayer(ctx, layer, lw, lh, shortEdge);
    } else if (layer.type === 'image') {
      const imgEl = overlayImageCache?.get(layer.dataUrl);
      if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
        const radius = Math.max(0, layer.borderRadius * (shortEdge / 1000));
        if (radius > 0) {
          drawRoundedRectPath(ctx, -lw / 2, -lh / 2, lw, lh, radius);
          ctx.clip();
        }
        ctx.drawImage(imgEl, -lw / 2, -lh / 2, lw, lh);
      }
    }

    ctx.restore();
  }
}

/**
 * Renders a source image (or pre-masked canvas) with transform, color/filter
 * adjustments, advanced tone LUTs, and optional solid background fill into targetCanvas.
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
    skipHeavyPixelPass?: boolean;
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

  if (
    !options?.bypassFilters &&
    options?.bgColor &&
    options.bgColor !== 'transparent'
  ) {
    ctx.fillStyle = options.bgColor;
    ctx.fillRect(0, 0, outW, outH);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = options?.skipHeavyPixelPass ? 'medium' : 'high';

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

  if (!options?.bypassFilters) {
    applyAdvancedPixelTone(ctx, outW, outH, adjustments);
    if (!options?.skipHeavyPixelPass && adjustments.sharpness > 0) {
      applySharpen(ctx, outW, outH, adjustments.sharpness);
    }
  }

  return { width: outW, height: outH };
}

/**
 * Renders the final cropped, resized, and layered output canvas at exact (outputWidth x outputHeight) pixels.
 */
export function renderExportCanvas(
  img: HTMLImageElement,
  transform: TransformState,
  adjustments: Adjustments,
  filterId: FilterId,
  crop: CropRect,
  outputWidth: number,
  outputHeight: number,
  bgRemoval?: BgRemovalState,
  layers?: PhotocardLayer[],
  scrimOverlay?: ScrimOverlay,
  overlayImageCache?: Map<string, HTMLImageElement>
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
  const ctx = exportCanvas.getContext('2d', { willReadFrequently: true });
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

  if ((layers && layers.length > 0) || (scrimOverlay && scrimOverlay.type !== 'none')) {
    renderPhotocardLayersToCanvas(
      ctx,
      exportCanvas.width,
      exportCanvas.height,
      layers ?? [],
      scrimOverlay,
      overlayImageCache
    );
  }

  return exportCanvas;
}

/**
 * Generates an instant gradient backdrop data URL so users can build any Photocard
 * from 550+ templates even before uploading a photo.
 */
export function generateGradientBackdropDataUrl(
  width: number,
  height: number,
  colorA: string,
  colorB: string
): string {
  const scale = Math.min(1, 1080 / Math.max(width, height, 1));
  const w = Math.max(320, Math.round(width * scale));
  const h = Math.max(240, Math.round(height * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, colorA);
    grad.addColorStop(1, colorB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return c.toDataURL('image/png');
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
