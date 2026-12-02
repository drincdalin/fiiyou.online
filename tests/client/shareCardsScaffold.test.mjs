import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  CARD_W, CARD_H, SAFE_TOP, SAFE_BOT, MARGIN_X, COL_W, CONTENT_END,
  IMPRINT_TICK, IMPRINT_RULE, IMPRINT_HAIRLINE, IMPRINT_LINE, IMPRINT_BASELINE, IMPRINT_HANDLE_X, IMPRINT_URL_RIGHT,
  TYPE_SCALE, NEUTRAL, paletteFor, accentFor, drawImprint, drawTexture, wrapLines, ellipsize, SCREEN,
} from '../../src/ui/shareCards/scaffold.js';

/* The share-card scaffold (docs/SHARE_CARDS.md §0-§5, §6.0, §7, §8). These tests pin the
   numbers and the two guarantees that break silently: every text pair is readable, and the
   texture is the same picture on every render. No canvas and no DOM: the drawing helpers take
   a recording 2D-context stub, so they are checked by the operations they emit. */

/* WCAG 2.2 relative luminance, written out here on purpose: the card palette must be judged
   by the standard, not by the module's own copy of the same maths. */
const luminance = (h) => {
  const n = parseInt(h.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} is not within ${d} of ${b}`);
const isHex = (s) => /^#[0-9a-f]{6}$/i.test(String(s));
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/* A recording 2D context: every drawing call lands in `ops` with the state it was made in. */
function makeCtx(widthOf = (s) => Array.from(String(s)).length * 10) {
  const state = { fillStyle: '#000000', font: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1, letterSpacing: '0px' };
  const ops = [];
  const g = {
    ops, state,
    save() { ops.push(['save']); },
    restore() { ops.push(['restore']); },
    beginPath() { ops.push(['beginPath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); },
    arc(x, y, r) { ops.push(['arc', x, y, r, state.globalAlpha, state.fillStyle]); },
    fill() { ops.push(['fill']); },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, state.fillStyle]); },
    fillText(t, x, y) { ops.push(['fillText', String(t), x, y, state.fillStyle, state.textAlign, state.font]); },
    measureText(s) { return { width: widthOf(s) }; },
  };
  for (const k of Object.keys(state)) Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  return g;
}

const THEMES = {
  default: {},
  mono: { card_color: '#111111', text_color: '#f2f2f2', accent_color: '#ffffff' },
  paper: { card_color: '#ffffff', text_color: '#1a1a1a', accent_color: '#b3121b' },      // §9.1: light paper
  sunset: { card_color: '#241a14', text_color: '#f7efe6', accent_color: '#ff7a3d' },     // mid-luminance accent risk
  terminal: { card_color: '#08120b', text_color: '#d7ffe4', accent_color: '#39ff88' },   // high-luminance accent risk
  hostile: { card_color: '#7f7f7f', text_color: '#808080', accent_color: '#7e7e7e' },    // everything too close together
  broken: { card_color: 'not-a-colour', text_color: '', accent_color: 'hotpink' },
};

test('scaffold: the sheet and the safe area are the spec numbers', () => {
  assert.deepEqual([CARD_W, CARD_H, SAFE_TOP, SAFE_BOT], [1080, 1920, 190, 1730]);
  assert.deepEqual([MARGIN_X, COL_W, CONTENT_END], [96, 888, 1504]);
  assert.equal(MARGIN_X + COL_W, 984);                       // the type column's right edge
});

test('imprint: the geometry from §2, exact to the pixel', () => {
  assert.deepEqual({ ...IMPRINT_TICK }, { x: 96, y: 1600, w: 6, h: 30 });
  assert.deepEqual({ ...IMPRINT_RULE }, { x: 96, y: 1630, w: 888, h: 6 });
  assert.deepEqual({ ...IMPRINT_HAIRLINE }, { x: 96, y: 1640, w: 888, h: 2 });
  assert.deepEqual({ ...IMPRINT_LINE }, { x: 96, y: 1660, w: 888, h: 52 });
  assert.deepEqual([IMPRINT_BASELINE, IMPRINT_HANDLE_X, IMPRINT_URL_RIGHT], [1704, 96, 984]);
});

test('imprint: every mark is on the margin, inside the bands and 60px off the edge', () => {
  const boxes = { tick: IMPRINT_TICK, rule: IMPRINT_RULE, hairline: IMPRINT_HAIRLINE, line: IMPRINT_LINE };
  for (const [name, r] of Object.entries(boxes)) {
    assert.ok(r.x >= MARGIN_X && r.x + r.w <= IMPRINT_URL_RIGHT, `${name} leaves the column`);
    assert.ok(r.y >= SAFE_TOP, `${name} enters the top band`);
    assert.ok(r.y + r.h <= SAFE_BOT, `${name} enters the bottom band`);
    assert.ok(r.y + r.h <= 1712, `${name} runs past the imprint's 1712 footprint`);
    assert.ok(r.x >= 60 && r.x + r.w <= CARD_W - 60, `${name} breaks the 60px edge rule`);
  }
  // The tick is flush on the rule's left end and shares its weight; the right end has no tick.
  assert.equal(IMPRINT_TICK.y + IMPRINT_TICK.h, IMPRINT_RULE.y);
  assert.equal(IMPRINT_TICK.x, IMPRINT_RULE.x);
  assert.equal(IMPRINT_TICK.w, IMPRINT_RULE.h);   // "sharing its 6px width": the rule's thickness
  assert.equal(IMPRINT_HAIRLINE.y, IMPRINT_RULE.y + IMPRINT_RULE.h + 4);   // 4px under the rule
  assert.ok(IMPRINT_BASELINE > IMPRINT_LINE.y && IMPRINT_BASELINE < IMPRINT_LINE.y + IMPRINT_LINE.h);
  assert.equal(IMPRINT_LINE.y + IMPRINT_LINE.h, 1712);
  assert.equal(IMPRINT_RULE.y - IMPRINT_TICK.y, 30);                       // the tick's height
});

