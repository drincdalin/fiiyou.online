import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUSIC_CARD, MUSIC_MARGIN, MUSIC_COL_W, MUSIC_SURFACE, MUSIC_BG, MUSIC_EYEBROW, MUSIC_ICON,
  MUSIC_RECORD, MUSIC_SLEEVE, MUSIC_TITLE, MUSIC_ARTIST, MUSIC_FOOTER, MUSIC_STARS,
  MUSIC_RECORD_INK, MUSIC_SLEEVE_PAPER, MUSIC_NO_ART_PAPER, MUSIC_NO_ART_INK,
  MUSIC_BACKGROUND_MODES, MUSIC_MONO_TINTS, MUSIC_MONO, MUSIC_TEXTURE,
  musicBackground, musicRecipe, musicInk, averageTone, toneColour, gradientAlpha, vignetteColour,
  monoFloor, liftColour,
  onColour, musicPalette, fitMusicTitle, wrapMusic, ellipsizeMusic,
  renderMusicCard,
} from '../../src/ui/shareCards/music.js';
import { renderPromo, PROMO_TEMPLATES, availablePromos } from '../../src/ui/promoImage.js';

/* The MUSIC card ("ON REPEAT"), ported from the owner's lab
   ("gb-music-cards.html", musicCard() and the MU samples). No DOM and no canvas
   package: the card runs against a recording 2D context whose measurer is
   width = code points * size * 0.55, and the lab's numbers are pinned by the
   operations the card emits, in canvas coordinates.

   Path2D does not exist in node, so the icon's glyph is recorded through a stub
   of the same constructor: the card must build it from the interface's path data,
   never from a hand-drawn arc.

   The field is the album cover: the stub draws "pixels" for a cover through
   coverPixels, so the 8x8 sample the card takes is a colour the test chose, and
   filterSupport says whether the context really has ctx.filter, so both the
   blur and its fallback are exercised. */

/* --------------------------------------------------------------- path2d -- */

class PathStub {
  constructor(d) { this.d = d; }
}
globalThis.Path2D = PathStub;

/* ---------------------------------------------------------------- covers -- */

/* What the sampler reads back for a cover: an 8x8 grid of one colour. */
const coverPixels = new WeakMap();
const pixelate = (img, rgb) => { coverPixels.set(img, rgb); return img; };

/* ctx.filter is not everywhere; the card must check it rather than trust it. */
let filterSupport = true;

/* The mono fallback writes its grey copy back on a scratch canvas whose context
   the card keeps to itself, so every putImageData is recorded here as well. */
const writes = [];

/* ------------------------------------------------ the recording context -- */

const sizeOf = (font) => {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(font));
  return m ? parseFloat(m[1]) : 0;
};

const gradient = () => ({ stops: [], addColorStop(pos, colour) { this.stops.push([pos, colour]); } });

function makeCtx() {
  const state = {
    font: '', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
    letterSpacing: '0px', textAlign: 'left', textBaseline: 'alphabetic',
    shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0,
    globalCompositeOperation: 'source-over',
  };
  if (filterSupport) state.filter = 'none';
  const tf = { sx: 1, sy: 1, tx: 0, ty: 0 };
  const stack = [];
  const ops = [];
  let path = [];
  let lastImage = null;
  const X = (x) => tf.tx + tf.sx * x;
  const Y = (y) => tf.ty + tf.sy * y;

  const g = {
    ops,
    save() { stack.push({ state: { ...state }, tf: { ...tf } }); },
    restore() { const p = stack.pop(); if (!p) return; Object.assign(state, p.state); Object.assign(tf, p.tf); },
    translate(x, y) { tf.tx += tf.sx * x; tf.ty += tf.sy * y; },
    scale(sx, sy) { tf.sx *= sx; tf.sy *= sy; },
    rotate(rad) { ops.push({ op: 'rotate', deg: (rad * 180) / Math.PI }); },
    measureText(s) {
      const size = sizeOf(state.font);
      return { width: Array.from(String(s)).length * size * 0.55 };
    },
    fillText(text, x, y) {
      const size = sizeOf(state.font);
      ops.push({
        op: 'text', text: String(text), x: X(x), y: Y(y), size: size * tf.sy,
        fill: state.fillStyle, align: state.textAlign, baseline: state.textBaseline,
        font: state.font, tracking: state.letterSpacing, alpha: state.globalAlpha,
      });
    },
    fillRect(x, y, w, h) { ops.push({ op: 'rect', x: X(x), y: Y(y), w: w * tf.sx, h: h * tf.sy, fill: state.fillStyle, alpha: state.globalAlpha, composite: state.globalCompositeOperation }); },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { const gr = gradient(); gr.args = [x0, y0, r0, x1, y1, r1]; return gr; },
    createLinearGradient(x0, y0, x1, y1) { const gr = gradient(); gr.args = [x0, y0, x1, y1]; return gr; },
    beginPath() { path = []; },
    moveTo() { /* the wedge is pinned by its arc, not its subpath */ },
    lineTo() { /* see moveTo */ },
    closePath() { /* see moveTo */ },
    rect(x, y, w, h) { path.push({ rect: [X(x), Y(y), w * tf.sx, h * tf.sy] }); },
    /* Raw arguments: the sleeve is drawn after a translate and a rotate, and the
       test pins the lab's own numbers (-390, -390, 780, 780), not the result. */
    roundRect(x, y, w, h, r) { path.push({ round: [x, y, w, h, r] }); },
    arc(x, y, r, from, to) { path.push({ arc: [X(x), Y(y), r, from, to] }); },
    fill(target) {
      ops.push({
        op: 'fill', fill: state.fillStyle, alpha: state.globalAlpha, target, tf: { ...tf },
        shadow: { colour: state.shadowColor, blur: state.shadowBlur, offsetY: state.shadowOffsetY },
        arcs: path.filter((p) => p.arc),
        rounds: path.filter((p) => p.round),
      });
      path = [];
    },
    stroke() {
      ops.push({ op: 'stroke', stroke: state.strokeStyle, lineWidth: state.lineWidth, arcs: path.filter((p) => p.arc) });
      path = [];
    },
    clip() { ops.push({ op: 'clip', path: path.slice() }); path = []; },
    drawImage(img, dx, dy, dw, dh) {
      lastImage = img;
      ops.push({ op: 'image', img, x: X(dx), y: Y(dy), w: dw * tf.sx, h: dh * tf.sy, filter: state.filter });
    },
    /* The cover's own pixels, as the 8x8 downsample would have them. */
    getImageData(x, y, w, h) {
      const rgb = (lastImage && coverPixels.get(lastImage)) || [0, 0, 0];
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i += 1) {
        data[i * 4] = rgb[0]; data[i * 4 + 1] = rgb[1]; data[i * 4 + 2] = rgb[2]; data[i * 4 + 3] = 255;
      }
      return { data, width: w, height: h };
    },
    /* The mono fallback writes its grey copy back: record what it wrote. */
    putImageData(image) { const data = Array.from(image.data); ops.push({ op: 'pixels', data }); writes.push(data); },
    clearRect() { /* the card clears the whole canvas before painting it */ },
  };

  for (const k of Object.keys(state)) {
    Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  }
  return g;
}

