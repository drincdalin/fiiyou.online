import test from 'node:test'; import assert from 'node:assert/strict';
import {
  PHONE_PRESETS, PRESET_IDS, DEFAULT_PRESET, presetKey, normalisePreset, loadPreset, savePreset, orderFlow,
  loadChoice, layoutFromTheme, phoneThemeForSave,
  STORAGE_BLOCKED, STORAGE_SAVE_FAILED,
} from '../../src/lib/phonePreset.js';

const U = '11111111-2222-3333-4444-555555555555';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };

test('three presets, named in plain words, Focused is the default', () => {
  assert.deepEqual(PRESET_IDS, ['focused', 'stacked', 'media']);
  assert.deepEqual(PHONE_PRESETS.map((p) => p.label), ['Focused', 'Stacked', 'Media']);
  assert.deepEqual(PHONE_PRESETS.map((p) => p.hint),
    ['Cards close together', 'Cards full width, more room', 'Gallery and top friends first']);
  assert.equal(DEFAULT_PRESET, 'focused');
  for (const p of PHONE_PRESETS) assert.ok(p.hint && p.hint.length > 5, `${p.id} has a plain-words hint`);
});

test('the key includes the user id, so two accounts keep their own choice', () => {
  assert.ok(presetKey(U).includes(U));
  assert.notEqual(presetKey(U), presetKey('22222222-3333-4444-5555-666666666666'));
  assert.ok(presetKey(undefined).includes('guest'));
});

test('anything that is not one of the three presets falls back to Focused', () => {
  for (const bad of [null, undefined, '', 'Media', 'MEDIA', 'compact', 5, {}, ['media'], 'media ']) assert.equal(normalisePreset(bad), 'focused');
  for (const id of PRESET_IDS) assert.equal(normalisePreset(id), id);
});

test('save then load round-trips the choice', () => {
  const s = mem();
  for (const id of PRESET_IDS) {
    assert.deepEqual(savePreset(U, id, { storage: s }), { ok: true, preset: id, error: null });
    assert.deepEqual(loadPreset(U, { storage: s }), { preset: id, error: null });
  }
});

test('the choice is per account on the same device', () => {
  const s = mem(); const other = '22222222-3333-4444-5555-666666666666';
  savePreset(U, 'media', { storage: s }); savePreset(other, 'stacked', { storage: s });
  assert.equal(loadPreset(U, { storage: s }).preset, 'media');
  assert.equal(loadPreset(other, { storage: s }).preset, 'stacked');
});

test('an unknown or corrupt stored value falls back to Focused without throwing', () => {
  for (const bad of ['', 'MEDIA', 'compact', '{"v":1}', 'null']) {
    const s = mem(); s.setItem(presetKey(U), bad);
    assert.deepEqual(loadPreset(U, { storage: s }), { preset: 'focused', error: null });
  }
  assert.deepEqual(loadPreset(U, { storage: mem() }), { preset: 'focused', error: null });   // nothing stored yet
});

test('a storage failure is reported in plain text, not thrown and not swallowed', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadPreset(U, { storage: broken }), { preset: 'focused', error: STORAGE_BLOCKED });
  assert.deepEqual(savePreset(U, 'media', { storage: broken }), { ok: false, preset: 'media', error: STORAGE_SAVE_FAILED });
  assert.deepEqual(loadPreset(U, { storage: null }), { preset: 'focused', error: STORAGE_BLOCKED });
  assert.deepEqual(savePreset(U, 'stacked', { storage: null }), { ok: false, preset: 'stacked', error: STORAGE_BLOCKED });
  for (const msg of [STORAGE_BLOCKED, STORAGE_SAVE_FAILED]) assert.match(msg, /^[A-Z].*\.$/);   // a sentence the UI can show as-is
});

test('a save keeps the choice it was asked for even when the write fails', () => {
  const broken = { setItem() { throw new Error('quota'); } };
  assert.equal(savePreset(U, 'media', { storage: broken }).preset, 'media');   // applied, just not remembered
  assert.equal(savePreset(U, 'nonsense', { storage: mem() }).preset, 'focused');   // an unknown value is stored as Focused
});

test('the owner\'s saved layout is phone_theme.layout, Focused when it is missing or unknown', () => {
  assert.equal(layoutFromTheme(undefined), 'focused');        // empty state: no saved layout yet
  assert.equal(layoutFromTheme(null), 'focused');
  assert.equal(layoutFromTheme({}), 'focused');
  assert.equal(layoutFromTheme({ layout: 'grid' }), 'focused');   // an unknown value falls back
  assert.equal(layoutFromTheme({ layout: 5 }), 'focused');
  for (const id of PRESET_IDS) assert.equal(layoutFromTheme({ layout: id }), id);
  assert.equal(layoutFromTheme({ bg_image: 'x', font_size: '18' }), 'focused');   // other keys do not disturb it
});

