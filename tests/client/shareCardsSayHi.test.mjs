import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SAY_HI_CARD, SAY_HI_PRINT, SAY_HI_PHOTO, SAY_HI_STRIP, SAY_HI_TYPE, SAY_HI_LINK, SAY_HI_STICKER_MAX,
  SAY_HI_INK, SAY_HI_PRINT_PAPER, sayHiBackground, sayHiPalette, onColour,
  SAY_HI_BACKGROUNDS, DEFAULT_SAY_HI_BACKGROUND, SAY_HI_PLATE, sayHiField,
  stickerPlacements, renderSayHiCard,
} from '../../src/ui/shareCards/sayHi.js';
import {
  HANDWRITING_STACK, SAY_FONT_IDS, sayFontStack, profileTypeface,
} from '../../src/ui/shareCards/sayHiFont.js';
import { FONT_STACKS } from '../../src/ui/theme.js';

/* The SAY HI card, ported from the owner's reference ("fiiyou say hi card v7
   (polaroid).html"). No DOM and no canvas package: the card runs against a
   recording 2D context, and the reference's numbers are pinned by the
   operations the card emits, in canvas coordinates. */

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
  };
  const tf = { sx: 1, sy: 1, tx: 0, ty: 0 };
  const stack = [];
  const ops = [];
  let path = [];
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
      // The ink box, as a real context reports it: the test lays the two lines
      // out from these numbers, so the face's own ratios stand in for a font.
      return {
        width: Array.from(String(s)).length * size * 0.55,
        actualBoundingBoxAscent: size * 0.7,
        actualBoundingBoxDescent: size * 0.2125,
      };
    },
    fillText(text, x, y) {
      const size = sizeOf(state.font);
      ops.push({
        op: 'text', text: String(text), x: X(x), y: Y(y), size,
        fill: state.fillStyle, align: state.textAlign, baseline: state.textBaseline,
        font: state.font, tracking: state.letterSpacing, alpha: state.globalAlpha,
      });
    },
    fillRect(x, y, w, h) { ops.push({ op: 'rect', x: X(x), y: Y(y), w: w * tf.sx, h: h * tf.sy, fill: state.fillStyle }); },
    strokeRect(x, y, w, h) { ops.push({ op: 'strokeRect', x: X(x), y: Y(y), w: w * tf.sx, h: h * tf.sy, stroke: state.strokeStyle, lineWidth: state.lineWidth }); },
    createRadialGradient(x0, y0, r0, x1, y1, r1) { const gr = gradient(); gr.args = [x0, y0, r0, x1, y1, r1]; return gr; },
    createLinearGradient(x0, y0, x1, y1) { const gr = gradient(); gr.args = [x0, y0, x1, y1]; return gr; },
    beginPath() { path = []; },
    moveTo() { /* the tape and the round rects are pinned by their numbers, not their subpaths */ },
    lineTo() { /* see moveTo */ },
    closePath() { /* see moveTo */ },
    rect(x, y, w, h) { path.push({ rect: [X(x), Y(y), w * tf.sx, h * tf.sy] }); },
    /* Raw arguments: the print is drawn after a translate, and the test pins the
       reference's own numbers (-410, -530), not the translated result. */
    roundRect(x, y, w, h, r) { path.push({ round: [x, y, w, h, r] }); },
    fill() {
      ops.push({
        op: 'fill', fill: state.fillStyle, alpha: state.globalAlpha,
        shadow: { colour: state.shadowColor, blur: state.shadowBlur, offsetY: state.shadowOffsetY },
        rounds: path.filter((p) => p.round),
      });
      path = [];
    },
    clip() { ops.push({ op: 'clip', path: path.slice() }); path = []; },
    drawImage(img, dx, dy, dw, dh) { ops.push({ op: 'image', img, x: X(dx), y: Y(dy), w: dw * tf.sx, h: dh * tf.sy }); },
    clearRect() { /* the card clears the whole canvas before painting it */ },
  };

  for (const k of Object.keys(state)) {
    Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  }
  return g;
}

globalThis.document = {
  fonts: { ready: Promise.resolve(), load: async () => [] },
  createElement(tag) {
    assert.equal(tag, 'canvas');
    const ctx = makeCtx();
    return { width: 0, height: 0, getContext: (kind) => (kind === '2d' ? ctx : null), ctx };
  },
};