/* A URL that cannot load is what a broken <img> looks like: onerror, then null. */
globalThis.Image = class {
  constructor() { this.crossOrigin = ''; }
  set src(value) { this._src = value; queueMicrotask(() => this.onerror && this.onerror()); }
  get src() { return this._src; }
};

/* The card calls document.createElement('canvas') and waits on document.fonts; both are
   stubbed so the render itself runs in plain node. Nothing else of the DOM is used. */
globalThis.document = {
  fonts: { ready: Promise.resolve(), load: async () => [] },
  createElement(tag) {
    assert.equal(tag, 'canvas');
    const ctx = makeCtx();
    return { width: 0, height: 0, getContext: (kind) => (kind === '2d' ? ctx : null), ctx };
  },
};

/* ------------------------------------------------------------- fixtures -- */

/* The lab's MU list, verbatim: a real cover, a very long title on the generic
   plate, and a plain track with no artwork at all. */
const KAZ = { user: 'kaz1ss0dakan', theme: { paper: '#101010', accent: '#b6ff2e' }, title: 'Prince †', artist: 'DEFTONES:)' };
const IOANA = { user: 'ioana', theme: { paper: '#f1ebdf', accent: '#2a4bff' }, title: 'A very long track title that keeps going and going', artist: 'Some Artist Name', generic: true };
const TEO = { user: 'teo', theme: { paper: '#f1ebdf', accent: '#e0262f' }, title: 'Track title', artist: 'Artist name' };

const COVER = pixelate({ width: 1200, height: 1200 }, [180, 40, 40]);   // a red sleeve
const STICKER = { width: 480, height: 240 };

/** `person` is one MU entry: it carries the track *and* the owner's colours. */
async function draw({ track = {}, person = TEO, stars = null } = {}) {
  const canvas = await renderMusicCard({
    track,
    owner: { user: person.user, theme: person.theme },
    stars,
  });
  assert.deepEqual([canvas.width, canvas.height], [MUSIC_CARD.w, MUSIC_CARD.h]);
  return canvas.ctx.ops;
}

const texts = (ops) => ops.filter((o) => o.op === 'text');
const fills = (ops) => ops.filter((o) => o.op === 'fill');
const withRound = (ops) => fills(ops).filter((o) => o.rounds.length);
const roundOf = (op) => op.rounds[0].round;
const arcOf = (op) => op.arcs[0].arc;
const isSleeve = (round) => round[2] === MUSIC_SLEEVE.size && round[3] === MUSIC_SLEEVE.size;
const speck = (ops) => ops.filter((o) => o.op === 'rect' && o.w === MUSIC_SLEEVE.speckle.size && o.h === MUSIC_SLEEVE.speckle.size);
const grain = (ops, colour) => speck(ops).filter((o) => o.fill === colour);

/** The cover drawn into the sleeve's 736 window: the one image inside it. */
const sleeveImage = (ops) => ops.find((o) => o.op === 'image'
  && Math.abs(o.w - 736) < 1e-9 && Math.abs(o.h - 736) < 1e-9);

/** The cover washed over the whole sheet: the image that is wider than the sheet. */
const washImage = (ops) => ops.find((o) => o.op === 'image' && o.w > MUSIC_CARD.w);

/** Teo's cover tone, the colour the card should take its field from. */
const TONE = toneColour([180, 40, 40]);

/** A hex read the way onColour() reads it (relative luminance), and as bytes. */
const lumOf = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => { const x = (c & 255) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(n >> 16) + 0.7152 * f(n >> 8) + 0.0722 * f(n);
};
const rgbOf = (hex) => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/* -------------------------------------------------------------- the grid -- */

test('geometry: the lab’s numbers, to the pixel', () => {
  assert.deepEqual({ ...MUSIC_CARD }, { w: 1080, h: 1920 });
  assert.deepEqual([MUSIC_MARGIN, MUSIC_COL_W], [96, 888]);
  assert.deepEqual({ ...MUSIC_SURFACE }, { cx: 540, cy: 900, r0: 200, r1: 1250 });
  assert.deepEqual(MUSIC_BG.gradient.map((s) => [...s]), [[0, 0.5], [0.34, 0.44], [0.66, 0.68], [1, 0.93]]);
  assert.deepEqual([MUSIC_BG.blur, MUSIC_BG.downscale, MUSIC_BG.grid], [60, 60, 8]);
  assert.deepEqual([MUSIC_EYEBROW.size, MUSIC_EYEBROW.weight, MUSIC_EYEBROW.tracking, MUSIC_EYEBROW.baseline, MUSIC_EYEBROW.alpha],
    [38, 800, 5, 262, 0.85]);
  assert.equal(MUSIC_EYEBROW.text, 'ON REPEAT');

  assert.deepEqual([MUSIC_RECORD.cx, MUSIC_RECORD.cy, MUSIC_RECORD.r], [705, 790, 345]);
  assert.deepEqual([MUSIC_RECORD.label, MUSIC_RECORD.hole], [108, 13]);
  assert.deepEqual([MUSIC_RECORD.grooveFrom, MUSIC_RECORD.grooveTo, MUSIC_RECORD.grooveStep], [135, 336, 11]);
  assert.deepEqual({ ...MUSIC_RECORD.wedge }, { r: 342, from: -1.2, to: -0.7 });
  assert.deepEqual([MUSIC_RECORD.speckle.count, MUSIC_RECORD.speckle.seed], [900, 23]);

  assert.deepEqual([MUSIC_SLEEVE.cx, MUSIC_SLEEVE.y, MUSIC_SLEEVE.size], [96 + 390, 810, 780]);
  assert.deepEqual([MUSIC_SLEEVE.inset, MUSIC_SLEEVE.angle, MUSIC_SLEEVE.radius], [22, -3, 6]);
  assert.deepEqual([MUSIC_SLEEVE.speckle.count, MUSIC_SLEEVE.speckle.seed], [800, 11]);

  assert.deepEqual([...MUSIC_TITLE.ladder], [128, 112, 96]);
  assert.deepEqual([MUSIC_TITLE.min, MUSIC_TITLE.maxLines, MUSIC_TITLE.lh, MUSIC_TITLE.tracking, MUSIC_TITLE.baseline],
    [84, 2, 1.05, -2, 1375]);
  assert.deepEqual([MUSIC_ARTIST.size, MUSIC_ARTIST.weight, MUSIC_ARTIST.alpha, MUSIC_ARTIST.gap], [52, 500, 0.8, 80]);

  assert.deepEqual([MUSIC_FOOTER.x, MUSIC_FOOTER.baseline, MUSIC_FOOTER.size, MUSIC_FOOTER.alpha], [540, 1700, 32, 0.8]);
  assert.deepEqual([MUSIC_STARS.x, MUSIC_STARS.y, MUSIC_STARS.w], [800, 60, 240]);

  assert.equal(MUSIC_RECORD_INK, '#0c0c0e');
  assert.equal(MUSIC_SLEEVE_PAPER, '#f4f0e6');
  assert.deepEqual([MUSIC_NO_ART_PAPER, MUSIC_NO_ART_INK], ['#e8e2d4', '#22262e']);
});