test('type scale: the sizes, weights, widths, tracking and line boxes of §3.2', () => {
  const expected = {
    D1: [152, 800, 0.86, -0.02, 140, 2],
    D2: [96, 800, 0.86, -0.015, 104, 3],
    D3: [96, 800, 0.86, -0.02, 96, 1],
    T1: [48, 500, 1, 0, 72, 7],
    T2: [40, 500, 1, 0, 56, 2],
    L1: [28, 700, 1, 0.08, 40, 1],
    L2: [24, 500, 1, 0.06, 32, 1],
    N1: [32, 700, 1, 0.04, 40, 1],
  };
  assert.deepEqual(Object.keys(TYPE_SCALE), Object.keys(expected));
  for (const [id, [size, weight, condense, tracking, lh, maxLines]] of Object.entries(expected)) {
    const t = TYPE_SCALE[id];
    assert.deepEqual([t.size, t.weight, t.condense, t.tracking, t.lh, t.maxLines], [size, weight, condense, tracking, lh, maxLines], id);
  }
});

test('palette: every text pair reaches 4.5:1 and the accent 3:1, on every theme', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    const p = paletteFor(theme);
    assert.deepEqual(Object.keys(p).sort(), ['accent', 'ink', 'label', 'mute', 'paper']);
    for (const k of ['ink', 'label', 'mute']) {
      assert.ok(contrast(p[k], p.paper) >= 4.5, `${name}: ${k} ${p[k]} on ${p.paper} is ${contrast(p[k], p.paper).toFixed(2)}:1`);
      assert.ok(isHex(p[k]), `${name}: ${k} is not a hex colour: ${p[k]}`);
    }
    assert.ok(contrast(p.accent, p.paper) >= 3, `${name}: accent ${p.accent} on ${p.paper} is ${contrast(p.accent, p.paper).toFixed(2)}:1`);
    assert.ok(isHex(p.accent), `${name}: accent is not a hex colour: ${p.accent}`);
    assert.ok(contrast(p.ink, p.paper) >= contrast(p.label, p.paper), `${name}: the label is not softer than the ink`);
    assert.ok(contrast(p.label, p.paper) >= contrast(p.mute, p.paper), `${name}: the mute is not softer than the label`);
  }
});

test('palette: the defaults are §4.1, and a broken theme still prints', () => {
  const p = paletteFor({});
  assert.equal(p.paper, '#111111');
  assert.equal(p.ink, '#f2f2f2');
  assert.ok(contrast(p.accent, p.paper) >= 3);
  assert.deepEqual(paletteFor(null), p);
  assert.deepEqual(paletteFor(undefined), p);
  assert.deepEqual(paletteFor(THEMES.broken), p);   // all three keys unusable -> the spec's defaults
});