/* --------------------------------------------------------------- fixtures -- */

const PHOTO = { width: 1600, height: 1200 };
const PERSON = { name: 'Teo', handle: 'teo', photoSrc: PHOTO, accent: '#e0262f', paper: '#f1ebdf', ink: '#1c1c1c', stickers: [] };
const CREAM = { card_color: '#f1ebdf', text_color: '#1c1c1c', accent_color: '#e0262f' };

async function draw(overrides = {}, options = {}) {
  const canvas = await renderSayHiCard({
    person: { ...PERSON, ...overrides },
    url: 'app.fiiyou.online/teo',
    ...options,
  });
  assert.deepEqual([canvas.width, canvas.height], [SAY_HI_CARD.w, SAY_HI_CARD.h]);
  return canvas.ctx.ops;
}

const texts = (ops) => ops.filter((o) => o.op === 'text');
const fillRects = (ops) => ops.filter((o) => o.op === 'rect');
const withRound = (ops) => ops.filter((o) => o.op === 'fill' && o.rounds.length);

/* The ink one recorded line takes, in the same ratios the recording context
   reports, so a test can check the layout the card computed. */
const lineBox = (op) => ({
  width: Array.from(op.text).length * op.size * 0.55,
  ascent: op.size * 0.7,
  descent: op.size * 0.2125,
});

/* ------------------------------------------------------------------ grid -- */

test('geometry: the sheet’s numbers, to the pixel', () => {
  assert.deepEqual({ ...SAY_HI_CARD }, { w: 1080, h: 1920 });
  assert.deepEqual({ ...SAY_HI_PRINT }, { cx: 540, cy: 950, angle: -4, x: -410, y: -530, w: 820, h: 1150, radius: 8 });
  assert.deepEqual({ ...SAY_HI_PHOTO }, { x: -370, y: -490, size: 740, anchorY: 0.3 });
  assert.deepEqual({ ...SAY_HI_STRIP }, { width: 740, pad: 60, gap: 24 });
  assert.deepEqual([SAY_HI_TYPE.sayHi, SAY_HI_TYPE.handle], [160, 58]);
  assert.equal(SAY_HI_TYPE.angle, -1.5);
  assert.deepEqual([SAY_HI_LINK.x, SAY_HI_LINK.baseline, SAY_HI_LINK.size, SAY_HI_LINK.alpha], [540, 1700, 32, 0.8]);
  assert.equal(SAY_HI_STICKER_MAX, 5);
  assert.equal(SAY_HI_PRINT_PAPER, '#f6f2e8');
  assert.equal(SAY_HI_INK, '#22262e');
});

/* ---------------------------------------------------------------- colour -- */

test('colour: a light accent gives way to the paper (> 0.7), a dark accent stays', () => {
  assert.equal(sayHiBackground({ accent: '#e0262f', paper: '#f1ebdf' }), '#e0262f');
  assert.equal(sayHiBackground({ accent: '#c8141f', paper: '#141414' }), '#c8141f');
  assert.equal(sayHiBackground({ accent: '#f2f2f2', paper: '#f1ebdf' }), '#f1ebdf');
  assert.equal(sayHiBackground({ accent: '#ffffff', paper: '#0e0e10' }), '#0e0e10');
});

test('colour: onColour keeps the reference’s 0.4 rule', () => {
  assert.equal(onColour('#f2f2f2'), '#111111');
  assert.equal(onColour('#f1ebdf'), '#111111');
  assert.equal(onColour('#e0262f'), '#ffffff');
  assert.equal(onColour('#141414'), '#ffffff');
});

test('colour: the app’s three theme inputs map raw, with the card defaults when unusable', () => {
  assert.deepEqual(sayHiPalette(CREAM), { accent: '#e0262f', paper: '#f1ebdf', ink: '#1c1c1c' });
  assert.deepEqual(sayHiPalette({}), { accent: '#c8141f', paper: '#141414', ink: '#f2f2f2' });
  assert.deepEqual(sayHiPalette({ accent_color: 'red', card_color: '', text_color: 'nope' }),
    { accent: '#c8141f', paper: '#141414', ink: '#f2f2f2' });
});