test('icon: Phosphor’s VinylRecord, in its own 256-unit box, 40px, next to ON REPEAT', () => {
  assert.equal(MUSIC_ICON.name, 'VinylRecord');
  assert.equal(MUSIC_ICON.weight, 'regular');
  assert.deepEqual([MUSIC_ICON.viewBox, MUSIC_ICON.size, MUSIC_ICON.gap, MUSIC_ICON.cy], [256, 40, 24, 250]);
  // The path is the icon's own: the outer disc (M128,24 A104,104 ... 232,128) and six closed subpaths.
  assert.match(MUSIC_ICON.path, /^M128,24A104,104,0,1,0,232,128/);
  assert.equal((MUSIC_ICON.path.match(/z/gi) || []).length, 6);
  assert.ok(MUSIC_ICON.path.endsWith('112,128Z'), MUSIC_ICON.path.slice(-20));
});

/* ---------------------------------------------------------------- colour -- */

test('colour: the field is never the accent — the cover’s tone, or the paper', () => {
  // No cover: the person's paper, whatever the accent is.
  for (const accent of ['#b6ff2e', '#2a4bff', '#e0262f', '#f2f2f2', '#ffffff', '#000000']) {
    assert.equal(musicBackground({ accent, paper: '#f1ebdf' }), '#f1ebdf', `${accent} fielded the sheet`);
  }
  assert.equal(musicBackground({ accent: '#b6ff2e', paper: '#101010' }), '#101010');
  // A cover: its own tone, and the accent does not get a say.
  assert.equal(musicBackground({ accent: '#b6ff2e', paper: '#101010' }, '#e71e1e'), '#e71e1e');
  // Unusable input still leaves a field.
  assert.equal(musicBackground({}, null), '#141414');
  assert.equal(musicBackground({ paper: 'hotpink' }), '#141414');
});

