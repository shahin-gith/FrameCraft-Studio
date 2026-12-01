import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS } from '../data/presets';
import { BatchPhotoItemState } from '../types/editor';
import {
  applyBatchScopeToPhotos,
  applyPresetToEditorState,
  createInitialEditorState,
  DEFAULT_EXPORT_SETTINGS,
  mapBatchPhotos,
  removePhotoFromBatch,
} from './batchOperations';

function makePhoto(
  id: string,
  name: string,
  naturalWidth: number,
  naturalHeight: number
): BatchPhotoItemState {
  return {
    id,
    meta: {
      name,
      naturalWidth,
      naturalHeight,
      originalBytes: 300_000,
      mimeType: 'image/jpeg',
    },
    editorState: createInitialEditorState(naturalWidth, naturalHeight),
    exportSettings: { ...DEFAULT_EXPORT_SETTINGS },
  };
}

test('mapBatchPhotos updates only active photo when applyToAll is false', () => {
  const photos = [
    makePhoto('p1', 'one.jpg', 1000, 1000),
    makePhoto('p2', 'two.jpg', 1920, 1080),
  ];

  const updated = mapBatchPhotos(photos, 'p1', false, (p) => ({
    ...p,
    editorState: { ...p.editorState, filter: 'vivid' },
  }));

  assert.equal(updated[0].editorState.filter, 'vivid');
  assert.equal(updated[1].editorState.filter, 'none');
});

test('mapBatchPhotos updates all photos when applyToAll is true', () => {
  const photos = [
    makePhoto('p1', 'one.jpg', 1000, 1000),
    makePhoto('p2', 'two.jpg', 1920, 1080),
  ];

  const updated = mapBatchPhotos(photos, 'p1', true, (p) => ({
    ...p,
    editorState: { ...p.editorState, filter: 'warm' },
  }));

  assert.equal(updated[0].editorState.filter, 'warm');
  assert.equal(updated[1].editorState.filter, 'warm');
});

test('applyBatchScopeToPhotos copies preset with per-photo centered crop and preserves manual brush strokes', () => {
  const passportPreset = PRESETS.find((p) => p.id === 'pp-uk-eu')!;
  const p1 = makePhoto('p1', 'portrait.jpg', 1024, 1024);
  p1.editorState = applyPresetToEditorState(p1.editorState, passportPreset, 1024, 1024);
  p1.editorState.bgRemoval = {
    enabled: true,
    tolerance: 34,
    feather: 3,
    bgColor: '#FFFFFF',
    extraSeeds: [{ x: 0.1, y: 0.1 }],
    strokes: [{ mode: 'erase', radiusNorm: 0.04, points: [{ x: 0.2, y: 0.2 }] }],
  };
  p1.editorState.adjustments = { ...p1.editorState.adjustments, brightness: 18 };
  p1.editorState.filter = 'vivid';

  // Wide 16:9 photo p2 has its own custom stroke we should not overwrite with p1's coordinates
  const p2 = makePhoto('p2', 'wide.jpg', 1920, 1080);
  p2.editorState.bgRemoval.extraSeeds = [{ x: 0.85, y: 0.2 }];

  const afterBg = applyBatchScopeToPhotos([p1, p2], 'p1', 'bg');
  assert.equal(afterBg[1].editorState.bgRemoval.enabled, true);
  assert.equal(afterBg[1].editorState.bgRemoval.bgColor, '#FFFFFF');
  assert.equal(afterBg[1].editorState.bgRemoval.tolerance, 34);
  // P2 keeps its own local seed point instead of copying p1's pixel coordinates
  assert.deepEqual(afterBg[1].editorState.bgRemoval.extraSeeds, [{ x: 0.85, y: 0.2 }]);
  // Adjustments were not touched when scope is 'bg'
  assert.equal(afterBg[1].editorState.filter, 'none');

  const afterPreset = applyBatchScopeToPhotos(afterBg, 'p1', 'preset');
  assert.equal(afterPreset[1].editorState.outputWidth, 413);
  assert.equal(afterPreset[1].editorState.outputHeight, 531);
  // Centered crop for 1920x1080 -> 413/531 should have height=1 and narrow width
  assert.equal(afterPreset[1].editorState.crop.height, 1);
  assert.ok(afterPreset[1].editorState.crop.width < 0.5);
});

test('removePhotoFromBatch selects adjacent fallback photo cleanly', () => {
  const photos = [
    makePhoto('p1', 'one.jpg', 800, 800),
    makePhoto('p2', 'two.jpg', 800, 800),
    makePhoto('p3', 'three.jpg', 800, 800),
  ];

  const r1 = removePhotoFromBatch(photos, 'p2', 'p2');
  assert.deepEqual(
    r1.nextPhotos.map((p) => p.id),
    ['p1', 'p3']
  );
  assert.equal(r1.nextActiveId, 'p3');

  const r2 = removePhotoFromBatch(r1.nextPhotos, 'p3', 'p1');
  assert.equal(r2.nextActiveId, 'p3');

  const r3 = removePhotoFromBatch(r2.nextPhotos, 'p3', 'p3');
  assert.equal(r3.nextPhotos.length, 0);
  assert.equal(r3.nextActiveId, null);
});

test('applyBatchScopeToPhotos copies photocard template, layers, and scrim with deep clone when scope is card', () => {
  const p1 = makePhoto('p1', 'one.jpg', 1200, 1200);
  const p2 = makePhoto('p2', 'two.jpg', 1200, 1200);

  p1.editorState.activeTemplateId = 'tpl-breaking-1';
  p1.editorState.scrimOverlay = { type: 'bottom', color: '#020617', opacity: 0.8 };
  p1.editorState.layers = [
    {
      id: 'layer-1',
      type: 'text',
      name: 'Headline',
      x: 0.1,
      y: 0.7,
      width: 0.8,
      height: 0.15,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: 'BIG NEWS TODAY',
      fontFamily: 'Oswald',
      fontSizeRatio: 0.06,
      fontWeight: 800,
      color: '#FFFFFF',
      align: 'left',
      bgColor: null,
      bgPadding: 12,
      bgRadius: 8,
      strokeColor: null,
      strokeWidth: 0,
      shadow: true,
      lineHeight: 1.15,
    },
  ];

  const updated = applyBatchScopeToPhotos([p1, p2], 'p1', 'card');
  assert.equal(updated[1].editorState.activeTemplateId, 'tpl-breaking-1');
  assert.equal(updated[1].editorState.scrimOverlay.opacity, 0.8);
  assert.equal(updated[1].editorState.layers.length, 1);
  assert.notEqual(updated[1].editorState.layers[0], p1.editorState.layers[0]);
  if (updated[1].editorState.layers[0].type === 'text') {
    assert.equal(updated[1].editorState.layers[0].text, 'BIG NEWS TODAY');
  }
});
