import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAY_FONTS, SAY_FONT_IDS, DEFAULT_SAY_FONT, HANDWRITING_STACK,
  sayFontOption, sayFontStack, sayFontFamily, profileTypeface,
  themeSayFont, resolveSayFont, normaliseSayFont,
  sayFontKey, loadSayFont, saveSayFont,
  SAY_FONT_STORAGE_BLOCKED, SAY_FONT_SAVE_FAILED,
} from '../../src/ui/shareCards/sayHiFont.js';
import { FONT_STACKS } from '../../src/ui/theme.js';

/* The "say hi" face and the profile's own typeface for the "@handle" line.
   No DOM: the choices, their defaults, and where the choice is kept. */

const U = '11111111-2222-3333-4444-555555555555';
const OTHER = '22222222-3333-4444-5555-666666666666';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m }; };

test('the “say hi” faces and the default: handwriting, the existing stack', () => {
  assert.deepEqual(SAY_FONT_IDS, ['handwriting', 'sans', 'mono', 'serif']);
  assert.deepEqual(SAY_FONTS.map((f) => f.label), ['Handwriting', 'Sans', 'Mono', 'Serif']);
  assert.equal(DEFAULT_SAY_FONT, 'handwriting');
  assert.equal(SAY_FONTS[0].stack, HANDWRITING_STACK);              // the look the card always had
  assert.equal(sayFontStack(undefined), HANDWRITING_STACK);
  assert.equal(sayFontOption('nope').id, 'handwriting');
  assert.equal(normaliseSayFont(undefined), 'handwriting');
  assert.equal(normaliseSayFont('cursive'), 'handwriting');
  assert.equal(normaliseSayFont('comic'), 'handwriting');
  for (const id of SAY_FONT_IDS) assert.equal(normaliseSayFont(id), id);
  // the stacks are the app's own, and nothing downloads a font at draw time
  assert.equal(sayFontStack('sans'), FONT_STACKS.ubuntu);
  assert.equal(sayFontStack('mono'), FONT_STACKS.mono);
  assert.equal(sayFontStack('serif'), FONT_STACKS.serif);
  assert.equal(sayFontFamily('sans'), 'Ubuntu Sans');
  assert.equal(sayFontFamily('mono'), 'Ubuntu Sans Mono');
  assert.equal(sayFontFamily('handwriting'), null);
  assert.equal(sayFontFamily('serif'), null);
  for (const f of SAY_FONTS) assert.ok(!/Caveat\.woff2|url\(/.test(f.stack), `${f.id} never downloads a font`);
});

test('the "@handle" line prints the profile’s own font, with no control of its own', () => {
  // the app's default theme.font is 'ubuntu'
  assert.deepEqual(profileTypeface({}), { stack: FONT_STACKS.ubuntu, family: 'Ubuntu Sans' });
  assert.deepEqual(profileTypeface({ font: 'serif' }), { stack: FONT_STACKS.serif, family: null });
  assert.deepEqual(profileTypeface({ font: 'mono' }), { stack: FONT_STACKS.mono, family: 'Ubuntu Sans Mono' });
  assert.deepEqual(profileTypeface({ font: 'pixel' }), { stack: FONT_STACKS.pixel, family: null });
  // an unknown id is the profile default, never undefined
  assert.equal(profileTypeface({ font: 'nope' }).stack, FONT_STACKS.ubuntu);
  assert.equal(profileTypeface({ font: 5 }).stack, FONT_STACKS.ubuntu);
  assert.equal(profileTypeface(null).stack, FONT_STACKS.ubuntu);
  // 'custom' is an uploaded file the app loads and names for us
  assert.deepEqual(profileTypeface({ font: 'custom' }, 'Ada Hand'), { stack: '"Ada Hand", ' + FONT_STACKS.default, family: 'Ada Hand' });
  assert.equal(profileTypeface({ font: 'custom' }).stack, FONT_STACKS.ubuntu);       // no file loaded yet
});

test('themeSayFont: only a value the picker offers counts; anything else is no choice', () => {
  assert.equal(themeSayFont({ say_font: 'serif' }), 'serif');
  assert.equal(themeSayFont({ say_font: 'comic' }), null);
  assert.equal(themeSayFont({ say_font: 'cursive' }), null);
  assert.equal(themeSayFont({}), null);
  assert.equal(themeSayFont({ say_font: 5 }), null);
  assert.equal(themeSayFont(null), null);
});

test('resolveSayFont: the profile wins; a profile with no value falls back to the device copy', () => {
  const s = mem();
  saveSayFont(U, 'mono', { storage: s });
  assert.deepEqual(resolveSayFont({ say_font: 'serif' }, U, { storage: s }), { font: 'serif', from: 'profile' });
  assert.deepEqual(resolveSayFont({}, U, { storage: s }), { font: 'mono', from: 'device' });
  assert.deepEqual(resolveSayFont({ say_font: 'comic' }, U, { storage: s }), { font: 'mono', from: 'device' });
  assert.deepEqual(resolveSayFont(null, OTHER, { storage: s }), { font: 'handwriting', from: 'device' });
});

test('the device copy is per account', () => {
  assert.ok(sayFontKey(U).includes(U));
  assert.notEqual(sayFontKey(U), sayFontKey(OTHER));
  assert.ok(sayFontKey(undefined).includes('guest'));

  const s = mem();
  saveSayFont(U, 'serif', { storage: s });
  saveSayFont(OTHER, 'mono', { storage: s });
  assert.deepEqual(loadSayFont(U, { storage: s }), { font: 'serif', error: null });
  assert.deepEqual(loadSayFont(OTHER, { storage: s }), { font: 'mono', error: null });
  assert.deepEqual(loadSayFont(U, { storage: mem() }), { font: 'handwriting', error: null });
  for (const id of SAY_FONT_IDS) {
    const one = mem();
    assert.deepEqual(saveSayFont(U, id, { storage: one }), { ok: true, font: id, error: null });
    assert.deepEqual(loadSayFont(U, { storage: one }), { font: id, error: null });
  }
});

test('a corrupt device value is the default; a broken storage says so in a sentence', () => {
  const s = mem(); s.setItem(sayFontKey(U), 'comic');
  assert.deepEqual(loadSayFont(U, { storage: s }), { font: DEFAULT_SAY_FONT, error: null });
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadSayFont(U, { storage: broken }), { font: DEFAULT_SAY_FONT, error: SAY_FONT_STORAGE_BLOCKED });
  assert.deepEqual(saveSayFont(U, 'serif', { storage: broken }), { ok: false, font: 'serif', error: SAY_FONT_SAVE_FAILED });
  assert.deepEqual(saveSayFont(U, 'serif', { storage: null }), { ok: false, font: 'serif', error: SAY_FONT_STORAGE_BLOCKED });
  for (const msg of [SAY_FONT_STORAGE_BLOCKED, SAY_FONT_SAVE_FAILED]) assert.match(msg, /^[A-Z].*\.$/);
});