test('colour: the cover’s tone is an 8x8 mean, kept in a readable band', () => {
  assert.equal(averageTone(null), null);
  assert.equal(averageTone(new Uint8ClampedArray(0)), null);
  // one flat colour: the mean is that colour
  const flat = new Uint8ClampedArray([180, 40, 40, 255, 180, 40, 40, 255]);
  assert.deepEqual(averageTone(flat), [180, 40, 40]);
  // transparent samples carry no colour
  assert.deepEqual(averageTone(new Uint8ClampedArray([0, 0, 0, 0, 10, 20, 30, 255])), [10, 20, 30]);
  assert.equal(averageTone(new Uint8ClampedArray([0, 0, 0, 0])), null);

  // the mean of a black cover is still a tone you can see, not black
  const black = toneColour([0, 0, 0]);
  assert.notEqual(black, '#000000');
  assert.ok(/^#[0-9a-f]{6}$/.test(black), black);
  // every tone stays between the two luminances, whatever the cover is
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const f = (c) => { const x = (c & 255) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(n >> 16) + 0.7152 * f(n >> 8) + 0.0722 * f(n);
  };
  for (const rgb of [[0, 0, 0], [255, 255, 255], [180, 40, 40], [20, 30, 90], [240, 230, 210], [128, 128, 128]]) {
    const l = lum(toneColour(rgb));
    assert.ok(l >= MUSIC_BG.tone.min - 0.005 && l <= MUSIC_BG.tone.max + 0.005, `${rgb} -> ${toneColour(rgb)} at ${l}`);
  }
  // a red sleeve stays red
  const red = toneColour([180, 40, 40]);
  const r = parseInt(red.slice(1, 3), 16), g = parseInt(red.slice(3, 5), 16), b = parseInt(red.slice(5, 7), 16);
  assert.ok(r > g && r > b, `${red} is not red`);
});

test('colour: the ink is the field as the gradient leaves it, under the words', () => {
  // the gradient down the sheet: brighter at the top, near-black at the bottom
  assert.deepEqual([gradientAlpha(0), gradientAlpha(1)], [0.5, 0.93]);
  assert.ok(gradientAlpha(MUSIC_TITLE.baseline / MUSIC_CARD.h) > gradientAlpha(0));
  assert.equal(gradientAlpha(2), 0.93, 'past the bottom the last stop holds');
  assert.equal(gradientAlpha(-1), 0.5, 'above the top the first stop holds');

  // the sheet this makes is dark under the words, so the words are white — from
  // the lab's own on(), on any field a person can have
  for (const base of ['#f1ebdf', '#101010', '#ffffff', toneColour([180, 40, 40])]) {
    assert.equal(musicInk(base), '#ffffff', `${base} wanted dark ink`);
  }
});

test('colour: onColour keeps the lab’s 0.4 rule', () => {
  assert.equal(onColour('#101010'), '#ffffff');
  assert.equal(onColour('#2a4bff'), '#ffffff');
  assert.equal(onColour('#e0262f'), '#ffffff');
  assert.equal(onColour('#f1ebdf'), '#111111');
  assert.equal(onColour('#b6ff2e'), '#111111');
});

test('colour: the theme is { paper, accent }, raw, with the house defaults when unusable', () => {
  assert.deepEqual(musicPalette(KAZ.theme), { accent: '#b6ff2e', paper: '#101010' });
  assert.deepEqual(musicPalette({ accent: 'hotpink', paper: '' }), { accent: '#c8141f', paper: '#141414' });
  assert.deepEqual(musicPalette({}), { accent: '#c8141f', paper: '#141414' });
  assert.deepEqual(musicPalette(), { accent: '#c8141f', paper: '#141414' });
});

/* -------------------------------------------------------------- the type -- */

/* A stub measurer that reads whatever font the card has just set, so the
   ladder is exercised at each step's real size. */
const stub = () => ({ font: '', measureText(s) { return { width: Array.from(String(s)).length * sizeOf(this.font) * 0.55 }; } });

test('title: 128 while it fits, then 112, then 96', () => {
  // 888 / (0.55 * size) code points fit: 12 at 128, 14 at 112, 16 at 96.
  assert.equal(fitMusicTitle(stub(), 'Prince †').size, 128);
  assert.equal(fitMusicTitle(stub(), 'a'.repeat(12)).size, 128);
  assert.equal(fitMusicTitle(stub(), 'a'.repeat(13)).size, 112);
  assert.equal(fitMusicTitle(stub(), 'a'.repeat(15)).size, 96);
  assert.equal(fitMusicTitle(stub(), 'a'.repeat(17)).size, MUSIC_TITLE.min);
});

test('title: past 96 the ladder stops at 84 and wraps to two lines, ellipsized', () => {
  const g = stub();
  const fit = fitMusicTitle(g, IOANA.title);
  assert.equal(fit.size, 84);
  assert.deepEqual(fit.lines, ['A very long track', 'title that keeps…']);
  assert.equal(g.font, '800 84px "Ubuntu Sans",system-ui,sans-serif');
  for (const line of fit.lines) assert.ok(g.measureText(line).width <= MUSIC_COL_W, `"${line}" is too wide`);
});

test('title: a title short enough for one line is never wrapped', () => {
  assert.deepEqual(fitMusicTitle(stub(), 'Track title'), { size: 128, lines: ['Track title'] });
  // An empty title still holds a line, so the artist keeps its own baseline.
  assert.deepEqual(fitMusicTitle(stub(), ''), { size: 128, lines: [''] });
});

test('wrap: the lab’s word fill, trimming whole code points on the last line', () => {
  const g = { font: '', measureText: (s) => ({ width: Array.from(String(s)).length * 10 }) };
  // Ten code points to the line: "world this" does not fit with its ellipsis,
  // so the lab drops the whole word before it cuts a character.
  assert.deepEqual(wrapMusic(g, 'hello world this is a long line of text', 100, 2), ['hello', 'world…']);
  for (const line of wrapMusic(g, 'hello world this is a long line of text', 100, 2)) {
    assert.ok(g.measureText(line).width <= 100, `too wide: ${line}`);
  }
  assert.deepEqual(wrapMusic(g, 'anything', 100, 0), []);
});

test('artist: ellipsized on whole code points, never through a glyph', () => {
  const g = stub();
  g.font = `500 ${MUSIC_ARTIST.size}px x`;
  assert.equal(ellipsizeMusic(g, 'Some Artist Name', MUSIC_COL_W), 'Some Artist Name');
  // 30 code points plus the ellipsis is the most that fits at 52px.
  assert.equal(ellipsizeMusic(g, 'A'.repeat(40), MUSIC_COL_W), `${'A'.repeat(30)}…`);

  const emoji = ellipsizeMusic(g, '🎵'.repeat(40), MUSIC_COL_W);
  assert.ok(emoji.endsWith('…'));
  assert.equal(Array.from(emoji).length, 31);
  assert.equal(emoji.slice(0, -1), '🎵'.repeat(30), 'a lone surrogate was left behind');
  assert.ok(g.measureText(emoji).width <= MUSIC_COL_W);
});

test('artist: a name that fits is printed whole, at 80%', async () => {
  const ops = await draw({ track: TEO });
  const artist = texts(ops).find((t) => t.text === 'Artist name');
  assert.deepEqual([artist.size, artist.alpha, artist.fill, artist.y],
    [52, 0.8, musicInk(musicBackground(TEO.theme)), 1375 + 80]);
});

/* ------------------------------------------------------------- the sheet -- */

test('render: the paper field, its tonal gradient and vignette, then the sleeve at -3 degrees', async () => {
  const ops = await draw({ track: TEO });               // Teo has no cover: the paper fields the sheet

  // 1. the flat base is the person's paper, never the accent
  assert.deepEqual([ops[0].op, ops[0].x, ops[0].y, ops[0].w, ops[0].h, ops[0].fill],
    ['rect', 0, 0, 1080, 1920, TEO.theme.paper]);
  assert.notEqual(ops[0].fill, TEO.theme.accent);

  // 2. the tonal gradient down the sheet: brighter at the top, near-black at the bottom
  const tonal = ops.filter((o) => o.op === 'rect')[1];
  assert.deepEqual([tonal.x, tonal.y, tonal.w, tonal.h], [0, 0, 1080, 1920]);
  assert.deepEqual(tonal.fill.args, [0, 0, 0, 1920]);
  assert.deepEqual(tonal.fill.stops, MUSIC_BG.gradient.map(([at, a]) => [at, `rgba(0,0,0,${a})`]));
  assert.ok(MUSIC_BG.gradient[3][1] > MUSIC_BG.gradient[0][1], 'the bottom is not darker than the top');

  // 3. the soft vignette, black without a cover to tint it
  const vignette = ops.filter((o) => o.op === 'rect')[2];
  assert.deepEqual(vignette.fill.args, [540, 900, 200, 540, 900, 1250]);
  assert.deepEqual(vignette.fill.stops.map((s) => s[1]), ['rgba(0,0,0,0)', 'rgba(0,0,0,0.16)', 'rgba(0,0,0,0.46)']);

  const rotations = ops.filter((o) => o.op === 'rotate').map((o) => o.deg);
  assert.equal(rotations.length, 1);
  assert.ok(Math.abs(rotations[0] + 3) < 1e-9, `the sleeve is ${rotations[0]}°`);

  const sleeve = withRound(ops).filter((o) => isSleeve(roundOf(o)));
  assert.equal(sleeve.length, 2);                       // the lab fills the sleeve twice, once per shadow pass
  for (const op of sleeve) assert.deepEqual(roundOf(op), [-390, -390, 780, 780, 6]);
  assert.deepEqual([sleeve[0].fill, sleeve[0].shadow], [MUSIC_SLEEVE_PAPER, { colour: 'rgba(0,0,0,.34)', blur: 70, offsetY: 34 }]);
  assert.deepEqual([sleeve[1].fill, sleeve[1].shadow], [MUSIC_SLEEVE_PAPER, { colour: 'rgba(0,0,0,.42)', blur: 10, offsetY: 5 }]);
});

test('background: the cover’s tone fields the sheet, never the accent', async () => {
  const ops = await draw({ track: { ...TEO, cover: COVER }, person: TEO });
  assert.equal(ops[0].fill, TONE);
  assert.notEqual(ops[0].fill, TEO.theme.accent);
  assert.notEqual(ops[0].fill, TEO.theme.paper);

  // the flat base still covers the whole sheet
  assert.deepEqual([ops[0].x, ops[0].y, ops[0].w, ops[0].h], [0, 0, 1080, 1920]);

  // the record's label is the record's colour too, not the owner's accent
  const label = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === MUSIC_RECORD.label);
  assert.equal(label.fill, TONE);
  assert.notEqual(label.fill, TEO.theme.accent);

  // the vignette carries the same tone, taken dark so it still darkens the corners
  const rgb = vignetteColour(TONE).join(',');
  const vignette = ops.filter((o) => o.op === 'rect')[2];
  assert.deepEqual(vignette.fill.stops.map((s) => s[1]),
    [`rgba(${rgb},0)`, `rgba(${rgb},0.16)`, `rgba(${rgb},0.46)`]);
  assert.ok(vignetteColour(TONE).reduce((a, b) => a + b, 0) < 3 * 128, 'the vignette is lighter than the sheet');
});

test('background: the cover is washed over the whole sheet, blurred in one pass where ctx.filter exists', async () => {
  filterSupport = true;
  try {
    const ops = await draw({ track: { ...TEO, cover: COVER }, person: TEO });
    const washOp = washImage(ops);
    assert.ok(washOp, 'the cover is not washed over the sheet');
    assert.equal(washOp.img, COVER);
    assert.equal(washOp.filter, `blur(${MUSIC_BG.blur}px)`);
    // past the edges by the blur's own reach, so the wash does not fade at the border
    const pad = MUSIC_BG.blur;
    assert.ok(washOp.x <= -pad && washOp.y <= -pad, `the wash starts at ${washOp.x}, ${washOp.y}`);
    assert.ok(washOp.x + washOp.w >= MUSIC_CARD.w + pad, 'the wash does not bleed past the right edge');
    assert.ok(washOp.y + washOp.h >= MUSIC_CARD.h + pad, 'the wash does not bleed past the bottom edge');

    // the sleeve is still drawn over the wash, at the lab's numbers
    const sleeve = sleeveImage(ops);
    assert.equal(sleeve.img, COVER);
    const disc = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === MUSIC_RECORD.r);
    assert.deepEqual([arcOf(disc)[0], arcOf(disc)[1]], [MUSIC_RECORD.cx, MUSIC_RECORD.cy]);
  } finally { filterSupport = true; }
});

