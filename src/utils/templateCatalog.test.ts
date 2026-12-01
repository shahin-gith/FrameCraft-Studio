import test from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES } from '../data/templates';
import {
  createOverlayImageLayer,
  createQuickElementLayer,
  filterTemplates,
  materializeTemplate,
} from './templateCatalog';

test('TEMPLATES catalog provides 500+ unique trending templates across categories', () => {
  assert.ok(
    TEMPLATES.length >= 500,
    `Expected at least 500 templates, found ${TEMPLATES.length}`
  );

  const ids = new Set(TEMPLATES.map((t) => t.id));
  assert.equal(ids.size, TEMPLATES.length, 'Template IDs must be strictly unique');

  const categories = new Set(TEMPLATES.map((t) => t.category));
  for (const required of [
    'Facebook',
    'YouTube',
    'Instagram',
    'TikTok & Reels',
    'Business & Sale',
    'News & Quotes',
    'Greetings & Events',
  ] as const) {
    assert.ok(categories.has(required), `Missing template category: ${required}`);
  }
});

test('filterTemplates supports category, trending, and keyword search', () => {
  const all = filterTemplates(TEMPLATES, '', 'All');
  assert.equal(all.length, TEMPLATES.length);

  const trending = filterTemplates(TEMPLATES, '', 'Trending');
  assert.ok(trending.length >= 50);
  assert.ok(trending.every((t) => t.isTrending));

  const ytSearch = filterTemplates(TEMPLATES, 'youtube', 'YouTube');
  assert.ok(ytSearch.length > 0);
  assert.ok(ytSearch.every((t) => t.category === 'YouTube'));

  const newsSearch = filterTemplates(TEMPLATES, 'breaking', 'All');
  assert.ok(newsSearch.length > 0);
});

test('materializeTemplate creates valid in-bounds photocard layers and scrim for every layout archetype', () => {
  const seenLayouts = new Set<string>();
  for (const tpl of TEMPLATES) {
    if (seenLayouts.has(tpl.layoutStyle)) continue;
    seenLayouts.add(tpl.layoutStyle);

    const { layers, scrimOverlay } = materializeTemplate(tpl);
    assert.ok(layers.length >= 3, `Layout ${tpl.layoutStyle} produced too few layers`);
    assert.ok(scrimOverlay.opacity >= 0 && scrimOverlay.opacity <= 1);

    for (const layer of layers) {
      assert.ok(layer.id.length > 0);
      assert.ok(layer.x >= -0.05 && layer.x <= 1, `${tpl.layoutStyle} x out of bounds`);
      assert.ok(layer.y >= -0.05 && layer.y <= 1, `${tpl.layoutStyle} y out of bounds`);
      assert.ok(layer.width > 0 && layer.width <= 1.05);
      assert.ok(layer.height > 0 && layer.height <= 1.05);
    }
  }
  assert.ok(seenLayouts.size >= 14, 'Expected diverse layout styles to be tested');
});

test('createQuickElementLayer and createOverlayImageLayer generate clamped layers around drop coordinates', () => {
  const headline = createQuickElementLayer({ kind: 'text', preset: 'headline' }, 0.99, 0.99);
  assert.equal(headline.type, 'text');
  assert.ok(headline.x + headline.width <= 0.985);
  assert.ok(headline.y + headline.height <= 0.985);

  const badge = createQuickElementLayer(
    {
      kind: 'badge',
      variant: 'breaking',
      label: 'BREAKING',
      bgColor: '#EF4444',
      textColor: '#FFFFFF',
    },
    0.01,
    0.01
  );
  assert.equal(badge.type, 'badge');
  assert.ok(badge.x >= 0.02);
  assert.ok(badge.y >= 0.02);

  const logo = createOverlayImageLayer('Brand Logo', 'data:image/png;base64,AAA', 2, 0.5, 0.5);
  assert.equal(logo.type, 'image');
  assert.ok(logo.width > logo.height);
});