/* ------------------------------------------------------------ background -- */

test('field: the three choices and the default; the accent still gives way to a light paper', () => {
  assert.deepEqual([...SAY_HI_BACKGROUNDS], ['accent', 'paper', 'profile']);
  assert.equal(DEFAULT_SAY_HI_BACKGROUND, 'accent');
  assert.deepEqual(sayHiField('accent', { accent: '#e0262f', paper: '#f1ebdf' }), { field: '#e0262f', plate: null });
  assert.deepEqual(sayHiField('paper', { accent: '#e0262f', paper: '#f1ebdf' }), { field: '#f1ebdf', plate: null });
  assert.deepEqual(sayHiField('profile', { accent: '#e0262f', paper: '#f1ebdf' }), { field: '#f1ebdf', plate: '#e0262f' });
  // a light accent is the paper field, exactly as the reference decides it
  assert.deepEqual(sayHiField('accent', { accent: '#f2f2f2', paper: '#f1ebdf' }), { field: '#f1ebdf', plate: null });
  // an unknown choice is the accent field, never an empty canvas
  assert.deepEqual(sayHiField('nope', { accent: '#e0262f', paper: '#f1ebdf' }), { field: '#e0262f', plate: null });
  assert.deepEqual(sayHiField(undefined, {}), { field: '#c8141f', plate: null });
});

test('render: the default field is the accent, and no plate is drawn', async () => {
  const ops = await draw();
  assert.equal(fillRects(ops)[0].fill, PERSON.accent);
  assert.equal(withRound(ops).filter((o) => o.rounds[0].round[0] === SAY_HI_PRINT.x - SAY_HI_PLATE.pad).length, 0);
  assert.equal(texts(ops).find((t) => t.text === 'app.fiiyou.online/teo').fill, onColour(PERSON.accent));
});

test('render: the "paper" field is the person’s card colour, with the link readable on it', async () => {
  const ops = await draw({}, { background: 'paper' });
  assert.equal(fillRects(ops)[0].fill, PERSON.paper);
  assert.equal(withRound(ops).filter((o) => o.rounds[0].round[0] === SAY_HI_PRINT.x - SAY_HI_PLATE.pad).length, 0);
  assert.equal(texts(ops).find((t) => t.text === 'app.fiiyou.online/teo').fill, onColour(PERSON.paper));
});

test('render: the "profile" field is the card colour with an accent plate behind the print', async () => {
  const ops = await draw({}, { background: 'profile' });
  assert.equal(fillRects(ops)[0].fill, PERSON.paper);
  const plate = withRound(ops).find((o) => o.rounds[0].round[0] === SAY_HI_PRINT.x - SAY_HI_PLATE.pad);
  assert.ok(plate, 'the accent plate is not drawn');
  assert.equal(plate.fill, PERSON.accent);
  assert.deepEqual(plate.rounds[0].round, [-466, -586, 932, 1262, SAY_HI_PLATE.radius]);
  // the plate is under the print: it is filled before the print's own fills
  assert.ok(ops.indexOf(plate) < ops.indexOf(withRound(ops).find((o) => o.rounds[0].round[0] === SAY_HI_PRINT.x)));
  assert.equal(texts(ops).find((t) => t.text === 'app.fiiyou.online/teo').fill, onColour(PERSON.paper));
});

test('render: the luminance rule follows whichever field is picked', async () => {
  const dark = { accent: '#101010', paper: '#ffffff' };
  const light = await draw({ ...dark }, { background: 'paper' });
  assert.equal(texts(light).find((t) => t.text === 'app.fiiyou.online/teo').fill, '#111111');
  const darkField = await draw({ accent: '#101010', paper: '#101010' }, { background: 'profile' });
  assert.equal(texts(darkField).find((t) => t.text === 'app.fiiyou.online/teo').fill, '#ffffff');
});

/* -------------------------------------------------------------- stickers -- */