test('palette: the neutral fallback pair is the one the codebase already names', () => {
  assert.deepEqual({ ...NEUTRAL }, { paper: '#0e0e10', ink: '#f5f3ee' });
  near(contrast(NEUTRAL.paper, NEUTRAL.ink), 17.4, 0.1);   // §4.4 says 16.7:1; the measured value is 17.4:1
});

test('palette: an accent that cannot reach 3:1 is dropped, never forced', () => {
  // accentFor is the §4.4 stage-2 gate on its own: with no contrast to be had it returns null,
  // and paletteFor draws the Imprint's mark in INK2 (label) instead. (paletteFor cannot reach this
  // branch itself: its ink is always >= 4.5:1 and the accent is nudged toward that ink.)
  assert.equal(accentFor('#808080', '#808080', '#808080'), null);
  assert.equal(accentFor('#ffffff', '#ffffff', '#ffffff'), null);
  assert.equal(accentFor('not-a-colour', '#111111', '#b3121b'), null);

  const good = accentFor('#111111', '#f2f2f2', '#ff7a3d');
  assert.ok(isHex(good) && contrast(good, '#111111') >= 3);
  assert.equal(good, '#ff7a3d');                       // already readable: left exactly as the person set it

  for (const theme of Object.values(THEMES)) {
    const p = paletteFor(theme);
    assert.ok(contrast(p.accent, p.paper) >= 3, `${p.accent} on ${p.paper}`);
  }
});

test('texture: the drawn op list is identical for the same seed, and is a 12px lattice', () => {
  const a = makeCtx(), b = makeCtx();
  drawTexture(a, { seed: 0x5eed5, kind: 'screen', ink: '#f2f2f2' });
  drawTexture(b, { seed: 0x5eed5, kind: 'screen', ink: '#f2f2f2' });
  const hash = (ops) => createHash('sha1').update(JSON.stringify(ops)).digest('hex');
  assert.equal(hash(a.ops), hash(b.ops), 'the same seed drew two different screens');

  const arcs = a.ops.filter((o) => o[0] === 'arc');
  assert.equal(arcs.length, (CARD_W / SCREEN.pitch) * (CARD_H / SCREEN.pitch));   // 90 * 160 = 14,400
  assert.deepEqual(arcs[0].slice(1, 4), [0, 0, SCREEN.radius]);                    // the lattice starts at 0,0
  assert.deepEqual(arcs[1].slice(1, 2), [SCREEN.pitch]);                           // one pitch along x
  for (const arc of arcs) {
    assert.equal(arc[3], 1.5);                                                     // constant radius
    assert.equal(arc[4], 0.045);                                                   // ink at 4.5%
    assert.equal(arc[5], '#f2f2f2');
  }
  assert.equal(SCREEN.pitch, 12);
  assert.equal(a.ops.filter((o) => o[0] === 'fill').length, 1);                    // one path, one fill
});

test('texture: only the two permitted densities, and nothing to draw without an ink', () => {
  const doubled = makeCtx();
  drawTexture(doubled, { kind: 'screen-double', ink: '#f2f2f2' });
  assert.ok(doubled.ops.filter((o) => o[0] === 'arc').every((o) => o[4] === 0.09));   // the doubled plate

  const snapped = makeCtx();
  drawTexture(snapped, { kind: 'screen', opacity: 0.08, ink: '#f2f2f2' });
  assert.ok(snapped.ops.filter((o) => o[0] === 'arc').every((o) => o[4] === 0.09));   // 8% snaps to 9%...

  const low = makeCtx();
  drawTexture(low, { kind: 'screen', opacity: 0.02, ink: '#f2f2f2' });
  assert.ok(low.ops.filter((o) => o[0] === 'arc').every((o) => o[4] === 0.045));      // ...2% to 4.5%

  const blank = makeCtx();
  blank.fillStyle = 'rgba(0,0,0,0.5)';
  drawTexture(blank, { kind: 'screen' });
  assert.equal(blank.ops.length, 0);                                                  // no ink, no screen
});