test('background: a context without ctx.filter gets the same wash, shrunk and smoothed back up', async () => {
  filterSupport = false;
  try {
    const ops = await draw({ track: { ...TEO, cover: COVER }, person: TEO });
    const washOp = washImage(ops);
    assert.ok(washOp, 'the fallback wash is not drawn');
    assert.notEqual(washOp.img, COVER, 'the fallback drew the cover straight to the sheet');
    // the scratch canvas is the sheet at 1/downscale
    assert.deepEqual([washOp.img.width, washOp.img.height],
      [MUSIC_CARD.w / MUSIC_BG.downscale, MUSIC_CARD.h / MUSIC_BG.downscale]);
    assert.ok(ops.every((o) => o.filter === undefined), 'a blur was set on a context that has none');
    // and the card is still the card
    assert.equal(texts(ops).find((t) => t.text === TEO.title).size, 128);
    assert.equal(sleeveImage(ops).img, COVER);
    assert.equal(ops[0].fill, TONE);
  } finally { filterSupport = true; }
});

test('render: the record at (705, 790), radius 345, with its grooves, wedge, label and hole', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });

  const disc = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === MUSIC_RECORD.r);
  assert.ok(disc, 'the record is not drawn');
  assert.deepEqual([arcOf(disc)[0], arcOf(disc)[1], arcOf(disc)[2]], [705, 790, 345]);
  assert.equal(disc.fill, MUSIC_RECORD_INK);
  assert.deepEqual(disc.shadow, { colour: 'rgba(0,0,0,.4)', blur: 50, offsetY: 24 });

  const grooves = ops.filter((o) => o.op === 'stroke');
  assert.equal(grooves.length, 19);                     // 135, 146, ... 333: every 11px, all inside 336
  assert.deepEqual(grooves.map((o) => arcOf(o)[2]), Array.from({ length: 19 }, (_, i) => 135 + i * 11));
  for (const groove of grooves) {
    assert.deepEqual([groove.lineWidth, groove.stroke], [2, 'rgba(255,255,255,.055)']);
    assert.deepEqual([arcOf(groove)[0], arcOf(groove)[1]], [705, 790]);
  }

  const wedge = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === 342);
  assert.deepEqual(arcOf(wedge).slice(3), [-1.2, -0.7]);
  assert.equal(wedge.fill, 'rgba(255,255,255,.06)');

  const label = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === 108);
  assert.deepEqual([arcOf(label)[0], arcOf(label)[1], label.fill], [705, 790, KAZ.theme.accent]);

  const hole = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === 13);
  assert.deepEqual([arcOf(hole)[0], arcOf(hole)[1], hole.fill], [705, 790, MUSIC_RECORD_INK]);
});

test('render: the sleeve’s 736 cover window is clipped and cover-cropped', async () => {
  const ops = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });

  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.rect && p.rect[2] === 736));
  assert.ok(clip, 'the cover window is not clipped');
  assert.deepEqual(clip.path[0].rect, [MUSIC_SLEEVE.cx - 368, MUSIC_SLEEVE.y - 368, 736, 736]);

  const image = sleeveImage(ops);
  assert.ok(image, 'the sleeve has no cover in it');
  assert.equal(image.img, COVER);
  assert.ok(image.w >= 736 && image.h >= 736, `${image.w} x ${image.h} does not cover the window`);
  assert.ok(Math.abs(image.x + image.w / 2 - MUSIC_SLEEVE.cx) < 1e-9, 'the crop is not centred across the sleeve');
  assert.ok(Math.abs(image.y + image.h / 2 - MUSIC_SLEEVE.y) < 1e-9, 'the crop is not centred down the sleeve');

  assert.equal(grain(ops, MUSIC_SLEEVE.speckle.colour).length, MUSIC_SLEEVE.speckle.count);
  assert.equal(texts(ops).filter((t) => t.text === 'NO ARTWORK').length, 0);
});

test('render: no cover prints the lab’s NO ARTWORK plate, over the person’s paper', async () => {
  const ops = await draw({ track: TEO });                // Teo has no cover and no generic flag
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.equal(ops[0].fill, TEO.theme.paper);            // paper, never the accent

  const plate = ops.find((o) => o.op === 'rect' && o.w === 736 && o.h === 736);
  assert.deepEqual([plate.x, plate.y, plate.fill], [MUSIC_SLEEVE.cx - 368, MUSIC_SLEEVE.y - 368, MUSIC_NO_ART_PAPER]);

  const words = texts(ops).find((t) => t.text === 'NO ARTWORK');
  assert.deepEqual([words.size, words.x, words.y, words.align, words.fill, words.alpha, words.tracking],
    [40, MUSIC_SLEEVE.cx, MUSIC_SLEEVE.y + 14, 'center', MUSIC_NO_ART_INK, 0.5, '5px']);
});

test('render: a cover that fails to load falls back to NO ARTWORK, never a broken image', async () => {
  // A zero-sized bitmap is what a broken <img> looks like to asImage().
  const blank = await draw({ track: { ...KAZ, cover: { width: 0, height: 0 } }, person: KAZ });
  assert.equal(blank.filter((o) => o.op === 'image').length, 0);
  assert.equal(texts(blank).filter((t) => t.text === 'NO ARTWORK').length, 1);

  // A URL that errors goes through the same door, and the card still prints.
  const ops = await draw({ track: { ...KAZ, cover: 'https://example.invalid/cover.jpg' }, person: KAZ });
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.equal(texts(ops).filter((t) => t.text === 'NO ARTWORK').length, 1);
  assert.equal(texts(ops).filter((t) => t.text === KAZ.title).length, 1);
});

test('render: the generic flag prints the lab’s gradient art when there is no cover', async () => {
  const ops = await draw({ track: IOANA, person: IOANA });
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.equal(texts(ops).filter((t) => t.text === 'NO ARTWORK').length, 0);

  const art = ops.find((o) => o.op === 'rect' && o.fill && o.fill.stops && o.fill.stops[0][1] === '#f2b134');
  assert.ok(art, 'the generic gradient is not drawn');
  assert.deepEqual(art.fill.stops, [[0, '#f2b134'], [1, '#2f5d8a']]);
  assert.deepEqual(art.fill.args, [-368, -368, 368, 368]);

  const sun = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === 190);
  assert.deepEqual([arcOf(sun)[0], arcOf(sun)[1]], [MUSIC_SLEEVE.cx + 80, MUSIC_SLEEVE.y - 70]);
  assert.equal(sun.fill, 'rgba(255,255,255,.85)');

  const hill = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === 130);
  assert.deepEqual([arcOf(hill)[0], arcOf(hill)[1], hill.fill], [MUSIC_SLEEVE.cx - 130, MUSIC_SLEEVE.y + 160, '#1d2b3a']);
});

test('render: the generic flag never wins over a loaded cover', async () => {
  const ops = await draw({ track: { ...IOANA, cover: COVER }, person: IOANA });
  assert.equal(sleeveImage(ops).img, COVER);
  assert.equal(ops.filter((o) => o.op === 'rect' && o.fill && o.fill.stops && o.fill.stops[0][1] === '#f2b134').length, 0);
});

