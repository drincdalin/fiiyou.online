import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MUSIC_BACKGROUND_MODES, MUSIC_MONO_TINTS, MUSIC_CARD } from '../../src/ui/shareCards/music.js';
import { renderPromo } from '../../src/ui/promoImage.js';

/* The share sheet's "Background" group on the track template ("Now playing"):
   Cover (the card's own default) or Mono with one of MUSIC_MONO_TINTS. The sheet
   owns no colours of its own, and the choice goes to the card as track.mode /
   track.tint — per share, never written to the profile.

   The picker is JSX, so its markup is read as source; the card is drawn against
   a recording 2D context (the same one shareCardsMusic.test.mjs uses), so the
   pass-through is checked by what the card actually paints. */

const sheetSrc = readFileSync(new URL('../../src/ui/ShareSheet.jsx', import.meta.url), 'utf8');
const cssSrc = readFileSync(new URL('../../src/ui/ShareSheet.css', import.meta.url), 'utf8');

/* --------------------------------------------------------------- path2d -- */

globalThis.Path2D = class Path2D { constructor(d) { this.d = d; } };

/* ------------------------------------------------ the recording context -- */

const gradient = () => ({ stops: [], addColorStop(pos, colour) { this.stops.push([pos, colour]); } });

function makeCtx() {
  const state = {
    font: '', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
    letterSpacing: '0px', textAlign: 'left', textBaseline: 'alphabetic',
    shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    globalCompositeOperation: 'source-over', imageSmoothingQuality: 'low', filter: 'none',
  };
  const tf = { sx: 1, sy: 1, tx: 0, ty: 0 };
  const stack = [];
  const ops = [];
  let path = [];

  const g = {
    ops,
    save() { stack.push({ state: { ...state }, tf: { ...tf } }); },
    restore() { const p = stack.pop(); if (p) { Object.assign(state, p.state); Object.assign(tf, p.tf); } },
    translate(x, y) { tf.tx += tf.sx * x; tf.ty += tf.sy * y; },
    scale(sx, sy) { tf.sx *= sx; tf.sy *= sy; },
    rotate() { /* the sleeve's tilt does not move the field */ },
    measureText: (s) => ({ width: Array.from(String(s)).length * 10 * 0.55 }),
    fillText(text, x, y) { ops.push({ op: 'text', text: String(text), x, y, fill: state.fillStyle }); },
    fillRect(x, y, w, h) {
      ops.push({ op: 'rect', x, y, w, h, fill: state.fillStyle, alpha: state.globalAlpha, composite: state.globalCompositeOperation });
    },
    createLinearGradient() { return gradient(); },
    createRadialGradient() { return gradient(); },
    beginPath() { path = []; },
    moveTo() { /* the icon is not what this file is about */ },
    lineTo() { /* see moveTo */ },
    closePath() { /* see moveTo */ },
    rect() { /* see moveTo */ },
    roundRect() { /* see moveTo */ },
    arc() { path.push('arc'); },
    arcTo() { /* see moveTo */ },
    fill() { ops.push({ op: 'fill', fill: state.fillStyle }); path = []; },
    stroke() { /* the card's strokes are outlines only */ },
    clip() { /* nothing is clipped in the recording */ },
    drawImage() { ops.push({ op: 'image' }); },
    clearRect() { /* the field is the first fillRect, which is what is read */ },
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      return { data, width: w, height: h };
    },
    putImageData() { /* the mono wash's scratch canvas */ },
  };

  for (const k of Object.keys(state)) {
    Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  }
  return g;
}

globalThis.Image = class {
  constructor() { this.crossOrigin = ''; }
  set src(value) { this._src = value; queueMicrotask(() => this.onerror && this.onerror()); }
  get src() { return this._src; }
};

globalThis.document = {
  fonts: { ready: Promise.resolve(), load: async () => [] },
  createElement(tag) {
    assert.equal(tag, 'canvas');
    const ctx = makeCtx();
    return { width: 0, height: 0, getContext: (kind) => (kind === '2d' ? ctx : null), ctx };
  },
};

/* ------------------------------------------------------------- fixtures -- */

