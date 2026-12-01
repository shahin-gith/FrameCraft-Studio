import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../data/presets';
import {
  buildCssFilterString,
  buildExportFilename,
  computeAspectLockedHeight,
  computeAspectLockedWidth,
  computeAutoEnhanceAdjustments,
  computeCenteredCrop,
  computeRotatedBoundingBox,
  computeSafeZoneBox,
  DEFAULT_ADJUSTMENTS,
  filterPresets,
  formatBytes,
  hasAdvancedPixelAdjustments,
  parseMaxSizeToBytes,
  updateCropByHandle,
} from './editorMath';

test('formatBytes formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatBytes(0), '0 KB');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(60 * 1024), '60.0 KB');
  assert.equal(formatBytes(200 * 1024), '200 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.00 MB');
});

test('parseMaxSizeToBytes converts KB and MB correctly', () => {
  assert.equal(parseMaxSizeToBytes(200, 'KB'), 204800);
  assert.equal(parseMaxSizeToBytes(2, 'MB'), 2097152);
  assert.equal(parseMaxSizeToBytes(-5, 'KB'), 0);
});

test('computeCenteredCrop matches target aspect ratio', () => {
  // 16:9 image cropped to 1:1 square
  const sq = computeCenteredCrop(1920, 1080, 1);
  assert.equal(sq.height, 1);
  assert.ok(Math.abs(sq.width - 1080 / 1920) < 0.001);
  assert.ok(Math.abs(sq.x - (1 - sq.width) / 2) < 0.001);

  // 1:1 image cropped to 16:9 landscape
  const wide = computeCenteredCrop(1000, 1000, 16 / 9);
  assert.equal(wide.width, 1);
  assert.ok(Math.abs(wide.height - 9 / 16) < 0.001);
  assert.ok(Math.abs(wide.y - (1 - wide.height) / 2) < 0.001);
});

test('updateCropByHandle moves and resizes while staying in bounds and locking aspect ratio', () => {
  const start = { x: 0.2, y: 0.2, width: 0.5, height: 0.5 };
  const moved = updateCropByHandle(start, 'move', 0.4, 0.4, 1, null);
  assert.equal(moved.x, 0.5);
  assert.equal(moved.y, 0.5);

  // Aspect-locked corner drag on 16:9 image with 1:1 crop
  const imageAspect = 16 / 9;
  const startSq = computeCenteredCrop(1600, 900, 1);
  const resized = updateCropByHandle(startSq, 'se', -0.1, -0.1, imageAspect, 1);
  const visualAspect = (resized.width * imageAspect) / resized.height;
  assert.ok(Math.abs(visualAspect - 1) < 0.01);
  assert.ok(resized.x >= 0 && resized.y >= 0);
  assert.ok(resized.x + resized.width <= 1.0001);
  assert.ok(resized.y + resized.height <= 1.0001);
});

test('computeRotatedBoundingBox swaps dimensions on 90 and 270 degrees', () => {
  assert.deepEqual(computeRotatedBoundingBox(1920, 1080, 0), { width: 1920, height: 1080 });
  assert.deepEqual(computeRotatedBoundingBox(1920, 1080, 90), { width: 1080, height: 1920 });
  assert.deepEqual(computeRotatedBoundingBox(1920, 1080, 180), { width: 1920, height: 1080 });
  assert.deepEqual(computeRotatedBoundingBox(1920, 1080, 270), { width: 1080, height: 1920 });
});

test('computeSafeZoneBox normalizes YouTube Channel Banner 1546x423 safe zone inside 2560x1440', () => {
  const safe = computeSafeZoneBox(2560, 1440, 1546, 423);
  assert.ok(Math.abs(safe.width - 1546 / 2560) < 0.001);
  assert.ok(Math.abs(safe.height - 423 / 1440) < 0.001);
  assert.ok(Math.abs(safe.x - (1 - safe.width) / 2) < 0.001);
  assert.ok(Math.abs(safe.y - (1 - safe.height) / 2) < 0.001);
});

test('buildExportFilename creates clean deterministic filenames', () => {
  assert.equal(
    buildExportFilename('youtube-thumbnail', 1280, 720, 'jpg'),
    'edited-youtube-thumbnail-1280x720.jpg'
  );
  assert.equal(
    buildExportFilename('play-store-icon', 512, 512, 'png'),
    'edited-play-store-icon-512x512.png'
  );
  assert.equal(
    buildExportFilename(null, 800, 600, 'webp'),
    'edited-custom-image-800x600.webp'
  );
});

test('filterPresets covers all 24 presets including Passport sizes and filters by category and search query', () => {
  assert.equal(PRESETS.length, 24);
  const yt = filterPresets(PRESETS, '', 'YouTube');
  assert.equal(yt.length, 5);

  const passportCat = filterPresets(PRESETS, '', 'Passport');
  assert.equal(passportCat.length, 4);

  const bannerSearch = filterPresets(PRESETS, '1584', 'All');
  assert.equal(bannerSearch.length, 1);
  assert.equal(bannerSearch[0].id, 'li-banner');

  const passport = filterPresets(PRESETS, '2×2', 'Passport');
  assert.equal(passport.length, 1);
  assert.equal(passport[0].maxSizeValue, 200);
  assert.equal(passport[0].maxSizeUnit, 'KB');
});

test('buildCssFilterString combines adjustments and quick filter including pro filters', () => {
  assert.equal(buildCssFilterString(DEFAULT_ADJUSTMENTS, 'none'), 'none');
  const adjusted = buildCssFilterString(
    { ...DEFAULT_ADJUSTMENTS, brightness: 20, blur: 4 },
    'bw'
  );
  assert.ok(adjusted.includes('brightness(1.200)'));
  assert.ok(adjusted.includes('blur(4.0px)'));
  assert.ok(adjusted.includes('grayscale(1)'));

  const cinematic = buildCssFilterString(DEFAULT_ADJUSTMENTS, 'cinematic');
  assert.ok(cinematic.includes('contrast(1.24)'));
  assert.ok(cinematic.includes('sepia(0.14)'));
});

test('hasAdvancedPixelAdjustments detects non-zero pro tone/effect sliders', () => {
  assert.equal(hasAdvancedPixelAdjustments(DEFAULT_ADJUSTMENTS), false);
  assert.equal(
    hasAdvancedPixelAdjustments({ ...DEFAULT_ADJUSTMENTS, vibrance: 24 }),
    true
  );
  assert.equal(
    hasAdvancedPixelAdjustments({ ...DEFAULT_ADJUSTMENTS, vignette: 30 }),
    true
  );
});

test('computeAutoEnhanceAdjustments lifts exposure and shadows for underexposed muted sample', () => {
  // 4 dark muted pixels (RGB ~30, 32, 34)
  const darkPixels = new Uint8ClampedArray([
    30, 32, 34, 255,
    36, 38, 40, 255,
    40, 42, 44, 255,
    25, 28, 30, 255,
  ]);
  const enhanced = computeAutoEnhanceAdjustments(darkPixels, DEFAULT_ADJUSTMENTS);
  assert.ok(enhanced.exposure > 0);
  assert.ok(enhanced.shadows > 0);
  assert.ok(enhanced.contrast > 0);
  assert.ok(enhanced.vibrance >= 10);
  assert.ok(enhanced.sharpness >= 16);
});

test('aspect locked width and height calculations preserve ratio', () => {
  assert.equal(computeAspectLockedHeight(1280, 16 / 9), 720);
  assert.equal(computeAspectLockedWidth(720, 16 / 9), 1280);
});
