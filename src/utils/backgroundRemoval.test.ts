import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBrushStrokesToMask,
  computeBackgroundAlphaMask,
  perceptualColorDistance,
} from './backgroundRemoval';

test('perceptualColorDistance returns 0 for identical colors and large value for contrasting colors', () => {
  assert.equal(perceptualColorDistance(255, 255, 255, 255, 255, 255), 0);
  assert.ok(perceptualColorDistance(255, 255, 255, 0, 0, 0) > 500);
});

test('computeBackgroundAlphaMask removes uniform outer backdrop while preserving interior subject and interior white patch', () => {
  // 7x7 image: outer 2px ring is light gray (#e6e6e6), 3x3 center is dark jacket (#1e293b),
  // with center pixel bright white (#ffffff) simulating a shirt collar inside the subject.
  const w = 7;
  const h = 7;
  const rgba = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inSubject = x >= 2 && x <= 4 && y >= 2 && y <= 4;
      if (x === 3 && y === 3) {
        // Interior bright pixel inside dark jacket
        rgba[idx] = 240;
        rgba[idx + 1] = 240;
        rgba[idx + 2] = 240;
        rgba[idx + 3] = 255;
      } else if (inSubject) {
        rgba[idx] = 30;
        rgba[idx + 1] = 41;
        rgba[idx + 2] = 59;
        rgba[idx + 3] = 255;
      } else {
        rgba[idx] = 230;
        rgba[idx + 1] = 230;
        rgba[idx + 2] = 230;
        rgba[idx + 3] = 255;
      }
    }
  }

  const mask = computeBackgroundAlphaMask(rgba, w, h, {
    tolerance: 32,
    feather: 0,
  });

  // Outer corner removed
  assert.equal(mask[0], 0);
  // Subject border preserved
  assert.equal(mask[2 * w + 2], 255);
  // Interior bright pixel protected by edge-connected flood-fill
  assert.equal(mask[3 * w + 3], 255);
});

test('extraSeeds removes enclosed background pockets', () => {
  // 5x5 dark ring enclosing a bright white pocket at (2, 2)
  const w = 5;
  const h = 5;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isRing = x >= 1 && x <= 3 && y >= 1 && y <= 3 && !(x === 2 && y === 2);
      rgba[idx] = isRing ? 20 : 245;
      rgba[idx + 1] = isRing ? 20 : 245;
      rgba[idx + 2] = isRing ? 20 : 245;
      rgba[idx + 3] = 255;
    }
  }

  const mask = computeBackgroundAlphaMask(rgba, w, h, {
    tolerance: 30,
    feather: 0,
    extraSeeds: [{ x: 0.5, y: 0.5 }],
  });

  assert.equal(mask[2 * w + 2], 0);
  assert.equal(mask[1 * w + 1], 255);
});

test('applyBrushStrokesToMask erases and restores pixels accurately', () => {
  const w = 10;
  const h = 10;
  const alpha = new Uint8ClampedArray(w * h).fill(255);

  applyBrushStrokesToMask(alpha, w, h, [
    { mode: 'erase', radiusNorm: 0.2, points: [{ x: 0.5, y: 0.5 }] },
  ]);
  assert.equal(alpha[5 * w + 5], 0);

  applyBrushStrokesToMask(alpha, w, h, [
    { mode: 'restore', radiusNorm: 0.2, points: [{ x: 0.5, y: 0.5 }] },
  ]);
  assert.equal(alpha[5 * w + 5], 255);
});

test('computeBackgroundAlphaMask preserves dark portrait shirt touching bottom corners and lower side edges', () => {
  const w = 24;
  const h = 24;
  const rgba = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isHead = x >= 8 && x <= 15 && y >= 5 && y <= 13;
      // Shirt spans full width along bottom rows (y >= 15), touching x=0, x=w-1, and y=h-1 corners
      const isShirt = y >= 15;

      if (isShirt) {
        // Dark navy shirt (#1a2744)
        rgba[idx] = 26;
        rgba[idx + 1] = 39;
        rgba[idx + 2] = 68;
        rgba[idx + 3] = 255;
      } else if (isHead) {
        // Skin tone (#d29e7e)
        rgba[idx] = 210;
        rgba[idx + 1] = 158;
        rgba[idx + 2] = 126;
        rgba[idx + 3] = 255;
      } else {
        // Light gray studio backdrop (#d8dde6)
        rgba[idx] = 216;
        rgba[idx + 1] = 221;
        rgba[idx + 2] = 230;
        rgba[idx + 3] = 255;
      }
    }
  }

  const mask = computeBackgroundAlphaMask(rgba, w, h, {
    tolerance: 32,
    feather: 0,
  });

  // Upper backdrop corners and mid-side backdrop removed
  assert.equal(mask[0], 0);
  assert.equal(mask[w - 1], 0);
  assert.equal(mask[10 * w + 2], 0);
  // Head preserved
  assert.equal(mask[9 * w + 12], 255);
  // Dark navy shirt at bottom-left, bottom-center, and bottom-right corners preserved
  assert.equal(mask[(h - 1) * w], 255);
  assert.equal(mask[(h - 1) * w + 12], 255);
  assert.equal(mask[(h - 1) * w + (w - 1)], 255);
  assert.equal(mask[18 * w], 255);
  assert.equal(mask[18 * w + (w - 1)], 255);
});