const THEME = { accent_color: '#b6ff2e', card_color: '#101010', text_color: '#f2f2f2' };
const MUSIC = { title: 'Prince †', artist: 'DEFTONES:)', coverSrc: null };
const story = (extra = {}) => renderPromo({
  template: 'vibe',
  profile: { username: 'kaz1ss0dakan' },
  theme: THEME,
  music: MUSIC,
  slug: 'kaz1ss0dakan',
  ...extra,
});

/** The colour the field is laid down with: the card's first full-sheet fillRect. */
const fieldOf = (canvas) => canvas.ctx.ops.find((o) => o.op === 'rect' && o.w === MUSIC_CARD.w && o.h === MUSIC_CARD.h).fill;

/* ------------------------------------------------------------ the list -- */

test('the card offers two fields and six tints; the sheet takes both lists from music.js', () => {
  assert.deepEqual([...MUSIC_BACKGROUND_MODES], ['cover', 'mono']);
  assert.equal(MUSIC_MONO_TINTS.length, 6);
  assert.equal(new Set(MUSIC_MONO_TINTS).size, 6);
  for (const tint of MUSIC_MONO_TINTS) assert.match(tint, /^#[0-9a-f]{6}$/);

  // the sheet imports the card's lists and maps over them: no second palette lives in the sheet
  assert.match(sheetSrc, /import \{ MUSIC_BACKGROUND_MODES, MUSIC_MONO_TINTS \} from '\.\/shareCards\/music\.js';/);
  assert.match(sheetSrc, /MUSIC_BACKGROUND_MODES\.map\(/);
  assert.match(sheetSrc, /MUSIC_MONO_TINTS\.map\(\(tint/);

  // every colour written in the sheet is one of the card's tints (the names are keyed by them)
  const hexes = new Set(sheetSrc.match(/#[0-9a-fA-F]{6}/g) || []);
  assert.deepEqual([...hexes].sort(), [...MUSIC_MONO_TINTS].sort());
});

test('the picker: Cover first and by default, Mono reveals the tints, both are aria-pressed buttons', () => {
  // the defaults are the card's own first entries, not copied strings
  assert.match(sheetSrc, /useState\(MUSIC_BACKGROUND_MODES\[0\]\)/);
  assert.match(sheetSrc, /useState\(MUSIC_MONO_TINTS\[0\]\)/);
  assert.equal(MUSIC_BACKGROUND_MODES[0], 'cover');
  assert.equal(MUSIC_MONO_TINTS[0], '#1b1e24');

  // the words, under a "Background" label, in the say-hi group's own classes
  assert.match(sheetSrc, /cover: \['Cover'/);
  assert.match(sheetSrc, /mono: \['Mono'/);
  assert.match(sheetSrc, /ss-fonts-label" aria-hidden="true">Background</);
  assert.match(sheetSrc, /ss-bgs ss-bgs-2" role="group" aria-label="Background"/);
  assert.match(sheetSrc, /aria-pressed=\{musicMode === id\}/);

  // the track template, and only it, shows the group
  const at = sheetSrc.indexOf("template === 'vibe'");
  assert.ok(at > 0, 'the track template has no group');
  const block = sheetSrc.slice(at, sheetSrc.indexOf("template === 'card'", at));
  assert.ok(block.includes('MUSIC_BACKGROUND_MODES.map('), 'no Cover / Mono buttons');
  assert.ok(block.includes('MUSIC_MONO_TINTS.map('), 'no tint swatches');
  assert.ok(block.includes("{musicMode === 'mono' && ("), 'the tints show in cover mode too');

  // the swatches: one button each, its colour inline, its name, its pressed state
  assert.match(block, /style=\{\{ background: tint \}\}/);
  assert.match(block, /aria-label=\{name\}/);
  assert.match(block, /aria-pressed=\{musicTint === tint\}/);
  assert.match(block, /MUSIC_TINT_NAMES\[tint\] \|\| `Tint \$\{i \+ 1\}`/);
});

test('the tints are named, and every name points at a tint the card has', () => {
  const names = sheetSrc.slice(sheetSrc.indexOf('MUSIC_TINT_NAMES = Object.freeze({'));
  const pairs = [...names.slice(0, names.indexOf('});')).matchAll(/'?(#[0-9a-f]{6})'?: '([^']+)'/g)];
  assert.deepEqual(pairs.map((p) => p[1]), [...MUSIC_MONO_TINTS]);
  assert.deepEqual(pairs.map((p) => p[2]), ['Ink', 'Deep blue', 'Warm amber', 'Oxblood', 'Forest', 'Slate']);
  assert.equal(new Set(pairs.map((p) => p[2])).size, 6);
});

test('the CSS: 40px circles, the accent-fg ring on the chosen one, the app focus ring', () => {
  const rule = (selector) => {
    const at = cssSrc.indexOf(`\n${selector} {`);
    assert.ok(at > 0, `${selector} is not styled`);
    return cssSrc.slice(at, cssSrc.indexOf('}', at));
  };

  const tint = rule('.ss-tint');
  assert.match(tint, /width: 40px; height: 40px;/);
  assert.match(tint, /border-radius: 50%;/);
  assert.match(tint, /border: 1px solid var\(--ss-line2\)/);

  const on = rule('.ss-tint.on');
  assert.match(on, /box-shadow: 0 0 0 2px var\(--accent-fg/);

  const focus = rule('.ss-tint:focus-visible');
  assert.match(focus, /outline: var\(--focus-w, 2px\) solid var\(--accent-fg/);
  assert.match(focus, /outline-offset: var\(--focus-off, 2px\)/);

  // the controls keep the sheet's radius; only the swatches are round, and the CSS sets no colour on them
  assert.match(cssSrc, /\.ss-bgs-2 \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); \}/);
  assert.match(sheetSrc, /className=\{`ss-bg\$\{musicMode === id \? ' on' : ''\}`\}/);
  assert.ok(!/background/.test(tint), 'the swatch colour belongs to the tint, inline');
});

/* ------------------------------------------------- the choice reaches the card -- */

test('the sheet rebuilds when the field or the tint changes, and hands both to renderPromo', () => {
  assert.match(sheetSrc, /renderPromo\(\{ \.\.\.data,[^\n]*musicMode, musicTint \}\)/);
  const deps = sheetSrc.slice(sheetSrc.lastIndexOf('  }, [data, guestbook'));
  assert.match(deps.slice(0, deps.indexOf(']')), /musicMode, musicTint/);
});

test('default: Cover, and the field is the person’s card colour', async () => {
  const ops = (await story()).ctx.ops;
  assert.equal(fieldOf((await story())), THEME.card_color);
  assert.ok(ops.some((o) => o.op === 'text' && o.text === 'NO ARTWORK'), 'the empty sleeve is not marked');

  // an explicit 'cover' is the same card, tint or no tint
  assert.equal(fieldOf(await story({ musicMode: 'cover' })), THEME.card_color);
  assert.equal(fieldOf(await story({ musicMode: 'cover', musicTint: MUSIC_MONO_TINTS[3] })), THEME.card_color);
  // an unknown mode is the default, never a broken field
  assert.equal(fieldOf(await story({ musicMode: 'polaroid' })), THEME.card_color);
});

test('Mono paints the chosen tint, with no cover as well as with one', async () => {
  for (const tint of MUSIC_MONO_TINTS) {
    assert.equal(fieldOf(await story({ musicMode: 'mono', musicTint: tint })), tint);
  }
  // the first tint is the fallback, the same one the picker starts on
  assert.equal(fieldOf(await story({ musicMode: 'mono' })), MUSIC_MONO_TINTS[0]);
  assert.equal(fieldOf(await story({ musicMode: 'mono', musicTint: '#zzzzzz' })), MUSIC_MONO_TINTS[0]);
  // and it is not the accent or the paper: the tint alone fields the sheet
  const mono = fieldOf(await story({ musicMode: 'mono', musicTint: MUSIC_MONO_TINTS[2] }));
  assert.notEqual(mono, THEME.accent_color);
  assert.notEqual(mono, THEME.card_color);
});