test('render: ON REPEAT at 38/800/5px on 262, then the Phosphor glyph in the lab’s box', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });
  const label = texts(ops)[0];
  assert.deepEqual([label.text, label.x, label.y, label.size, label.tracking, label.alpha],
    ['ON REPEAT', MUSIC_MARGIN, 262, 38, '5px', 0.85]);
  assert.equal(label.fill, '#ffffff');                  // kaz's field is his paper #101010

  const icon = fills(ops).find((o) => o.target instanceof PathStub);
  assert.ok(icon, 'the icon is not drawn with Path2D');
  assert.equal(icon.target.d, MUSIC_ICON.path);

  const labelW = Array.from('ON REPEAT').length * MUSIC_EYEBROW.size * 0.55;   // the stub measurer
  assert.ok(Math.abs(icon.tf.tx - (MUSIC_MARGIN + labelW + MUSIC_ICON.gap)) < 1e-9, `the glyph starts at ${icon.tf.tx}`);
  assert.ok(Math.abs(icon.tf.ty - 230) < 1e-9, `the glyph sits at ${icon.tf.ty}`);
  assert.ok(Math.abs(icon.tf.sx - 40 / 256) < 1e-12 && Math.abs(icon.tf.sy - 40 / 256) < 1e-12, 'the glyph is not scaled to 40px');
  assert.equal(icon.fill, label.fill);
});

test('render: the title on 1375 with -2px tracking, the artist 80px under the last line', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });
  const title = texts(ops).find((t) => t.text === KAZ.title);
  assert.deepEqual([title.x, title.y, title.size, title.tracking, title.fill], [96, 1375, 128, '-2px', '#ffffff']);

  const artist = texts(ops).find((t) => t.text === KAZ.artist);
  assert.deepEqual([artist.x, artist.y, artist.size, artist.alpha, artist.tracking], [96, 1455, 52, 0.8, '0px']);
});

test('render: the long title takes two lines at 84, and the artist moves down with it', async () => {
  const ops = await draw({ track: IOANA, person: IOANA });
  const lines = texts(ops).filter((t) => t.size === 84);
  assert.deepEqual(lines.map((t) => t.text), ['A very long track', 'title that keeps…']);
  assert.equal(lines[0].y, 1375);
  assert.equal(lines[1].y, 1375 + 84 * 1.05);

  const artist = texts(ops).find((t) => t.text === IOANA.artist);
  assert.equal(artist.y, 1375 + 84 * 1.05 + 80);
});

test('render: the sticker is drawn at (800, 60), 240 wide, in its own shape', async () => {
  const withStars = await draw({ track: KAZ, person: KAZ, stars: STICKER });
  const sticker = withStars.filter((o) => o.op === 'image').pop();
  assert.deepEqual([sticker.x, sticker.y, sticker.w, sticker.h], [800, 60, 240, 120]);   // 480 x 240

  const without = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  assert.equal(without.filter((o) => o.op === 'image').length, 2);                     // the wash and the sleeve
  assert.equal(without.some((o) => o.img === STICKER), false);
});

test('render: the link line is centred once on 1700, at 80%', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });
  const link = texts(ops).find((t) => t.y === MUSIC_FOOTER.baseline);
  assert.deepEqual([link.text, link.x, link.align, link.size, link.alpha],
    ['app.fiiyou.online/kaz1ss0dakan', 540, 'center', 32, 0.8]);
  assert.equal(link.fill, musicInk(musicBackground(KAZ.theme)));
});

test('render: the paper fields the sheet and the words print white on it', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });
  assert.equal(ops[0].fill, '#101010');
  assert.equal(texts(ops)[0].fill, '#ffffff');

  // a cream paper is darkened by the same gradient, so it takes the same white ink
  const cream = await draw({ track: TEO, person: { ...TEO, theme: { paper: '#f1ebdf', accent: '#f2f2f2' } } });
  assert.equal(cream[0].fill, '#f1ebdf');
  assert.notEqual(cream[0].fill, '#f2f2f2');
  assert.equal(texts(cream)[0].fill, '#ffffff');
});

/* --------------------------------------------------------- determinism -- */

test('the same card rendered twice is the same picture', async () => {
  const a = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ, stars: STICKER });
  const b = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ, stars: STICKER });
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('grain: the same seed gives the same op list, on the sleeve and on the record', async () => {
  const a = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  const b = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  const grains = (ops) => speck(ops).map((o) => [o.x, o.y, o.fill]);
  assert.equal(grains(a).length, MUSIC_SLEEVE.speckle.count + MUSIC_RECORD.speckle.count);
  assert.deepEqual(grains(a), grains(b));
  assert.notDeepEqual(grains(a), grains(a).slice().reverse());

  // the sleeve's 800 and the record's own pass are separate lists, each inside its own frame
  const sleeve = grain(a, MUSIC_SLEEVE.speckle.colour);
  assert.equal(sleeve.length, MUSIC_SLEEVE.speckle.count);
  for (const o of sleeve) {
    assert.ok(o.x >= MUSIC_SLEEVE.cx - 390 && o.x <= MUSIC_SLEEVE.cx + 390, `sleeve speck at x ${o.x}`);
    assert.ok(o.y >= MUSIC_SLEEVE.y - 390 && o.y <= MUSIC_SLEEVE.y + 390, `sleeve speck at y ${o.y}`);
  }

  const record = grain(a, MUSIC_RECORD.speckle.colour);
  assert.equal(record.length, MUSIC_RECORD.speckle.count);
  // drawn over the disc's bounding square, and clipped to the disc
  for (const o of record) {
    assert.ok(o.x >= MUSIC_RECORD.cx - MUSIC_RECORD.r && o.x <= MUSIC_RECORD.cx + MUSIC_RECORD.r, `record speck at x ${o.x}`);
    assert.ok(o.y >= MUSIC_RECORD.cy - MUSIC_RECORD.r && o.y <= MUSIC_RECORD.cy + MUSIC_RECORD.r, `record speck at y ${o.y}`);
  }
  const discClip = a.find((o) => o.op === 'clip' && o.path.some((p) => p.arc && p.arc[2] === MUSIC_RECORD.r));
  assert.ok(discClip, 'the record’s grain is not clipped to the disc');
});

/* ------------------------------------------------- background modes -- */

test('modes: cover is the default field, mono is the other', () => {
  assert.deepEqual([...MUSIC_BACKGROUND_MODES], ['cover', 'mono']);

  const cover = musicBackground({ mode: 'cover', cover: TONE });
  assert.equal(cover.mode, 'cover');
  assert.equal(cover.base, TONE);
  assert.equal(cover.greyscale, false);

  const mono = musicBackground({ mode: 'mono', tint: MUSIC_MONO_TINTS[1] });
  assert.equal(mono.mode, 'mono');
  assert.equal(mono.tint, MUSIC_MONO_TINTS[1]);
  assert.equal(mono.greyscale, false);              // nothing to convert without a cover

  // an unknown mode is the default, never a hole in the sheet
  const odd = musicBackground({ mode: 'solarise', cover: TONE });
  assert.equal(odd.mode, 'cover');
  assert.equal(odd.base, TONE);
});