test('stickers: only the ones with an image, in the order given, at most five', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ src: `s${i}.png`, x: i * 10, y: i * 20, w: 100 + i, rot: i }));
  many.splice(2, 0, { x: 0, y: 0, w: 100 });              // no image: ignored, and does not use a slot
  const kept = stickerPlacements(many);
  assert.equal(kept.length, 5);
  assert.deepEqual(kept.map((s) => s.src), ['s0.png', 's1.png', 's2.png', 's3.png', 's4.png']);
  assert.deepEqual(kept[0], { src: 's0.png', x: 0, y: 0, w: 100, rot: 0 });
  assert.deepEqual(stickerPlacements([{ img: {}, w: 40, rotation: 12 }]), [{ src: {}, x: 0, y: 0, w: 40, rot: 12 }]);
  assert.deepEqual(stickerPlacements(), []);
});

test('stickers: six on the card print five, over the print, in order', async () => {
  const stickers = Array.from({ length: 6 }, (_, i) => ({ src: { width: 100, height: 100 }, x: 10 + i * 100, y: 20 + i * 100, w: 100, rot: 0 }));
  const ops = await draw({ photoSrc: null, stickers });
  const images = ops.filter((o) => o.op === 'image');
  assert.equal(images.length, 5);
  assert.deepEqual(images.map((o) => [o.x, o.y, o.w, o.h]),
    [[10, 20, 100, 100], [110, 120, 100, 100], [210, 220, 100, 100], [310, 320, 100, 100], [410, 420, 100, 100]]);
});

test('stickers: the height the grip set is printed; without one the picture’s ratio decides', async () => {
  assert.deepEqual(stickerPlacements([{ src: 's.png', x: 1, y: 2, w: 100, h: 60, rot: 0 }]),
    [{ src: 's.png', x: 1, y: 2, w: 100, h: 60, rot: 0 }]);
  assert.equal('h' in stickerPlacements([{ src: 's.png', w: 100 }])[0], false);
  assert.equal('h' in stickerPlacements([{ src: 's.png', w: 100, h: 0 }])[0], false);

  const ops = await draw({ photoSrc: null, stickers: [{ src: { width: 100, height: 100 }, x: 10, y: 20, w: 100, h: 40, rot: 0 }] });
  const image = ops.find((o) => o.op === 'image');
  assert.deepEqual([image.w, image.h], [100, 40]);            // the grip, not the square picture
});

/* ---------------------------------------------------------------- the card -- */

test('render: the accent field, the shade, then the print at -4 degrees with its two shadows', async () => {
  const ops = await draw();
  const first = fillRects(ops)[0];
  assert.deepEqual([first.x, first.y, first.w, first.h], [0, 0, 1080, 1920]);
  assert.equal(first.fill, PERSON.accent);

  const shade = fillRects(ops)[1];
  assert.deepEqual([shade.x, shade.y, shade.w, shade.h], [0, 0, 1080, 1920]);
  assert.deepEqual(shade.fill.args, [540, 900, 200, 540, 900, 1250]);

  const rotations = ops.filter((o) => o.op === 'rotate').map((o) => o.deg);
  assert.ok(Math.abs(rotations[0] + 4) < 1e-9, `the print is ${rotations[0]}°`);

  const print = withRound(ops).filter((o) => o.rounds[0].round[0] === SAY_HI_PRINT.x && o.shadow.colour !== 'transparent');
  assert.equal(print.length, 2);                          // the reference fills the same rect twice for the shadow
  for (const op of print) assert.deepEqual(op.rounds[0].round, [-410, -530, 820, 1150, 8]);
  assert.deepEqual(print[0].shadow, { colour: 'rgba(0,0,0,.34)', blur: 70, offsetY: 34 });
  assert.deepEqual(print[1].shadow, { colour: 'rgba(0,0,0,.42)', blur: 10, offsetY: 5 });
});

test('render: a light accent fields the paper, while the tape stays the accent', async () => {
  const ops = await draw({ accent: '#f2f2f2', paper: '#f1ebdf' });
  const field = fillRects(ops)[0];
  assert.equal(field.fill, '#f1ebdf');
  // The tape's torn body is a fill whose globalAlpha is the tape's 0.88 and whose colour is the raw accent.
  const tapeFill = ops.find((o) => o.op === 'fill' && o.alpha === 0.88);
  assert.ok(tapeFill, 'the tape is not drawn');
  assert.equal(tapeFill.fill, '#f2f2f2');
});