test('imprint: the accent marks only the tick and the rule, text sits on 1704', () => {
  const p = paletteFor(THEMES.terminal);
  assert.notEqual(p.accent, p.label);                    // this theme keeps its accent
  const g = makeCtx();
  drawImprint(g, { handle: '@dalin', url: 'app.fiiyou.online/dalin', accent: p.accent, ink: p });

  const rects = g.ops.filter((o) => o[0] === 'fillRect');
  assert.deepEqual(rects.map((r) => r.slice(1, 5)), [
    [96, 1600, 6, 30], [96, 1630, 888, 6], [96, 1640, 888, 2],   // tick, rule, hairline
  ]);
  const [tick, rule, hairline] = rects;
  assert.equal(tick[5], p.accent);
  assert.equal(rule[5], p.accent);
  assert.equal(hairline[5], p.label);

  const texts = g.ops.filter((o) => o[0] === 'fillText');
  assert.deepEqual(texts.map((t) => t[1]), ['@dalin', 'app.fiiyou.online/dalin']);
  assert.deepEqual([texts[0][2], texts[0][3], texts[0][5]], [IMPRINT_HANDLE_X, IMPRINT_BASELINE, 'left']);
  assert.deepEqual([texts[1][2], texts[1][3], texts[1][5]], [IMPRINT_URL_RIGHT, IMPRINT_BASELINE, 'right']);
  assert.equal(texts[0][4], p.label);
  assert.equal(texts[1][4], p.mute);

  const palette = new Set(Object.values(p));
  for (const op of g.ops) {
    if (op[0] === 'fillRect') assert.ok(palette.has(op[5]), `literal colour in the Imprint: ${op[5]}`);
    if (op[0] === 'fillText') assert.ok(palette.has(op[4]), `literal colour in the Imprint: ${op[4]}`);
  }
});

test('imprint: a dropped accent prints the mark in INK2, with no second colour', () => {
  const p = paletteFor({ card_color: '#111111', text_color: '#f2f2f2', accent_color: '#ffffff' });
  const g = makeCtx();
  drawImprint(g, { handle: '@dalin', url: 'app.fiiyou.online/dalin', accent: undefined, ink: p });
  const rects = g.ops.filter((o) => o[0] === 'fillRect');
  assert.equal(rects[0][5], p.label);
  assert.equal(rects[1][5], p.label);
});

test('wrapLines: fixed line count, ellipsized last line, whole words before glyphs', () => {
  const g = makeCtx();                                   // 10px per code point
  assert.deepEqual(wrapLines(g, 'one two three four five six', 50, 2), ['one', 'two…']);
  assert.deepEqual(wrapLines(g, 'one two three', 50, 0), []);
  assert.deepEqual(wrapLines(g, '', 50, 3), []);

  // An unbreakable run breaks inside the run, at the widest whole character that fits.
  const run = wrapLines(g, 'aaaaaaaaaaaa', 30, 2);
  assert.equal(run.length, 2);
  for (const line of run) assert.ok(g.measureText(line).width <= 30 && Array.from(line).length <= 3, line);
  assert.ok(run[1].endsWith('…'));

  // Every emitted line fits the column, and no code point is split.
  const long = 'The quick brown fox jumps over the lazy dog and keeps on running past the margin';
  for (const line of wrapLines(g, long, 70, 3)) {
    assert.ok(g.measureText(line).width <= 70, line);
    assert.ok(!loneSurrogate.test(line), `split a character: ${line}`);
  }
});

test('ellipsize: fits untouched, shortens whole characters, never overhangs', () => {
  const g = makeCtx();
  assert.equal(ellipsize(g, 'short', 100), 'short');
  const cut = ellipsize(g, 'a much longer line than the column', 60);
  assert.ok(cut.endsWith('…') && g.measureText(cut).width <= 60, cut);
  assert.equal(ellipsize(g, '😀😀😀', 25), '😀…');       // astral glyphs drop whole
  assert.ok(!loneSurrogate.test(ellipsize(g, '😀😀😀😀😀', 12)));
  assert.equal(ellipsize(g, 'anything', 5), '');         // not even the ellipsis fits
});

test('banned list: no gradient, blur, shadow, randomness or alpha text in the module', () => {
  const src = readFileSync(new URL('../../src/ui/shareCards/scaffold.js', import.meta.url), 'utf8');
  for (const banned of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'shadowBlur', 'ctx.filter', 'Math.random', 'rgba(']) {
    assert.ok(!src.includes(banned), `scaffold.js contains ${banned}`);
  }
  assert.ok(!src.includes('document'), 'the scaffold must stay DOM-free');
  assert.ok(!src.includes('fetch('), 'the scaffold must stay offline');
});
