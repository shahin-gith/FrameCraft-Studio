import { BgBrushStroke, BgRemovalState, BgSeedPoint } from '../types/editor';

export const DEFAULT_BG_REMOVAL: BgRemovalState = {
  enabled: false,
  tolerance: 28,
  feather: 2,
  bgColor: 'transparent',
  extraSeeds: [],
  strokes: [],
};

/**
 * Perceptual "redmean" RGB distance (0..~765).
 */
export function perceptualColorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rMean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db
  );
}

/**
 * Computes an alpha mask (0 = background, 255 = foreground) of length width * height
 * using origin-tracked edge-stopping BFS from outer borders + user seeds, with
 * center-subject protection, boundary feathering, and manual brush strokes.
 */
export function computeBackgroundAlphaMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: {
    tolerance: number;
    feather: number;
    extraSeeds?: BgSeedPoint[];
    strokes?: BgBrushStroke[];
  }
): Uint8ClampedArray {
  const total = width * height;
  const alpha = new Uint8ClampedArray(total);
  alpha.fill(255);

  if (width <= 0 || height <= 0) return alpha;

  const extraSeeds = options.extraSeeds ?? [];

  // Map tolerance (10..90) to origin-color distance threshold and local edge barrier
  const originThreshold = Math.max(16, options.tolerance * 2.45);
  const edgeBarrier = Math.max(18, options.tolerance * 1.45);

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  // Store the RGB of the border/seed pixel that initiated each flood-fill branch
  const seedR = new Uint8Array(total);
  const seedG = new Uint8Array(total);
  const seedB = new Uint8Array(total);
  const isManualSeed = new Uint8Array(total);

  let head = 0;
  let tail = 0;

  const enqueue = (
    x: number,
    y: number,
    sr: number,
    sg: number,
    sb: number,
    manual: number
  ) => {
    const pIdx = y * width + x;
    if (visited[pIdx]) return;
    visited[pIdx] = 1;
    alpha[pIdx] = 0;
    seedR[pIdx] = sr;
    seedG[pIdx] = sg;
    seedB[pIdx] = sb;
    isManualSeed[pIdx] = manual;
    queue[tail++] = pIdx;
  };

  // 1. Sample upper perimeter (top edge + upper 45% of left/right edges) to identify
  //    the true backdrop color(s). Portrait shoulders/clothing occupy the lower half
  //    and must not pollute automatic background seeds.
  const upperMaxY = Math.max(1, Math.floor(height * 0.45));
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  let totalUpperSamples = 0;

  const sampleUpper = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 20) return;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const existing = buckets.get(key);
    if (existing) {
      existing.count++;
      existing.r += r;
      existing.g += g;
      existing.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
    totalUpperSamples++;
  };

  for (let x = 0; x < width; x++) {
    sampleUpper(x, 0);
  }
  for (let y = 1; y < upperMaxY; y++) {
    sampleUpper(0, y);
    if (width > 1) sampleUpper(width - 1, y);
  }

  const sortedClusters = Array.from(buckets.values())
    .map((entry) => ({
      count: entry.count,
      r: Math.round(entry.r / entry.count),
      g: Math.round(entry.g / entry.count),
      b: Math.round(entry.b / entry.count),
    }))
    .sort((a, b) => b.count - a.count);

  const backdropPalette: Array<{ r: number; g: number; b: number }> = [];
  if (sortedClusters.length > 0) {
    const primary = sortedClusters[0];
    backdropPalette.push({ r: primary.r, g: primary.g, b: primary.b });

    for (let i = 1; i < sortedClusters.length && backdropPalette.length < 3; i++) {
      const cand = sortedClusters[i];
      const distToPrimary = perceptualColorDistance(
        cand.r,
        cand.g,
        cand.b,
        primary.r,
        primary.g,
        primary.b
      );
      // Include secondary upper-edge shades (e.g., soft studio lighting gradient)
      // or a major split-backdrop color, while ignoring small hair/foreground touches.
      if (
        distToPrimary <= originThreshold * 0.95 ||
        cand.count >= totalUpperSamples * 0.28
      ) {
        backdropPalette.push({ r: cand.r, g: cand.g, b: cand.b });
      }
    }
  }

  const trySeedBorderPixel = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 20) {
      const fallback = backdropPalette[0] ?? { r: 255, g: 255, b: 255 };
      enqueue(x, y, fallback.r, fallback.g, fallback.b, 0);
      return;
    }
    if (backdropPalette.length === 0) return;

    const pr = rgba[idx];
    const pg = rgba[idx + 1];
    const pb = rgba[idx + 2];

    let bestCluster = backdropPalette[0];
    let bestDist = perceptualColorDistance(pr, pg, pb, bestCluster.r, bestCluster.g, bestCluster.b);
    for (let i = 1; i < backdropPalette.length; i++) {
      const c = backdropPalette[i];
      const d = perceptualColorDistance(pr, pg, pb, c.r, c.g, c.b);
      if (d < bestDist) {
        bestDist = d;
        bestCluster = c;
      }
    }

    if (bestDist <= originThreshold * 0.85) {
      enqueue(x, y, bestCluster.r, bestCluster.g, bestCluster.b, 0);
    }
  };

  // 2. Seed validated outer perimeter pixels (top, left, right, and outer bottom corners)
  for (let x = 0; x < width; x++) {
    trySeedBorderPixel(x, 0);

    const nx = x / Math.max(1, width - 1);
    if (nx < 0.18 || nx > 0.82) {
      trySeedBorderPixel(x, height - 1);
    }
  }
  for (let y = 1; y < height - 1; y++) {
    trySeedBorderPixel(0, y);
    if (width > 1) {
      trySeedBorderPixel(width - 1, y);
    }
  }

  // 3. Also seed any explicit user-clicked background pocket points
  for (const seed of extraSeeds) {
    const sx = Math.max(0, Math.min(width - 1, Math.round(seed.x * (width - 1))));
    const sy = Math.max(0, Math.min(height - 1, Math.round(seed.y * (height - 1))));
    const sIdx = (sy * width + sx) * 4;
    enqueue(sx, sy, rgba[sIdx], rgba[sIdx + 1], rgba[sIdx + 2], 1);
  }

  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % width;
    const cy = (curr - cx) / width;
    const cIdx = curr * 4;
    const cr = rgba[cIdx];
    const cg = rgba[cIdx + 1];
    const cb = rgba[cIdx + 2];

    const sr = seedR[curr];
    const sg = seedG[curr];
    const sb = seedB[curr];
    const manual = isManualSeed[curr];

    for (let dir = 0; dir < 4; dir++) {
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

      const nIdx = ny * width + nx;
      if (visited[nIdx]) continue;

      const nc = nIdx * 4;
      if (rgba[nc + 3] < 20) {
        enqueue(nx, ny, sr, sg, sb, manual);
        continue;
      }

      const nr = rgba[nc];
      const ng = rgba[nc + 1];
      const nb = rgba[nc + 2];

      // Center-subject protection for automatic border flood-fill
      let factor = 1;
      if (!manual && width > 20 && height > 20) {
        const u = nx / width - 0.5;
        const v = ny / height - 0.54;
        const radial = Math.sqrt((u / 0.24) * (u / 0.24) + (v / 0.34) * (v / 0.34));
        if (radial < 1) {
          factor = 0.55 + 0.45 * radial;
        }
      }

      const distToOrigin = perceptualColorDistance(nr, ng, nb, sr, sg, sb);
      const localStep = perceptualColorDistance(cr, cg, cb, nr, ng, nb);

      if (distToOrigin <= originThreshold * factor && localStep <= edgeBarrier * factor) {
        enqueue(nx, ny, sr, sg, sb, manual);
      }
    }
  }

  // Apply manual brush strokes
  if (options.strokes && options.strokes.length > 0) {
    applyBrushStrokesToMask(alpha, width, height, options.strokes);
  }

  // Softly feather mask boundaries
  const featherRadius = Math.max(0, Math.min(6, Math.round(options.feather)));
  if (featherRadius > 0) {
    return featherAlphaEdges(alpha, width, height, featherRadius);
  }

  return alpha;
}

