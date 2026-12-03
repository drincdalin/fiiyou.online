import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POST_FORMATS, POST_PAD, POST_CW, POST_HEAD_H, POST_GAP, POST_META_GAP, POST_META_H, POST_COUNTS_H, POST_TYPE, POST_ONE_MAX, POST_SHORT_MAX,
  POST_SHEET_TOP, POST_SHEET_FLOOR, POST_FEED_TOP, POST_FEED_SHEET_FLOOR, POST_PHOTO_MIN, POST_PHOTO_MAX, POST_BACKGROUND_MODES, POST_MONO_TINTS,
  postType, postLayout, postPhotoHeight, postBackground, postTagColour, postWhen, shortCount, wrapRich, linesToText, mixColour, onColour,
} from '../../src/ui/shareCards/post.js';

/* A measuring stub: every code point is size * 0.55 wide at the font that is set. */
const stub = (font = '500 50px x') => ({
  font, letterSpacing: '0px',
  measureText(s) { const m = /(\d+(?:\.\d+)?)px/.exec(this.font); return { width: Array.from(String(s)).length * (m ? +m[1] : 0) * 0.55 }; },
});
const wrap = (text, maxW, n, size = 50) => { const g = stub(`500 ${size}px x`); return wrapRich(g, text, maxW, n, { bodyFont: g.font }); };

test('the two poses keep the story and feed sizes', () => {
  assert.deepEqual({ ...POST_FORMATS.story }, { w: 1080, h: 1920 }); assert.deepEqual({ ...POST_FORMATS.feed }, { w: 1080, h: 1350 });
  assert.deepEqual([...POST_BACKGROUND_MODES], ['accent', 'mono']); assert.equal(POST_MONO_TINTS.length, 6);
});

test('type is reading size: no case is bigger than a one-liner at 68px, long posts and photos are smaller', () => {
  assert.equal(postType({ text: 'x'.repeat(POST_ONE_MAX) }).key, 'one');
  assert.equal(postType({ text: 'x'.repeat(POST_ONE_MAX + 1) }).key, 'short');
  assert.equal(postType({ text: 'x'.repeat(POST_SHORT_MAX + 1) }).key, 'long');
  assert.equal(postType({ text: 'hi', photo: true }).key, 'photo');
  assert.ok(Math.max(...Object.values(POST_TYPE).map((t) => t.size)) <= 68);
  assert.ok(POST_TYPE.long.size < POST_TYPE.short.size && POST_TYPE.short.size < POST_TYPE.one.size);
});

test('the sheet is as tall as its parts and sits centred in its band', () => {
  const t = POST_TYPE.short;
  const L = postLayout({ lines: 3, size: t.size, lh: t.lh, meta: true, counts: true });
  const want = POST_PAD * 2 + POST_HEAD_H + POST_GAP + 3 * t.size * t.lh + POST_META_GAP + POST_META_H + POST_COUNTS_H;
  assert.equal(L.sh, Math.round(want));
  assert.equal(L.sy, Math.round((POST_SHEET_TOP + POST_SHEET_FLOOR - L.sh) / 2));
  assert.ok(L.bottom <= POST_SHEET_FLOOR);
  const F = postLayout({ lines: 3, size: t.size, lh: t.lh, meta: true, counts: false, format: 'feed' });
  assert.equal(F.sy, Math.round((POST_FEED_TOP + POST_FEED_SHEET_FLOOR - F.sh) / 2));
  assert.ok(postLayout({ lines: 1, meta: false, counts: false }).sh < L.sh);
});

test('the photo sits under the words and the meta line under both', () => {
  const L = postLayout({ lines: 2, size: 46, lh: 1.36, photoH: 500, meta: true, counts: false });
  assert.equal(L.textTop, L.sy + POST_PAD + POST_HEAD_H + POST_GAP);
  assert.equal(L.photoTop, L.textTop + 2 * 46 * 1.36 + POST_GAP);
  assert.equal(L.metaTop, L.photoTop + 500 + POST_META_GAP);
});