test('render: the photo window is 740 square, clipped, and cover-cropped with the 0.3 anchor', async () => {
  const ops = await draw();
  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.rect));
  assert.ok(clip, 'the photo window is not clipped');
  const [x, y, w, h] = clip.path.find((p) => p.rect).rect;
  assert.deepEqual([x, y, w, h], [170, 460, 740, 740]);   // (-370,-490) after translate(540,950)

  const image = ops.find((o) => o.op === 'image');
  assert.equal(image.img, PHOTO);
  assert.ok(image.w >= 740 && image.h >= 740, `${image.w} x ${image.h} does not cover the window`);
  assert.ok(Math.abs(image.x + image.w / 2 - 540) < 1e-9, 'the crop is not centred across the window');
  assert.ok(Math.abs(image.y + image.h / 2 - (460 + 370)) < 1e-9, 'the photo does not sit low by 0.3');
});

test('render: no photo prints the first letter in the accent on the ink, 640px', async () => {
  const ops = await draw({ photoSrc: null });
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);

  const inkWindow = fillRects(ops).find((o) => o.w === 740 && o.h === 740);
  assert.ok(inkWindow, 'the empty window is not the person’s ink');
  assert.equal(inkWindow.fill, PERSON.ink);

  const letter = texts(ops).find((t) => t.size === SAY_HI_TYPE.fallback);
  assert.ok(letter, 'the fallback letter is not drawn');
  assert.deepEqual([letter.text, letter.x, letter.y, letter.align, letter.fill, letter.tracking],
    ['t', 540, 1052, 'center', PERSON.accent, '-14px']);
});

test('render: a broken photo object falls back to the letter, never a broken image', async () => {
  const ops = await draw({ photoSrc: { width: 0, height: 0 } });
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.ok(texts(ops).some((t) => t.size === 640 && t.text === 't'));
});

test('render: "say hi" at 160 and "@handle" at 58, on the strip, in the profile’s font', async () => {
  const ops = await draw();
  const sayHi = texts(ops).find((t) => t.text === 'say hi');
  assert.deepEqual([sayHi.x, sayHi.size, sayHi.align, sayHi.fill, sayHi.font.includes('Caveat')],
    [540, 160, 'center', SAY_HI_INK, true]);
  assert.ok(Math.abs(sayHi.y - 1385.54) < 0.01, `"say hi" baseline at ${sayHi.y}`);

  const handle = texts(ops).find((t) => t.text === '@teo');
  assert.deepEqual([handle.x, handle.size, handle.align, handle.alpha, handle.font],
    [540, 58, 'center', 0.75, `600 ${SAY_HI_TYPE.handle}px ${FONT_STACKS.ubuntu}`]);
  assert.ok(Math.abs(handle.y - 1484.14) < 0.01, `"@handle" baseline at ${handle.y}`);
});

test('render: the two lines never overlap, each fits the strip, and the block keeps its paper', async () => {
  const ops = await draw();
  const sayHi = texts(ops).find((t) => t.text === 'say hi');
  const handle = texts(ops).find((t) => t.text === '@teo');
  const say = lineBox(sayHi);
  const hand = lineBox(handle);

  /* the reference's order, with clear paper between the ink */
  assert.ok(handle.y - sayHi.y >= say.descent + hand.ascent + SAY_HI_STRIP.gap,
    `the baselines are ${(handle.y - sayHi.y).toFixed(2)}px apart`);
  assert.ok(sayHi.y < handle.y);

  /* neither line runs wider than the strip */
  assert.ok(say.width <= SAY_HI_STRIP.width, `"say hi" is ${say.width.toFixed(1)}px wide`);
  assert.ok(hand.width <= SAY_HI_STRIP.width, `"@teo" is ${hand.width.toFixed(1)}px wide`);

  /* the block sits in the strip with its paper at the top and the bottom */
  const stripTop = 950 + SAY_HI_PHOTO.y + SAY_HI_PHOTO.size;      // card space, the print is translated
  const stripBottom = 950 + SAY_HI_PRINT.y + SAY_HI_PRINT.h;
  assert.ok(sayHi.y - say.ascent >= stripTop + SAY_HI_STRIP.pad,
    `only ${(sayHi.y - say.ascent - stripTop).toFixed(2)}px of paper above`);
  assert.ok(handle.y + hand.descent <= stripBottom - SAY_HI_STRIP.pad,
    `only ${(stripBottom - handle.y - hand.descent).toFixed(2)}px of paper below`);
});

