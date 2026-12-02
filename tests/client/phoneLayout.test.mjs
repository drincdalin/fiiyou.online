import test from 'node:test'; import assert from 'node:assert/strict';
import { cleanPhoneLayout, cleanPhoneTheme, phoneStickerLayout, isLegacyStickerLayout, STICKER_W_MIN, STICKER_W_MAX, STICKER_SIZE_BASE } from '../../src/lib/phoneLayout.js';

const flow = { type: 'about' };
const sticker = { type: 'sticker' };

test('flow card: order / visible / size are kept and out-of-range values are clamped', () => {
  assert.deepEqual(cleanPhoneLayout(flow, { order: 3, visible: false, w: 300, h: 180 }), { order: 3, visible: false, w: 300, h: 180 });
  assert.deepEqual(cleanPhoneLayout(flow, { order: 99, w: 9999, h: -5 }), { order: 79, w: 2000, h: 40 });
  assert.deepEqual(cleanPhoneLayout(flow, { order: 3.7, w: 300.4 }), { order: 4, w: 300 });
});

test('flow card: wrong types and unknown keys are dropped, not rejected', () => {
  assert.deepEqual(cleanPhoneLayout(flow, { order: 'three', evil: 1, visible: 'yes' }), {});
  assert.deepEqual(cleanPhoneLayout(flow, { visible: true }), { visible: true });
});

test('sticker: the free model — x, y, w, rot, z — is kept', () => {
  assert.deepEqual(cleanPhoneLayout(sticker, { x: 40, y: 60, w: 22, rot: 12, z: 3 }),
    { x: 40, y: 60, w: 22, rot: 12, z: 3 });
  assert.deepEqual(cleanPhoneLayout(sticker, { x: 12.5, y: 7.25, w: 15.5 }), { x: 12.5, y: 7.25, w: 15.5 });
  assert.deepEqual(cleanPhoneLayout(sticker, { visible: false, x: 1, y: 1, w: 10 }), { visible: false, x: 1, y: 1, w: 10 });
});

test('sticker: x / y are the centre on the page (0..100) and w is 4..60% of the page', () => {
  assert.equal(STICKER_W_MIN, 4);
  assert.equal(STICKER_W_MAX, 60);
  assert.deepEqual(cleanPhoneLayout(sticker, { x: 999, y: -5, w: 99 }), { x: 100, y: 0, w: 60 });
  assert.deepEqual(cleanPhoneLayout(sticker, { x: -999, y: 400, w: 1 }), { x: 0, y: 100, w: 4 });
});

test('sticker: rot and z are integers inside their own ranges', () => {
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, rot: -720, z: 5000 }), { w: 10, rot: -360, z: 999 });
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, rot: 720, z: -3 }), { w: 10, rot: 360, z: 0 });
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, rot: 45.6 }), { w: 10, rot: 46 });
});

test('sticker: a non-numeric value is dropped, not clamped', () => {
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, x: 'left' }), { w: 10 });
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, y: {} }), { w: 10 });
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 10, rot: [1] , z: true }), { w: 10 });
  assert.deepEqual(cleanPhoneLayout(sticker, { w: NaN, x: 5 }), { x: 5 });
});

test('sticker: card and edge are gone from the free model', () => {
  // a free layout written with the old keys: the old keys are not carried into the free shape
  assert.deepEqual(cleanPhoneLayout(sticker, { w: 20, x: 40, y: 40, pin: { card: null, v: 't' }, scale: 2, edge: 'r' }),
    { w: 20, x: 40, y: 40 });
  assert.deepEqual(cleanPhoneLayout(sticker, { order: 1, w: 2 }), { w: 4 }, 'flow keys do not apply to a sticker');
});

test('sticker: an old anchored layout is recognised and handed back unchanged (no data loss)', () => {
  const pin = { card: '11111111-2222-3333-4444-555555555555', v: 'b' };
  const legacy = { pin, x: 120, y: -40, scale: 1.5 };
  assert.equal(isLegacyStickerLayout(legacy), true);
  assert.deepEqual(cleanPhoneLayout(sticker, legacy), { x: 120, y: -40, scale: 1.5, pin });
  assert.deepEqual(cleanPhoneLayout(sticker, { pin }), { pin });
  assert.deepEqual(cleanPhoneLayout(sticker, { y: -120 }), { y: -120 }, 'an offset with no width is still the old shape');
  assert.equal(isLegacyStickerLayout({}), false);
  assert.equal(isLegacyStickerLayout({ visible: false }), false);
  assert.equal(isLegacyStickerLayout({ w: 15, y: 20 }), false, 'a free layout always carries w');
});

test('sticker: an old anchored layout keeps its 0063 ranges, so a save never loses a value', () => {
  assert.deepEqual(cleanPhoneLayout(sticker, { x: 999999, y: -999999 }), { x: 30000, y: -30000 });
  assert.deepEqual(cleanPhoneLayout(sticker, { scale: 9 }), { scale: 5 });
  assert.deepEqual(cleanPhoneLayout(sticker, { pin: { card: 'not-a-uuid', v: 'b' } }), {});
  assert.deepEqual(cleanPhoneLayout(sticker, { pin: { card: '11111111-2222-3333-4444-55555555555A', v: 'b' } }), {}, 'uppercase ids are dropped, like the database regex');
});

test('a sticker with no phone layout falls back to the middle of the page at 1x', () => {
  assert.deepEqual(phoneStickerLayout(null), { x: 50, y: 50, w: STICKER_SIZE_BASE, rot: 0, z: 0 });
  assert.deepEqual(phoneStickerLayout({}), { x: 50, y: 50, w: STICKER_SIZE_BASE, rot: 0, z: 0 });
});

test('a sticker phone layout wins over the card it came from, key by key', () => {
  assert.deepEqual(phoneStickerLayout({ x: 10, y: 20, w: 30, rot: 45, z: 7 }), { x: 10, y: 20, w: 30, rot: 45, z: 7 });
  assert.deepEqual(phoneStickerLayout({}, { rotation: 12, z: 4 }), { x: 50, y: 50, w: STICKER_SIZE_BASE, rot: 12, z: 4 });
  assert.deepEqual(phoneStickerLayout({ rot: 0 }, { rotation: 12 }), { x: 50, y: 50, w: STICKER_SIZE_BASE, rot: 0, z: 0 }, 'an explicit 0 is kept');
  assert.deepEqual(phoneStickerLayout({ w: 999, x: -5 }), { x: 0, y: 50, w: 60, rot: 0, z: 0 });
});

test('non-object input yields an empty layout (fall back to desktop)', () => {
  for (const bad of [null, undefined, 'x', 5, ['a'], []]) assert.deepEqual(cleanPhoneLayout(flow, bad), {});
  assert.deepEqual(cleanPhoneLayout(null, { order: 1 }), {});
});

test('phone theme: only bg_image + font_size survive, the shared accent is dropped', () => {
  assert.deepEqual(cleanPhoneTheme({ bg_image: '99999999-9999-4999-8999-999999999999/bg.webp', font_size: '18' }),
    { bg_image: '99999999-9999-4999-8999-999999999999/bg.webp', font_size: '18' });
  assert.deepEqual(cleanPhoneTheme({ accent_color: '#ff0000', bg_color: '#000', font_size: '13' }), { font_size: '13' });
  assert.deepEqual(cleanPhoneTheme({ bg_image: '../../etc/passwd', font_size: '99' }), {});
});

test('phone theme: non-object input yields an empty override', () => {
  for (const bad of [null, undefined, 'x', 5, ['a']]) assert.deepEqual(cleanPhoneTheme(bad), {});
});