export function applyBrushStrokesToMask(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  strokes: BgBrushStroke[]
): void {
  const longEdge = Math.max(width, height);
  for (const stroke of strokes) {
    const radiusPx = Math.max(2, stroke.radiusNorm * longEdge);
    const targetVal = stroke.mode === 'erase' ? 0 : 255;

    const stamp = (cx: number, cy: number) => {
      const minX = Math.max(0, Math.floor(cx - radiusPx));
      const maxX = Math.min(width - 1, Math.ceil(cx + radiusPx));
      const minY = Math.max(0, Math.floor(cy - radiusPx));
      const maxY = Math.min(height - 1, Math.ceil(cy + radiusPx));
      const rSq = radiusPx * radiusPx;

      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const ddx = x - cx;
          const ddy = y - cy;
          if (ddx * ddx + ddy * ddy <= rSq) {
            alpha[y * width + x] = targetVal;
          }
        }
      }
    };

    for (let i = 0; i < stroke.points.length; i++) {
      const p1 = stroke.points[i];
      const x1 = p1.x * (width - 1);
      const y1 = p1.y * (height - 1);
      stamp(x1, y1);

      if (i > 0) {
        const p0 = stroke.points[i - 1];
        const x0 = p0.x * (width - 1);
        const y0 = p0.y * (height - 1);
        const dist = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(1, Math.ceil(dist / Math.max(1, radiusPx * 0.35)));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          stamp(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        }
      }
    }
  }
}