test('tints: six, each a valid hex, each dark enough for the white words', () => {
  assert.equal(MUSIC_MONO_TINTS.length, 6);
  assert.equal(new Set(MUSIC_MONO_TINTS).size, 6);
  for (const tint of MUSIC_MONO_TINTS) {
    assert.match(tint, /^#[0-9a-f]{6}$/, `${tint} is not a hex`);
    assert.ok(lumOf(tint) <= 0.3, `${tint} is too light to field the sheet`);
    // the ink is measured off the field as the gradient leaves it, so it stays white
    assert.equal(musicInk(tint), '#ffffff', `${tint} wanted dark ink`);
  }
});

test('mono: the recipe is the tint, and never the accent', () => {
  const accent = '#b6ff2e';
  for (const tint of MUSIC_MONO_TINTS) {
    for (const cover of [null, true, TONE]) {
      const r = musicBackground({ mode: 'mono', tint, cover, paper: TEO.theme.paper, accent });
      assert.equal(r.mode, 'mono');
      assert.equal(r.tint, tint);
      assert.ok(!JSON.stringify(r).includes(accent), `${tint} / ${cover} carried the accent`);
      assert.notEqual(r.label, accent);
      assert.notEqual(r.base, accent);
      assert.equal(r.ink, '#ffffff');
    }
  }
  // the positional shape is the same recipe
  assert.deepEqual(musicBackground('mono', MUSIC_MONO_TINTS[1]),
    musicBackground({ mode: 'mono', tint: MUSIC_MONO_TINTS[1] }));
  // an unusable tint falls back to the first of the palette, never to nothing
  assert.equal(musicBackground({ mode: 'mono', tint: 'hotpink' }).tint, MUSIC_MONO_TINTS[0]);
});

test('mono: the record’s label is the tint lightened, and the grooves follow the mode', () => {
  const tint = MUSIC_MONO_TINTS[1];                 // deep blue
  const r = musicBackground({ mode: 'mono', tint, cover: TONE });
  assert.equal(r.label, liftColour(tint, MUSIC_MONO.label));
  assert.ok(lumOf(r.label) > lumOf(tint), 'the label is not lighter than the field');
  assert.equal(r.grooves, `rgba(${rgbOf(r.label).join(',')},${MUSIC_MONO.groove})`);
  assert.equal(r.vignette, monoFloor(tint));

  // cover mode keeps the lab's grooves and takes the label from the cover
  const cover = musicBackground({ mode: 'cover', cover: TONE });
  assert.equal(cover.label, TONE);
  assert.equal(cover.grooves, 'rgba(255,255,255,.055)');
});

test('render: mono greys the wash, multiplies the tint over it and keeps the sleeve in colour', async () => {
  filterSupport = true;
  try {
    const tint = MUSIC_MONO_TINTS[1];
    const ops = await draw({ track: { ...TEO, cover: COVER, mode: 'mono', tint }, person: TEO });

    const washOp = washImage(ops);
    assert.equal(washOp.filter, `grayscale(100%) blur(${MUSIC_BG.blur}px)`);

    const multiply = ops.find((o) => o.op === 'rect' && o.composite === 'multiply');
    assert.ok(multiply, 'the tint is not multiplied over the grey wash');
    assert.equal(multiply.fill, tint);

    assert.equal(ops[0].fill, monoFloor(tint));      // the floor under the wash, and never the accent
    assert.notEqual(ops[0].fill, TEO.theme.accent);

    // only the field is grey: the sleeve still holds the cover as it is
    assert.equal(sleeveImage(ops).img, COVER);
    assert.equal(sleeveImage(ops).filter, 'none');

    const label = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === MUSIC_RECORD.label);
    assert.equal(label.fill, liftColour(tint, MUSIC_MONO.label));
    assert.notEqual(label.fill, TEO.theme.accent);

    const grooves = ops.filter((o) => o.op === 'stroke');
    assert.equal(grooves.length, 19);
    assert.equal(grooves[0].stroke, `rgba(${rgbOf(label.fill).join(',')},${MUSIC_MONO.groove})`);

    assert.equal(texts(ops).find((t) => t.text === TEO.title).fill, '#ffffff');
  } finally { filterSupport = true; }
});

test('render: mono without ctx.filter greys the small copy by luminance, then smooths it back up', async () => {
  filterSupport = false;
  writes.length = 0;
  try {
    const tint = MUSIC_MONO_TINTS[3];
    const ops = await draw({ track: { ...TEO, cover: COVER, mode: 'mono', tint }, person: TEO });

    const washOp = washImage(ops);
    assert.ok(washOp, 'the fallback wash is not drawn');
    assert.notEqual(washOp.img, COVER);
    assert.deepEqual([washOp.img.width, washOp.img.height],
      [MUSIC_CARD.w / MUSIC_BG.downscale, MUSIC_CARD.h / MUSIC_BG.downscale]);

    assert.equal(writes.length, 1, 'the small copy was not desaturated');
    const grey = Math.round(0.2126 * 180 + 0.7152 * 40 + 0.0722 * 40);
    const data = writes[0];
    assert.equal(data.length, washOp.img.width * washOp.img.height * 4);
    for (let i = 0; i < data.length; i += 4) {
      assert.deepEqual([data[i], data[i + 1], data[i + 2]], [grey, grey, grey], `pixel ${i / 4} is not grey`);
    }

    assert.ok(ops.every((o) => o.filter === undefined), 'a filter was set on a context that has none');
    assert.equal(ops[0].fill, monoFloor(tint));
  } finally { filterSupport = true; writes.length = 0; }
});

test('render: mono without artwork fields the sheet with the tint itself', async () => {
  const tint = MUSIC_MONO_TINTS[2];                 // warm amber
  const ops = await draw({ track: { ...TEO, mode: 'mono', tint }, person: TEO });

  // there is no cover to convert, so the tint is the backdrop
  assert.deepEqual([ops[0].fill, ops[0].x, ops[0].y, ops[0].w, ops[0].h], [tint, 0, 0, 1080, 1920]);
  assert.notEqual(ops[0].fill, TEO.theme.accent);
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.equal(ops.some((o) => o.op === 'rect' && o.composite === 'multiply'), false);
  assert.equal(texts(ops).filter((t) => t.text === 'NO ARTWORK').length, 1);

  const label = fills(ops).find((o) => o.arcs.length === 1 && arcOf(o)[2] === MUSIC_RECORD.label);
  assert.equal(label.fill, liftColour(tint, MUSIC_MONO.label));
  assert.notEqual(label.fill, TEO.theme.accent);
  assert.equal(texts(ops)[0].fill, '#ffffff');      // ON REPEAT, white on the tinted sheet
});

/* ------------------------------------------------------------- texture -- */