test('render: the "@handle" line follows the profile’s own font, and only that', async () => {
  const plain = texts(await draw()).find((t) => t.text === '@teo');       // no typeface passed at all
  for (const [font, face] of [['ubuntu', 'Ubuntu Sans'], ['mono', 'Ubuntu Sans Mono'], ['serif', null]]) {
    const ops = await draw({}, { typeface: profileTypeface({ font }) });
    const handle = texts(ops).find((t) => t.text === '@teo');
    assert.equal(handle.font, `600 ${SAY_HI_TYPE.handle}px ${FONT_STACKS[font]}`, `@handle in theme.font ${font}`);
    assert.equal(profileTypeface({ font }).family, face);
    // the face changes and nothing else about the strip
    assert.deepEqual([handle.x, handle.y, handle.size, handle.align, handle.alpha],
      [540, plain.y, 58, 'center', 0.75]);
  }
  assert.equal(plain.font, `600 ${SAY_HI_TYPE.handle}px ${FONT_STACKS.ubuntu}`);
});

test('render: a custom profile face still sets the handle in a canvas-usable font', async () => {
  const ops = await draw({}, { typeface: profileTypeface({ font: 'custom' }, 'Their Face') });
  const handle = texts(ops).find((t) => t.text === '@teo');
  assert.equal(handle.size, 58);
  assert.equal(handle.font, `600 58px "Their Face", ${FONT_STACKS.ubuntu}`);
  assert.ok(!handle.font.includes('var('), 'a CSS variable reached the canvas font');
});

test('render: the "say hi" face is the chosen one, while "@handle" never changes', async () => {
  const profileStack = FONT_STACKS.ubuntu;
  const baseline = texts(await draw()).find((t) => t.text === 'say hi');
  for (const id of SAY_FONT_IDS) {
    const ops = await draw({}, { sayFont: id });
    const sayHi = texts(ops).find((t) => t.text === 'say hi');
    const handle = texts(ops).find((t) => t.text === '@teo');
    assert.equal(sayHi.font, `700 ${SAY_HI_TYPE.sayHi}px ${sayFontStack(id)}`, `say hi in ${id}`);
    assert.equal(handle.font, `600 ${SAY_HI_TYPE.handle}px ${profileStack}`, `@handle stays put for ${id}`);
    // the choice changes the face and nothing else about the strip
    assert.deepEqual([sayHi.x, sayHi.y, sayHi.size, sayHi.align, sayHi.fill, sayHi.alpha],
      [540, baseline.y, 160, 'center', SAY_HI_INK, 1]);
  }
  const plain = texts(await draw()).find((t) => t.text === 'say hi');
  assert.equal(plain.font, `700 ${SAY_HI_TYPE.sayHi}px ${HANDWRITING_STACK}`);   // no choice: the existing stack
  for (const bad of ['cursive', 'nope', '', null]) {
    const one = texts(await draw({}, { sayFont: bad })).find((t) => t.text === 'say hi');
    assert.equal(one.font, `700 ${SAY_HI_TYPE.sayHi}px ${HANDWRITING_STACK}`);
  }
});

test('render: the link line is centred once on 1700, at 80%', async () => {  const ops = await draw();
  const link = texts(ops).find((t) => t.text === 'app.fiiyou.online/teo');
  assert.deepEqual([link.x, link.y, link.size, link.align, link.alpha], [540, 1700, 32, 'center', 0.8]);
  assert.equal(link.fill, onColour(PERSON.accent));
});

test('render: the no-photo card still prints the same strip and link', async () => {
  const ops = await draw({ photoSrc: null });
  assert.ok(texts(ops).some((t) => t.text === 'say hi' && t.size === 160));
  assert.ok(texts(ops).some((t) => t.text === '@teo' && t.size === 58));
  assert.ok(texts(ops).some((t) => t.text === 'app.fiiyou.online/teo' && t.y === 1700));
});

/* --------------------------------------------------------- determinism -- */

test('the same card rendered twice is the same picture', async () => {
  const a = await draw();
  const b = await draw();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});