test('a photo box follows the picture\'s shape between its limits', () => {
  assert.equal(postPhotoHeight(1000, 800), 659); assert.equal(postPhotoHeight(1000, 1000), POST_PHOTO_MAX);
  assert.equal(postPhotoHeight(1000, 100), POST_PHOTO_MIN);
  assert.equal(postPhotoHeight(100, 1000), POST_PHOTO_MAX);
  assert.equal(postPhotoHeight(100, 1000, 500), 500);
  assert.ok(postPhotoHeight(0, 0) >= POST_PHOTO_MIN);
});

test('wrapRich wraps by measurement, keeps line breaks and marks hashtags and mentions', () => {
  const lines = wrap('ana are #mere si @dan\n\n\nbun', 5 * 50 * 0.55 * 6, 10);
  const text = linesToText(lines);
  assert.ok(text.join('|').includes('#mere')); assert.equal(text.filter((t) => t === '').length, 1); assert.notEqual(text[text.length - 1], '');   // a run of blank lines collapses to one, none is kept at the end
  const flat = lines.flat(); assert.ok(flat.find((k) => k.t === '#mere').tag); assert.ok(flat.find((k) => k.t === '@dan').tag); assert.equal(flat.find((k) => k.t === 'ana').tag, false);
  assert.ok(lines.length >= 3);
  for (const l of lines) assert.ok(l.reduce((w, k, i) => w + Array.from(k.t).length * 27.5 + (i ? 27.5 : 0), 0) <= 5 * 27.5 * 6 + 0.001);
});

test('wrapRich cuts to the lines it is given with an ellipsis that still fits', () => {
  const maxW = 20 * 27.5;
  const lines = wrap('one two three four five six seven eight nine ten eleven twelve', maxW, 2);
  assert.equal(lines.length, 2);
  const last = linesToText(lines)[1]; assert.ok(last.endsWith('…')); assert.ok(Array.from(last).length * 27.5 <= maxW);
  assert.deepEqual(wrap('anything', maxW, 0), []);
});

test('wrapRich breaks a word wider than the column instead of overflowing', () => {
  const maxW = 10 * 27.5; const lines = wrap('x'.repeat(35), maxW, 10);
  assert.ok(lines.length >= 4); for (const l of lines) assert.ok(Array.from(l[0].t).length * 27.5 <= maxW);
});

test('the field is the accent or a mono tint, and only mono stops using the accent', () => {
  assert.equal(postBackground({ accent: '#c8141f' }).field, '#c8141f');
  const m = postBackground({ mode: 'mono', tint: POST_MONO_TINTS[2], accent: '#c8141f' }); assert.equal(m.field, POST_MONO_TINTS[2]); assert.equal(m.onField, '#ffffff');
  assert.equal(postBackground({ mode: 'mono', tint: 'nope' }).field, POST_MONO_TINTS[0]);
  assert.equal(postBackground({ accent: 'nope' }).field, '#c8141f');
  assert.equal(postTagColour({ mode: 'mono', accent: '#c8141f', paper: '#141414', ink: '#f2f2f2' }), '#f2f2f2');
  assert.equal(postTagColour({ mode: 'accent', accent: '#c8141f', paper: '#141414', ink: '#f2f2f2' }) !== '#f2f2f2', true);
});

test('tags that would vanish on the paper are nudged until they read', () => {
  const c = postTagColour({ mode: 'accent', accent: '#1b1e24', paper: '#141414', ink: '#f2f2f2' });
  assert.notEqual(c, '#1b1e24');
});

test('time, date and counts read like the app', () => {
  assert.match(postWhen({ created_at: '2026-12-02T10:02:00Z' }), /^\d\d:\d\d · 2 dec 2026$/);
  assert.equal(postWhen({ date: '28 nov' }), '28 nov'); assert.equal(postWhen({}), '');
  assert.deepEqual([0, 7, 999, 1000, 1234, 9999, 10400, 'x', -3].map(shortCount), ['0', '7', '999', '1k', '1.2k', '10k', '10k', '0', '0']);
});

test('colour helpers', () => {
  assert.equal(onColour('#ffffff'), '#111111'); assert.equal(onColour('#000000'), '#ffffff');
  assert.equal(mixColour('#000000', '#ffffff', 0.5), '#808080'); assert.equal(mixColour('nope', '#ffffff', 0.5), 'nope');
});