test('texture: one grain pass over the whole sheet, and the same seed is the same grain', async () => {
  const a = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  const b = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  const sheet = (ops) => ops.filter((o) => o.op === 'rect'
    && o.w === MUSIC_TEXTURE.grain.size && o.h === MUSIC_TEXTURE.grain.size);

  const grainA = sheet(a);
  assert.equal(grainA.length, MUSIC_TEXTURE.grain.count);
  assert.equal(JSON.stringify(grainA), JSON.stringify(sheet(b)));

  // the dusting spans the sheet: it is one pass over all of it, not a patch
  const span = (values) => values.reduce((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [Infinity, -Infinity]);
  const [x0, x1] = span(grainA.map((o) => o.x));
  const [y0, y1] = span(grainA.map((o) => o.y));
  assert.ok(x0 < MUSIC_CARD.w * 0.1 && x1 > MUSIC_CARD.w * 0.9, `the grain spans x ${x0}..${x1}`);
  assert.ok(y0 < MUSIC_CARD.h * 0.1 && y1 > MUSIC_CARD.h * 0.9, `the grain spans y ${y0}..${y1}`);

  // and it lies over the field, not under it
  const vignetteAt = a.findIndex((o) => o.op === 'rect' && o.fill && o.fill.args && o.fill.args.length === 6);
  const firstGrain = a.findIndex((o) => o.op === 'rect' && o.w === MUSIC_TEXTURE.grain.size && o.h === MUSIC_TEXTURE.grain.size);
  assert.ok(vignetteAt > -1 && firstGrain > vignetteAt, 'the grain is under the vignette');
});

test('texture: the vignette, then the light falloff and the bottom third, in both modes', async () => {
  const ops = await draw({ track: { ...KAZ, cover: COVER }, person: KAZ });
  const rects = ops.filter((o) => o.op === 'rect');

  const vignette = rects.find((o) => o.fill && o.fill.args && o.fill.args.length === 6);
  assert.ok(vignette, 'the vignette is not drawn');
  assert.deepEqual(vignette.fill.args,
    [MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, MUSIC_SURFACE.r0, MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, MUSIC_SURFACE.r1]);

  const light = rects.find((o) => o.fill && o.fill.stops && o.fill.stops[0][1] === `rgba(255,255,255,${MUSIC_TEXTURE.light.alpha})`);
  assert.ok(light, 'the diagonal light falloff is not drawn');
  assert.deepEqual(light.fill.args, [0, 0, MUSIC_TEXTURE.light.x, MUSIC_TEXTURE.light.y]);

  // the corners are taken down over the tinted vignette
  const corner = rects.find((o) => o.fill && o.fill.args && o.fill.args[2] === MUSIC_TEXTURE.corner.r0);
  assert.ok(corner, 'the corners are not darkened');
  assert.deepEqual(corner.fill.stops.map((s) => s[1]), ['rgba(0,0,0,0)', 'rgba(0,0,0,0.09)', 'rgba(0,0,0,0.24)']);

  const bottom = rects.find((o) => o.fill && o.fill.stops && o.fill.stops[0][0] === MUSIC_TEXTURE.bottom[0][0]);
  assert.ok(bottom, 'the bottom third is not taken down');
  assert.deepEqual(bottom.fill.stops.map((s) => s[1]), ['rgba(0,0,0,0)', 'rgba(0,0,0,0.18)']);

  assert.ok(rects.indexOf(light) > rects.indexOf(vignette), 'the light is under the vignette');
  assert.ok(rects.indexOf(bottom) > rects.indexOf(vignette), 'the bottom wash is under the vignette');

  // mono draws the same finish
  const mono = await draw({ track: { ...TEO, mode: 'mono', tint: MUSIC_MONO_TINTS[4] }, person: TEO });
  assert.ok(mono.some((o) => o.op === 'rect' && o.fill && o.fill.args && o.fill.args.length === 6), 'no vignette in mono');
  assert.equal(mono.filter((o) => o.op === 'rect' && o.w === MUSIC_TEXTURE.grain.size && o.h === MUSIC_TEXTURE.grain.size).length,
    MUSIC_TEXTURE.grain.count);
});

test('texture: the sleeve’s top edge carries a 1px inner highlight', async () => {
  const ops = await draw({ track: KAZ, person: KAZ });
  const width = MUSIC_SLEEVE.size - MUSIC_SLEEVE.radius * 2;
  const edge = ops.find((o) => o.op === 'rect' && o.w === width && o.h === MUSIC_TEXTURE.edge.height);

  assert.ok(edge, 'the top edge is not highlighted');
  assert.equal(edge.fill, `rgba(255,255,255,${MUSIC_TEXTURE.edge.alpha})`);
  // 1px inside the sleeve's top edge, inside the corner radius on both sides
  assert.deepEqual([edge.x, edge.y],
    [MUSIC_SLEEVE.cx - MUSIC_SLEEVE.size / 2 + MUSIC_SLEEVE.radius, MUSIC_SLEEVE.y - MUSIC_SLEEVE.size / 2 + MUSIC_TEXTURE.edge.height]);
});

/* ------------------------------------------------- the sheet's track card -- */

/* The share sheet's track template is this card: promoImage.js's "vibe" branch hands
   it the app's own track and theme, so the sheet's track card is the MUSIC card, not
   the old hero poster. The theme is mapped under the card's names: card_color -> paper,
   accent_color -> accent. */

const SHEET_THEME = { accent_color: '#b6ff2e', card_color: '#101010', text_color: '#f2f2f2' };

test('sheet: the track template is labelled "Now playing" and draws the MUSIC card', async () => {
  const template = PROMO_TEMPLATES.find((p) => p.id === 'vibe');
  assert.equal(template.label, 'Now playing');
  assert.ok(availablePromos({ music: { title: 'Prince †', artist: 'DEFTONES:)' } }).some((p) => p.id === 'vibe'));
  assert.deepEqual(availablePromos({ music: null }).some((p) => p.id === 'vibe'), false);

  const canvas = await renderPromo({
    template: 'vibe',
    profile: { username: 'kaz1ss0dakan' },
    theme: SHEET_THEME,
    music: { title: KAZ.title, artist: KAZ.artist, coverSrc: null },
    slug: 'kaz1ss0dakan',
  });
  assert.deepEqual([canvas.width, canvas.height], [MUSIC_CARD.w, MUSIC_CARD.h]);
  const ops = canvas.ctx.ops;

  // the theme, raw: a light accent gives the field to the card colour, and the record's label is the accent
  assert.equal(ops[0].fill, SHEET_THEME.card_color);
  const label = ops.filter((o) => o.op === 'fill' && o.arcs.some((a) => a.arc[2] === MUSIC_RECORD.label)).pop();
  assert.equal(label.fill, SHEET_THEME.accent_color);

  assert.ok(texts(ops).some((t) => t.text === MUSIC_EYEBROW.text), 'no ON REPEAT eyebrow');
  assert.ok(texts(ops).some((t) => t.text === KAZ.title), 'the track title is not on the card');
  assert.ok(texts(ops).some((t) => t.text === KAZ.artist), 'the artist is not on the card');
  const footer = texts(ops).find((t) => t.y === MUSIC_FOOTER.baseline);
  assert.equal(footer.text, 'app.fiiyou.online/kaz1ss0dakan');
});

test('sheet: a cover that fails leaves the NO ARTWORK plate, and the card still builds', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('no network'); };
  try {
    const canvas = await renderPromo({
      template: 'vibe',
      profile: { username: 'teo' },
      theme: { accent_color: '#e0262f', card_color: '#f1ebdf' },
      music: { title: TEO.title, artist: TEO.artist, coverSrc: 'https://example.invalid/cover.jpg' },
      slug: 'teo',
    });
    const ops = canvas.ctx.ops;
    assert.ok(texts(ops).some((t) => t.text === 'NO ARTWORK'), 'the empty plate is not marked');
    assert.equal(ops.filter((o) => o.op === 'image').length, 0);   // nothing was drawn in the sleeve
  } finally { globalThis.fetch = previous; }
});