function featherAlphaEdges(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(alpha);
  const kernelSize = (2 * radius + 1) * (2 * radius + 1);

  for (let y = radius; y < height - radius; y++) {
    const row = y * width;
    for (let x = radius; x < width - radius; x++) {
      const center = alpha[row + x];
      const left = alpha[row + x - 1];
      const right = alpha[row + x + 1];
      const up = alpha[row - width + x];
      const down = alpha[row + width + x];
      if (center === left && center === right && center === up && center === down) {
        continue;
      }

      let sum = 0;
      for (let ky = -radius; ky <= radius; ky++) {
        const kRow = (y + ky) * width;
        for (let kx = -radius; kx <= radius; kx++) {
          sum += alpha[kRow + (x + kx)];
        }
      }
      out[row + x] = Math.round(sum / kernelSize);
    }
  }

  return out;
}

/**
 * Generates a transparent-background source canvas from the original HTMLImageElement.
 */
export function createMaskedSourceCanvas(
  img: HTMLImageElement,
  bgRemoval: BgRemovalState,
  maxLongEdge?: number
): HTMLCanvasElement {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  let scale = 1;
  if (maxLongEdge && Math.max(natW, natH) > maxLongEdge) {
    scale = maxLongEdge / Math.max(natW, natH);
  }
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.drawImage(img, 0, 0, w, h);
  if (!bgRemoval.enabled) return canvas;

  const imgData = ctx.getImageData(0, 0, w, h);
  const mask = computeBackgroundAlphaMask(imgData.data, w, h, {
    tolerance: bgRemoval.tolerance,
    feather: bgRemoval.feather,
    extraSeeds: bgRemoval.extraSeeds,
    strokes: bgRemoval.strokes,
  });

  const px = imgData.data;
  for (let i = 0; i < mask.length; i++) {
    const aIdx = i * 4 + 3;
    px[aIdx] = Math.min(px[aIdx], mask[i]);
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