test('the save path sends layout with the phone theme, after the same cleaning as before', () => {
  const bg = '99999999-9999-4999-8999-999999999999/bg.webp';
  assert.deepEqual(phoneThemeForSave({ bg_image: bg, font_size: '18', layout: 'stacked' }),
    { bg_image: bg, font_size: '18', layout: 'stacked' });
  assert.deepEqual(phoneThemeForSave({ layout: 'media' }), { layout: 'media' });
  assert.deepEqual(phoneThemeForSave({}), {});                    // nothing saved: no layout key either
  assert.deepEqual(phoneThemeForSave({ layout: 'grid' }), {});    // an unknown layout is not sent
  assert.deepEqual(phoneThemeForSave({ layout: 'stacked', accent_color: '#ff0000', font_size: '99' }),
    { layout: 'stacked' });                                       // everything unvalidated is dropped, as before
});

test('a device choice is null until the visitor makes one, so the owner\'s layout shows by default', () => {
  const s = mem();
  assert.deepEqual(loadChoice(U, { storage: s }), { preset: null, error: null });
  savePreset(U, 'media', { storage: s });
  assert.deepEqual(loadChoice(U, { storage: s }), { preset: 'media', error: null });   // an explicit override
  s.setItem(presetKey(U), 'compact');
  assert.deepEqual(loadChoice(U, { storage: s }), { preset: 'focused', error: null }); // corrupt text falls back
  assert.deepEqual(loadChoice(U, { storage: null }), { preset: null, error: STORAGE_BLOCKED });
});

const flow = [
  { id: 'a', type: 'about' },
  { id: 'b', type: 'gallery' },
  { id: 'c', type: 'links' },
  { id: 'd', type: 'top_friends' },
  { id: 'e', type: 'text' },
];

test('Focused and Stacked keep the saved order', () => {
  assert.deepEqual(orderFlow(flow, 'focused'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(orderFlow(flow, 'stacked'), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(orderFlow(flow, 'nonsense'), ['a', 'b', 'c', 'd', 'e']);
});

test('a saved phone_layout order is honoured, ties keep their own order', () => {
  const cards = [{ id: 'a', type: 'about', order: 5 }, { id: 'b', type: 'text', order: 5 }, { id: 'c', type: 'links', order: 1 }];
  assert.deepEqual(orderFlow(cards, 'focused'), ['c', 'a', 'b']);
  const noOrder = [{ id: 'a', type: 'about' }, { id: 'b', type: 'text', order: 0 }, { id: 'c', type: 'links' }];
  assert.deepEqual(orderFlow(noOrder, 'focused'), ['a', 'b', 'c']);   // a card with no order keeps its own position, and a tie keeps list order
  const moved = [{ id: 'a', type: 'about' }, { id: 'b', type: 'text', order: 9 }, { id: 'c', type: 'links' }];
  assert.deepEqual(orderFlow(moved, 'focused'), ['a', 'c', 'b']);     // b asked to go last
});

test('Media pulls gallery, then top friends, to the front and leaves the rest in order', () => {
  assert.deepEqual(orderFlow(flow, 'media'), ['b', 'd', 'a', 'c', 'e']);
  // the saved order still decides inside each group
  const cards = [{ id: 'g2', type: 'gallery', order: 9 }, { id: 'x', type: 'about', order: 1 }, { id: 'g1', type: 'gallery', order: 2 }];
  assert.deepEqual(orderFlow(cards, 'media'), ['g1', 'g2', 'x']);
});

test('ordering never mutates the cards it is given', () => {
  const cards = flow.map((c) => ({ ...c })); const before = JSON.stringify(cards);
  orderFlow(cards, 'media'); assert.equal(JSON.stringify(cards), before);
  assert.notEqual(orderFlow(cards, 'media'), cards);   // always a new array
});

test('Malformed entries are ignored rather than throwing', () => {
  assert.deepEqual(orderFlow(null, 'focused'), []);
  assert.deepEqual(orderFlow([null, 5, 'x', { type: 'gallery' }, { id: 'ok', type: 'gallery' }], 'media'), ['ok']);
  assert.deepEqual(orderFlow([{ id: 'a', order: 'x' }, { id: 'b' }], 'focused'), ['a', 'b']);   // a non-numeric order falls back to position
});
