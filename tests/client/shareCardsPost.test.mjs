import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POST_CARD, POST_FORMATS, POST_SX, POST_SW, POST_PAD, POST_CW, POST_SHEET_RADIUS, POST_GHOSTS, POST_SHADOW,
  POST_HEAD_H, POST_AVATAR_R, POST_AVATAR_RING, POST_PHOTO_H, POST_PHOTO_MIN, POST_PHOTO_MAX,
  POST_PHOTO_GAP, POST_PHOTO_RADIUS, POST_PHOTO_BACKDROP, POST_PHOTO_SHRINK,
  POST_SHEET_TOP, POST_SHEET_FLOOR,
  POST_FEED_DROP, POST_FEED_TOP, POST_FEED_BASELINE, POST_FEED_SIGN_TOP, POST_FEED_SHEET_FLOOR,
  POST_FEED_PHOTO_MIN, POST_FEED_PHOTO_CAP, POST_FEED_PHOTO_H,
  POST_SIGN_TOP, POST_SIGN_GAP, POST_SHADOW_REACH,
  POST_TYPE, POST_BIG_MAX, POST_BASELINE, POST_SIGN_LEFT, POST_SIGN_RIGHT, POST_SIGN_URL_ALPHA,
  POST_BACKGROUND_MODES, POST_MONO_TINTS,
  postType, postLayout, postPhotoHeight, postPalette, postBackground, wrapPost, mixColour, onColour, renderPostCard,
} from '../../src/ui/shareCards/post.js';

/* The POST card, ported from the owner's lab ("fiiyou post card lab", v1).
   No DOM and no canvas package: the card runs against a recording 2D context
   whose measurer is width = code points * size * 0.55, and the lab's numbers
   are pinned by the operations the card emits, in canvas coordinates. */

/* ------------------------------------------------ the recording context -- */

const sizeOf = (font) => {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(font));
  return m ? parseFloat(m[1]) : 0;
};

/** False mimics a canvas without ctx.filter (Safari before 17). */
let noFilter = false;

function makeCtx() {
  const state = {
    font: '', fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1,
    letterSpacing: '0px', textAlign: 'left', textBaseline: 'alphabetic', filter: 'none',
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
      return {
        width: Array.from(String(s)).length * size * 0.55,
        actualBoundingBoxAscent: size * 0.72,
        actualBoundingBoxDescent: size * 0.22,
      };
    },
    fillText(text, x, y) {
      const size = sizeOf(state.font);
      ops.push({
        op: 'text', text: String(text), x: X(x), y: Y(y),
        w: Array.from(String(text)).length * size * 0.55 * tf.sx, size: size * tf.sy,
        fill: state.fillStyle, align: state.textAlign, baseline: state.textBaseline,
        font: state.font, tracking: state.letterSpacing, alpha: state.globalAlpha,
      });
    },
    fillRect(x, y, w, h) { ops.push({ op: 'rect', x: X(x), y: Y(y), w: w * tf.sx, h: h * tf.sy, fill: state.fillStyle }); },
    beginPath() { path = []; },
    moveTo() { /* not used by this card */ },
    rect(x, y, w, h) { path.push({ rect: [X(x), Y(y), w * tf.sx, h * tf.sy] }); },
    /* Raw arguments: the ghosts are drawn after a translate, and the test pins the
       lab's own numbers (-SW/2, -SH/2), not the translated result. */
    roundRect(x, y, w, h, r) { path.push({ round: [x, y, w, h, r] }); },
    arc(x, y, r) { path.push({ x: X(x), y: Y(y), r }); },
    fill() {
      ops.push({
        op: 'fill', fill: state.fillStyle, alpha: state.globalAlpha,
        shadow: { colour: state.shadowColor, blur: state.shadowBlur, offsetY: state.shadowOffsetY },
        arcs: path.filter((p) => p.r !== undefined),
        rounds: path.filter((p) => p.round),
      });
      path = [];
    },
    stroke() { path = []; },
    clip() { ops.push({ op: 'clip', path: path.slice() }); path = []; },
    drawImage(img, dx, dy, dw, dh) { ops.push({ op: 'image', img, x: X(dx), y: Y(dy), w: dw * tf.sx, h: dh * tf.sy, filter: state.filter }); },
    clearRect() { /* the card clears the whole canvas before painting it */ },
  };

  for (const k of Object.keys(state)) {
    if (k === 'filter') continue;
    Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  }
  /* ctx.filter does not exist on Safari before 17: there the assignment sticks but
     reads back undefined, and the card must fall back to the shrunken copy. */
  Object.defineProperty(g, 'filter', {
    get: () => (noFilter ? undefined : state.filter),
    set: (v) => { if (!noFilter) state.filter = v; },
  });
  return g;
}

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

/* --------------------------------------------------------------- fixtures -- */

const PHOTO = { width: 1600, height: 1200 };
const MONO = { card_color: '#141414', text_color: '#f2f2f2', accent_color: '#c8141f' };
const CREAM = { card_color: '#f4efe6', text_color: '#1b1b1b', accent_color: '#2a4bff' };
const LOUD = { card_color: '#3a1c71', text_color: '#fff4e0', accent_color: '#c6ff3d' };
const author = { handle: 'maria.v', displayName: 'Maria Vlad' };
const SHORT = 'the bee flies anyway.';

async function draw(overrides = {}) {
  const format = overrides.format || 'story';
  const canvas = await renderPostCard({
    post: { body: SHORT, created_at: '2026-11-28T12:00:00Z' },
    author, theme: MONO, photoSrc: null,
    ...overrides,
  });
  assert.deepEqual([canvas.width, canvas.height], [POST_FORMATS[format].w, POST_FORMATS[format].h], `${format}: canvas size`);
  return canvas.ctx.ops;
}

const texts = (ops) => ops.filter((o) => o.op === 'text');
const fills = (ops) => ops.filter((o) => o.op === 'fill');
const images = (ops) => ops.filter((o) => o.op === 'image');
const withRound = (ops) => fills(ops).filter((o) => o.rounds.length);
const roundOf = (op) => op.rounds[0].round;
const isSheet = (r) => r[2] === POST_SW && r[4] === POST_SHEET_RADIUS;

/* The card's one hard rule, on both formats: the signature's top sits at least 96px
   below the sheet's bottom, and the sheet's shadow is part of its bottom. The band is
   the room between the format's top margin and the lowest the shadow may reach. */
const bandOf = (format) => (format === 'feed'
  ? { top: POST_FEED_TOP, floor: POST_FEED_SHEET_FLOOR, signTop: POST_FEED_SIGN_TOP }
  : { top: POST_SHEET_TOP, floor: POST_SHEET_FLOOR, signTop: POST_SIGN_TOP });
const clearOfSignature = (L, format) => bandOf(format).signTop - (L.sy + L.sh + POST_SHADOW_REACH);
const sheetInBand = (L, format) => {
  const { top, floor } = bandOf(format);
  return L.sy >= top && L.sy + L.sh <= floor;
};

/* ------------------------------------------------------------- the grid -- */

test('geometry: the lab’s numbers, to the pixel', () => {
  assert.deepEqual({ ...POST_CARD }, { w: 1080, h: 1920 });
  assert.deepEqual([POST_SX, POST_SW, POST_PAD, POST_CW], [72, 936, 60, 816]);
  assert.equal(POST_SHEET_RADIUS, 56);
  assert.deepEqual(POST_GHOSTS.map((g) => g.angle), [3.2, -6.4]);
  assert.deepEqual(POST_GHOSTS.map((g) => g.mix), [0.55, 0.25]);
  assert.deepEqual({ ...POST_SHADOW }, { colour: 'rgba(0,0,0,.28)', blur: 60, offsetY: 24 });
  assert.deepEqual([POST_HEAD_H, POST_AVATAR_R], [120, 52]);
  assert.equal(POST_AVATAR_RING, 6);
  assert.deepEqual([POST_PHOTO_MIN, POST_PHOTO_MAX, POST_PHOTO_GAP, POST_PHOTO_RADIUS], [400, 880, 40, 32]);
  assert.equal(POST_PHOTO_H, 640);   // the fallback when the picture's own size is unknown
  assert.deepEqual([POST_SHEET_TOP, POST_SHEET_FLOOR], [210, 1490]);
  assert.deepEqual([POST_SIGN_LEFT, POST_SIGN_RIGHT, POST_BASELINE], [96, 984, 1704]);
  assert.equal(POST_SIGN_URL_ALPHA, 0.75);
  // The signature's top is the handle's cap; the sheet keeps 96px clear of it, measured
  // from a shadow that reaches 24px down and 60px out.
  assert.equal(POST_SIGN_TOP, POST_BASELINE - 34);
  assert.equal(POST_SIGN_TOP, 1670);
  assert.equal(POST_SIGN_GAP, 96);
  assert.equal(POST_SHADOW_REACH, POST_SHADOW.offsetY + POST_SHADOW.blur);
  assert.equal(POST_SHADOW_REACH, 84);
  assert.equal(POST_SHEET_FLOOR, POST_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH);
  assert.equal(POST_BIG_MAX, 80);
  assert.deepEqual([POST_TYPE.big.maxLines, POST_TYPE.body.maxLines, POST_TYPE.photo.maxLines], [5, 11, 3]);
});

test('formats: the story is 9:16, the feed is 4:5, and the feed constants are the story’s at 2/3', () => {
  assert.deepEqual({ ...POST_FORMATS.story }, { w: 1080, h: 1920 });
  assert.deepEqual({ ...POST_FORMATS.feed }, { w: 1080, h: 1350 });
  assert.equal(POST_CARD.w, POST_FORMATS.story.w);
  assert.equal(POST_CARD.h, POST_FORMATS.story.h);
  assert.equal(POST_FORMATS.story.w / POST_FORMATS.story.h, 9 / 16);
  assert.equal(POST_FORMATS.feed.w / POST_FORMATS.feed.h, 4 / 5);
  assert.equal(POST_FEED_DROP, 570);
  assert.equal(POST_FEED_TOP, 120);                                   // the feed's own top margin
  // The feed's signature is measured from its own bottom edge, not carried up from the
  // story's: 1350 - 96.
  assert.equal(POST_FEED_BASELINE, 1254);
  assert.equal(POST_FEED_BASELINE, POST_FORMATS.feed.h - 96);
  assert.equal(POST_FEED_SIGN_TOP, POST_FEED_BASELINE - 34);
  assert.equal(POST_FEED_SHEET_FLOOR, POST_FEED_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH);
  assert.equal(POST_FEED_SHEET_FLOOR, 1040);
  assert.deepEqual([POST_FEED_PHOTO_MIN, POST_FEED_PHOTO_CAP, POST_FEED_PHOTO_H], [267, 525, 427]);
});

test('type: big at 80 characters and no photo, 11 lines otherwise, 3 over a photo', () => {
  const big = postType({ text: SHORT });
  assert.deepEqual([big.big, big.size, big.weight, big.lh, big.maxLines], [true, 112, 800, 1.02, 5]);
  assert.equal(postType({ text: 'a'.repeat(80) }).big, true);
  assert.equal(postType({ text: 'a'.repeat(81) }).big, false);

  const body = postType({ text: 'a'.repeat(81) });
  assert.deepEqual([body.big, body.size, body.weight, body.lh, body.maxLines], [false, 50, 500, 1.42, 11]);

  const photo = postType({ text: SHORT, photo: true });
  assert.deepEqual([photo.big, photo.size, photo.weight, photo.lh, photo.maxLines], [false, 54, 500, 1.3, 3]);
});

test('layout: the sheet’s height and top follow the lab’s formula', () => {
  const photo = postLayout({ lines: 3, photo: true });
  assert.equal(photo.sh, POST_PAD + POST_HEAD_H + 44 + POST_PHOTO_H + POST_PHOTO_GAP + 3 * 54 * 1.3 + POST_PAD);
  assert.equal(photo.sy, 263);
  assert.equal(photo.photoTop, 263 + POST_PAD + POST_HEAD_H + 44);
  assert.equal(photo.textTop, photo.photoTop + POST_PHOTO_H + POST_PHOTO_GAP);

  // A measured photo box is used as given; the fallback is the lab's 640.
  const measured = postLayout({ lines: 1, photo: true, photoH: POST_PHOTO_MAX });
  assert.equal(measured.photoH, POST_PHOTO_MAX);
  assert.equal(measured.sh, POST_PAD + POST_HEAD_H + 44 + POST_PHOTO_MAX + POST_PHOTO_GAP + 1 * 54 * 1.3 + POST_PAD);
  assert.equal(measured.textTop, measured.photoTop + POST_PHOTO_MAX + POST_PHOTO_GAP);
  assert.equal(postLayout({ lines: 1, photo: true }).photoH, POST_PHOTO_H);

  const big = postLayout({ lines: 2, big: true });
  assert.equal(big.sh, POST_PAD + POST_HEAD_H + 56 + 2 * 112 * 1.02 + POST_PAD);
  assert.equal(big.sy, 588);

  // The sheet never rises above 210 and never dips below its floor.
  assert.ok(postLayout({ lines: 0, big: true }).sy >= POST_SHEET_TOP);
  assert.ok(sheetInBand(postLayout({ lines: 11 }), 'story'));
});

test('layout: a sheet that fits is centred in its band, on each format', () => {
  for (const format of ['story', 'feed']) {
    const { top, floor } = bandOf(format);
    const centre = (top + floor) / 2;
    const cases = format === 'feed'
      ? [{ lines: 2, big: true }, { lines: 8 }, { lines: 1, photo: true, photoH: POST_FEED_PHOTO_CAP }]
      : [{ lines: 2, big: true }, { lines: 11 }, { lines: 1, photo: true, photoH: POST_PHOTO_MAX }];
    for (const c of cases) {
      const L = postLayout({ ...c, format });
      assert.ok(sheetInBand(L, format), `${format} ${JSON.stringify(c)}: ${L.sy}..${L.sy + L.sh} is outside ${top}..${floor}`);
      assert.ok(Math.abs(L.sy + L.sh / 2 - centre) <= 1, `${format} ${JSON.stringify(c)}: centre ${L.sy + L.sh / 2}, band ${centre}`);
    }
  }
});

test('photo box: the picture’s own aspect, kept between 400 and 880', () => {
  // 816 * h / w, rounded
  assert.equal(postPhotoHeight(900, 1600), POST_PHOTO_MAX);      // tall portrait: capped at 880
  assert.equal(postPhotoHeight(1600, 900), 459);                 // wide landscape: its own shape
  assert.equal(postPhotoHeight(1600, 400), POST_PHOTO_MIN);      // a panorama: floored at 400
  assert.equal(postPhotoHeight(816, 640), POST_PHOTO_H);         // the lab's own 4:3-ish box
  assert.equal(postPhotoHeight(1000, 1000), 816);                // square: 816 tall
  // No usable size: the lab's fallback.
  for (const bad of [[0, 0], [undefined, 10], [10, null], ['x', 'y']]) assert.equal(postPhotoHeight(...bad), POST_PHOTO_H);
});

test('feed photo box: the story’s minimum at 2/3, capped at 525', () => {
  assert.equal(postPhotoHeight(900, 1600, 'feed'), POST_FEED_PHOTO_CAP);   // tall: 1450 -> cap 525
  assert.equal(postPhotoHeight(900, 1600), POST_PHOTO_MAX);                // the story is untouched
  assert.equal(postPhotoHeight(1600, 900, 'feed'), 459);                   // its own shape, inside 267..525
  assert.equal(postPhotoHeight(1600, 400, 'feed'), POST_FEED_PHOTO_MIN);   // panorama: 204 floored at 267
  assert.equal(postPhotoHeight(1000, 1000, 'feed'), POST_FEED_PHOTO_CAP);  // square 816 capped at 525
  // No usable size: the feed’s own fallback, 640 at 2/3.
  for (const bad of [[0, 0], [undefined, 10], [10, null], ['x', 'y']]) assert.equal(postPhotoHeight(...bad, 'feed'), POST_FEED_PHOTO_H);
});

/* ------------------------------------------------------------ the words -- */

test('wrap: the lab’s word fill and its ellipsis, kept', () => {
  const g = { font: '', measureText: (s) => ({ width: Array.from(String(s)).length * 10 }) };
  const lines = wrapPost(g, 'hello world this is a long line of text', 100, 2);
  assert.deepEqual(lines, ['hello', 'world thi…']);
  for (const line of lines) assert.ok(g.measureText(line).width <= 100, `too wide: ${line}`);

  assert.deepEqual(wrapPost(g, '', 100, 3), []);
  assert.deepEqual(wrapPost(g, '   ', 100, 3), []);
  assert.deepEqual(wrapPost(g, 'anything', 100, 0), []);   // no room for a line: no text, no crash
});

test('render: the body wraps to the 11-line cap and ellipsizes', async () => {
  const ops = await draw({ post: { body: 'word '.repeat(80) } });
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.body.size);
  assert.equal(lines.length, 11);
  for (const line of lines) assert.ok(line.w <= POST_CW + 0.01, `"${line.text}" is ${line.w} wide`);
  // The lab trims characters off the last line, so only the lines above it are whole words.
  for (const line of lines.slice(0, 10)) assert.match(line.text, /^word( word)*$/, line.text);
  assert.ok(lines[10].text.endsWith('…'));
});

test('render: the big case caps at five lines and ellipsizes', async () => {
  const text = 'ab '.repeat(26).trim();             // 77 characters, over five lines at 112px
  assert.ok(text.length <= POST_BIG_MAX);
  const ops = await draw({ post: { body: text } });
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.big.size);
  assert.equal(lines.length, 5);
  for (const line of lines) assert.ok(line.w <= POST_CW + 0.01, `"${line.text}" is ${line.w} wide`);
  assert.ok(lines[4].text.endsWith('…'));
});

test('render: over a photo the words take three lines, no more', async () => {
  const ops = await draw({ post: { body: 'word '.repeat(60) }, photoSrc: PHOTO });
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.photo.size);
  assert.equal(lines.length, 3);
  for (const line of lines) assert.ok(line.w <= POST_CW + 0.01, `"${line.text}" is ${line.w} wide`);
  assert.ok(lines[2].text.endsWith('…'));
});

/* ------------------------------------------------------------ the sheet -- */

test('render: accent field, two ghosts and one paper sheet, in the lab’s order', async () => {
  const ops = await draw();
  const L = postLayout({ lines: 2, big: true });     // "the bee flies anyway." at 112px

  assert.deepEqual([ops[0].op, ops[0].x, ops[0].y, ops[0].w, ops[0].h, ops[0].fill],
    ['rect', 0, 0, 1080, 1920, MONO.accent_color]);

  const rotations = ops.filter((o) => o.op === 'rotate').map((o) => o.deg);
  assert.equal(rotations.length, 2);
  assert.ok(Math.abs(rotations[0] - 3.2) < 1e-9, `first ghost is ${rotations[0]}°`);
  assert.ok(Math.abs(rotations[1] + 6.4) < 1e-9, `second ghost is ${rotations[1]}°`);

  const ghosts = withRound(ops).filter((o) => roundOf(o)[0] === -POST_SW / 2 && isSheet(roundOf(o)));
  assert.equal(ghosts.length, 2);
  assert.deepEqual(ghosts.map((o) => roundOf(o)), [
    [-POST_SW / 2, -L.sh / 2, POST_SW, L.sh, POST_SHEET_RADIUS],
    [-POST_SW / 2, -L.sh / 2, POST_SW, L.sh, POST_SHEET_RADIUS],
  ]);
  assert.deepEqual(ghosts.map((o) => o.fill), [mixColour(MONO.card_color, MONO.accent_color, 0.55), mixColour(MONO.card_color, MONO.accent_color, 0.25)]);

  const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
  assert.deepEqual(roundOf(sheet), [POST_SX, L.sy, POST_SW, L.sh, POST_SHEET_RADIUS]);
  assert.equal(sheet.fill, MONO.card_color);
  assert.deepEqual(sheet.shadow, { colour: 'rgba(0,0,0,.28)', blur: 60, offsetY: 24 });
});

test('render: header disc with no avatar shows the initial, then name, handle at 60% and the date right-aligned', async () => {
  const ops = await draw();
  const L = postLayout({ lines: 2, big: true });
  const top = L.sy + POST_PAD;

  const disc = fills(ops).find((o) => o.arcs.length === 1 && o.arcs[0].r === POST_AVATAR_R);
  assert.deepEqual([disc.arcs[0].x, disc.arcs[0].y, disc.fill], [POST_SX + POST_PAD + POST_AVATAR_R, top + 60, MONO.accent_color]);

  const initial = texts(ops).find((t) => t.text === 'M');
  assert.deepEqual([initial.x, initial.y, initial.align, initial.baseline, initial.fill, initial.size],
    [POST_SX + POST_PAD + POST_AVATAR_R, top + 62, 'center', 'middle', onColour(MONO.accent_color), 52]);

  const firstName = texts(ops).find((t) => t.text === 'Maria Vlad');
  assert.deepEqual([firstName.x, firstName.y, firstName.fill, firstName.size], [POST_SX + POST_PAD + 132, top + 54, MONO.text_color, 44]);

  const headerHandle = texts(ops).filter((t) => t.text === '@maria.v')[0];
  assert.deepEqual([headerHandle.x, headerHandle.y, headerHandle.alpha, headerHandle.size], [POST_SX + POST_PAD + 132, top + 100, 0.6, 34]);

  const date = texts(ops).find((t) => t.text === '28 nov');
  assert.deepEqual([date.x, date.y, date.align], [POST_SX + POST_SW - POST_PAD, top + 54, 'right']);
});

test('render: a loaded avatar is clipped to a circle inside the disc, and no initial is drawn', async () => {
  const AVATAR = { width: 200, height: 200 };
  const ops = await draw({ avatarSrc: AVATAR });
  const L = postLayout({ lines: 2, big: true });
  const top = L.sy + POST_PAD;
  const cx = POST_SX + POST_PAD + POST_AVATAR_R;

  // The accent disc is still filled at the lab's radius, so it survives as a ring.
  const disc = fills(ops).find((o) => o.arcs.length === 1 && o.arcs[0].r === POST_AVATAR_R);
  assert.deepEqual([disc.arcs[0].x, disc.arcs[0].y, disc.fill], [cx, top + 60, MONO.accent_color]);

  // The face is clipped to a circle of R - RING, on the same centre.
  const faceClip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.r !== undefined));
  assert.ok(faceClip, 'the avatar is not clipped');
  const circle = faceClip.path.find((p) => p.r !== undefined);
  assert.deepEqual([circle.x, circle.y, circle.r], [cx, top + 60, POST_AVATAR_R - POST_AVATAR_RING]);

  // Cover crop: the bitmap covers the circle and is centred on it.
  const image = ops.find((o) => o.op === 'image');
  assert.equal(image.img, AVATAR);
  const d = 2 * (POST_AVATAR_R - POST_AVATAR_RING);
  assert.ok(image.w >= d && image.h >= d, `${image.w} x ${image.h} does not cover the face circle`);
  assert.ok(Math.abs(image.x + image.w / 2 - cx) < 1e-9, `face is ${image.x + image.w / 2} across, not ${cx}`);
  assert.ok(Math.abs(image.y + image.h / 2 - (top + 60)) < 1e-9, `face is ${image.y + image.h / 2} down, not ${top + 60}`);

  // No initial glyph: the centred, middle-baselined letter is the only such text on the card.
  assert.equal(texts(ops).filter((t) => t.align === 'center' && t.baseline === 'middle').length, 0);
  assert.equal(texts(ops).filter((t) => t.text === 'M').length, 0);

  // Nothing beside the disc moved: name, handle and date keep their baselines.
  const firstName = texts(ops).find((t) => t.text === 'Maria Vlad');
  assert.deepEqual([firstName.x, firstName.y, firstName.size], [POST_SX + POST_PAD + 132, top + 54, 44]);
  const headerHandle = texts(ops).filter((t) => t.text === '@maria.v')[0];
  assert.deepEqual([headerHandle.x, headerHandle.y, headerHandle.alpha], [POST_SX + POST_PAD + 132, top + 100, 0.6]);
  const date = texts(ops).find((t) => t.text === '28 nov');
  assert.deepEqual([date.x, date.y, date.align], [POST_SX + POST_SW - POST_PAD, top + 54, 'right']);
});

test('render: an avatar that fails to load falls back to the initial', async () => {
  // A zero-sized object is what a broken <img> looks like to asImage(): no face, no throw.
  const ops = await draw({ avatarSrc: { width: 0, height: 0 } });
  const L = postLayout({ lines: 2, big: true });
  const top = L.sy + POST_PAD;

  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  assert.equal(ops.filter((o) => o.op === 'clip').length, 0);
  const initial = texts(ops).find((t) => t.text === 'M');
  assert.deepEqual([initial.x, initial.y, initial.align, initial.baseline, initial.size],
    [POST_SX + POST_PAD + POST_AVATAR_R, top + 62, 'center', 'middle', 52]);
});

test('render: the signature sits on 1704, on the accent, and no Imprint is drawn', async () => {
  const ops = await draw();
  const [handle, url] = texts(ops).filter((t) => t.y === POST_BASELINE);

  assert.equal(handle.text, '@maria.v');
  assert.deepEqual([handle.x, handle.align, handle.fill, handle.size], [POST_SIGN_LEFT, 'left', onColour(MONO.accent_color), 34]);

  assert.equal(url.text, 'app.fiiyou.online/maria.v');
  assert.deepEqual([url.x, url.align, url.fill, url.size, url.alpha], [POST_SIGN_RIGHT, 'right', onColour(MONO.accent_color), 28, 0.75]);

  // The scaffold's Imprint (tick/rule/hairline at 1600..1660) is gone from this card.
  const imprint = fills(ops).filter((o) => o.rounds.length && o.rounds[0].round[1] >= 1600 && o.rounds[0].round[1] < 1660);
  assert.equal(imprint.length, 0);
});

test('render: the photo is whole inside the rounded box, never cropped', async () => {
  const ops = await draw({
    post: { body: 'first snow in Beiuș, 7am, nobody up yet', created_at: '2026-12-01T12:00:00Z' },
    author: { handle: 'ioana', displayName: 'Ioana P.' },
    photoSrc: PHOTO,
  });
  // The box is the picture's own shape: 816 * 1200 / 1600 = 612.
  const height = postPhotoHeight(PHOTO.width, PHOTO.height);
  assert.equal(height, 612);
  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
  assert.ok(clip, 'the photo is not clipped');
  const [x, y, w, h, r] = clip.path[0].round;
  assert.deepEqual([x, w, h, r], [POST_SX + POST_PAD, POST_CW, height, POST_PHOTO_RADIUS]);
  assert.equal(y, postLayout({ lines: 2, photo: true, photoH: height }).photoTop);

  // Nothing is painted flat behind the picture: the box opens on the backdrop.
  const flat = fills(ops).find((o) => o.rounds.length && roundOf(o)[2] === POST_CW && roundOf(o)[3] === height);
  assert.equal(flat, undefined, 'the photo box is still filled with a flat frame');

  // Contained, not cover-cropped: the last picture drawn fits inside the box, on its centre.
  const image = images(ops).at(-1);
  assert.equal(image.img, PHOTO);
  assert.ok(image.w <= w + 1e-9 && image.h <= h + 1e-9, `${image.w} x ${image.h} is larger than the ${w} x ${h} box`);
  assert.ok(Math.abs(image.w - w) < 1, `the width is not filled: ${image.w} of ${w}`);
  assert.ok(Math.abs(image.x + image.w / 2 - (x + w / 2)) < 1e-9);
  assert.ok(Math.abs(image.y + image.h / 2 - (y + h / 2)) < 1e-9);
});

test('render: a tall photo is letterboxed at 880, whole, and the words give way to one line', async () => {
  const TALL = { width: 900, height: 1600 };
  const ops = await draw({ post: { body: 'word '.repeat(60), created_at: '2026-12-01T12:00:00Z' }, photoSrc: TALL });

  assert.equal(postPhotoHeight(TALL.width, TALL.height), POST_PHOTO_MAX);
  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
  const [x, y, w, h] = clip.path[0].round;
  assert.deepEqual([x, w, h], [POST_SX + POST_PAD, POST_CW, POST_PHOTO_MAX]);

  // Whole picture: scaled to the box's height, narrower than the box, centred in it.
  const image = images(ops).at(-1);
  assert.ok(Math.abs(image.h - h) < 1e-9, `photo drawn ${image.h} tall in a ${h} box`);
  assert.equal(Math.round(image.w), Math.round((900 * h) / 1600));
  assert.ok(image.w < w);
  assert.ok(Math.abs(image.x + image.w / 2 - (x + w / 2)) < 1e-9, 'the letterbox is not centred');

  // An 880px box leaves one caption line inside the band: the words are cut, ellipsized,
  // and the sheet still clears the signature by its 96px.
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.photo.size);
  assert.equal(lines.length, 1);
  assert.ok(lines[0].text.endsWith('…'));
  const L = postLayout({ lines: 1, photo: true, photoH: POST_PHOTO_MAX });
  assert.equal(y, L.photoTop);
  assert.ok(sheetInBand(L, 'story'), `the sheet runs to ${L.sy + L.sh}`);
  assert.ok(clearOfSignature(L, 'story') >= POST_SIGN_GAP, `only ${clearOfSignature(L, 'story')}px clear`);
});

test('render: a wide photo keeps its own shape, and a panorama is letterboxed too', async () => {
  const boxOf = async (src) => {
    const ops = await draw({ photoSrc: src });
    const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
    return { box: clip.path[0].round, image: images(ops).at(-1) };
  };
  const wide = await boxOf({ width: 1600, height: 900 });
  assert.equal(wide.box[3], 459);                                   // 816 * 900 / 1600
  assert.ok(Math.abs(wide.image.h - 459) < 1 && Math.abs(wide.image.w - POST_CW) < 1, 'a wide photo is not drawn whole');

  const pano = await boxOf({ width: 1600, height: 400 });
  assert.equal(pano.box[3], POST_PHOTO_MIN);
  assert.ok(Math.abs(pano.image.h - 204) < 1, `a panorama is not whole: drawn ${pano.image.h} tall`);
  assert.ok(Math.abs(pano.image.w - POST_CW) < 1);
});

/* ------------------------------------------------------- the photo wash -- */

test('render: a tall and a wide photo each sit on their own blurred backdrop, drawn first', async () => {
  for (const [name, src, boxH] of [
    ['tall', { width: 900, height: 1600 }, POST_PHOTO_MAX],
    ['wide', { width: 1600, height: 900 }, 459],
  ]) {
    noFilter = false;
    const ops = await draw({ post: { body: 'first snow, 7am', created_at: '2026-12-01T12:00:00Z' }, photoSrc: src });
    const imgs = images(ops);
    assert.equal(imgs.length, 2, `${name}: expected a backdrop and the picture, got ${imgs.length} images`);
    const [backdrop, whole] = imgs;

    // The box, and the backdrop's own over-scanned rectangle around it.
    const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
    const [x, y, w, hgt] = clip.path[0].round;
    assert.deepEqual([x, w, hgt], [POST_SX + POST_PAD, POST_CW, boxH], `${name}: the photo box changed shape`);
    const { blur, dim } = POST_PHOTO_BACKDROP;
    const bx = x - blur, by = y - blur, bw = w + blur * 2, bh = hgt + blur * 2;

    // The blurred backdrop is the picture itself, cover-cropped, and it is first.
    assert.equal(backdrop.img, src, `${name}: the backdrop is not the picture`);
    assert.equal(backdrop.filter, `blur(${blur}px)`, `${name}: the backdrop is not blurred`);
    assert.ok(ops.indexOf(backdrop) < ops.indexOf(whole), `${name}: the backdrop is drawn after the picture`);
    assert.ok(backdrop.w >= bw - 1e-9 && backdrop.h >= bh - 1e-9, `${name}: the backdrop leaves ${backdrop.w} x ${backdrop.h} of a ${bw} x ${bh} box`);
    assert.ok(Math.abs(backdrop.w / backdrop.h - src.width / src.height) < 1e-9, `${name}: the backdrop is stretched, not cropped`);
    assert.ok(Math.abs(backdrop.x + backdrop.w / 2 - (bx + bw / 2)) < 1e-9, `${name}: the backdrop is not centred across`);
    assert.ok(Math.abs(backdrop.y + backdrop.h / 2 - (by + bh / 2)) < 1e-9, `${name}: the backdrop is not centred down`);

    // Dimmed, so the whole picture on top reads: the feed's brightness(.55).
    const shade = ops.find((o) => o.op === 'rect' && o.fill === `rgba(0,0,0,${dim})`);
    assert.ok(shade, `${name}: the backdrop is not dimmed`);
    assert.ok(ops.indexOf(shade) > ops.indexOf(backdrop) && ops.indexOf(shade) < ops.indexOf(whole), `${name}: the dim is not between the two`);
    assert.ok(shade.x <= bx + 1e-9 && shade.y <= by + 1e-9 && shade.x + shade.w >= bx + bw - 1e-9 && shade.y + shade.h >= by + bh - 1e-9, `${name}: the dim does not cover the backdrop`);

    // Then the sharp, whole picture, contained and centred: never cropped.
    assert.equal(whole.img, src, `${name}: the whole picture is missing`);
    assert.equal(whole.filter, 'none', `${name}: the whole picture is blurred too`);
    assert.ok(whole.w <= w + 1e-9 && whole.h <= hgt + 1e-9, `${name}: the picture is larger than its box`);
    assert.ok(Math.abs(whole.x + whole.w / 2 - (x + w / 2)) < 1e-9 && Math.abs(whole.y + whole.h / 2 - (y + hgt / 2)) < 1e-9, `${name}: the picture is not centred in its box`);

    // Nothing flat is painted behind it: the old grey frame is gone for good.
    assert.equal(fills(ops).some((o) => o.rounds.length && roundOf(o)[2] === POST_CW), false, `${name}: the photo box is still filled`);
    assert.equal(ops.some((o) => o.fill === mixColour(MONO.card_color, MONO.text_color, 0.08)), false, `${name}: the grey frame is still drawn`);
  }
});

test('render: without ctx.filter the backdrop comes from a shrunken picture, same wash', async () => {
  noFilter = true;   // Safari before 17: the filter assignment reads back undefined
  try {
    const src = { width: 900, height: 1600 };
    const ops = await draw({ photoSrc: src });
    const [backdrop, whole] = images(ops);
    assert.equal(backdrop.filter, 'none', 'a blur filter was used on a canvas that has none');
    assert.notEqual(backdrop.img, src, 'the backdrop is the full-size picture: it is not blurred');
    assert.equal(backdrop.img.width, Math.round(900 / POST_PHOTO_SHRINK));
    assert.equal(backdrop.img.height, Math.round(1600 / POST_PHOTO_SHRINK));
    assert.equal(whole.img, src);
    assert.equal(whole.filter, 'none');
  } finally { noFilter = false; }
});

test('render: no photo means no photo block and the text-only layout', async () => {
  const ops = await draw({ photoSrc: null });
  assert.equal(ops.filter((o) => o.op === 'image').length, 0);
  const photoClip = ops.filter((o) => o.op === 'clip');
  assert.equal(photoClip.length, 0);
  // The short post is set big, not over three photo lines.
  const bodyLines = texts(ops).filter((t) => t.size === POST_TYPE.big.size);
  assert.equal(bodyLines.length, 2);
  assert.deepEqual(bodyLines.map((t) => t.text), ['the bee flies', 'anyway.']);
});

/* -------------------------------------------------------------- the feed -- */

test('feed: the layout centres the sheet in the 120..1040 band', () => {
  const short = postLayout({ lines: 2, big: true, format: 'feed' });
  assert.equal(Math.round(short.sy + short.sh / 2), (POST_FEED_TOP + POST_FEED_SHEET_FLOOR) / 2);   // 580
  assert.ok(sheetInBand(short, 'feed'));

  const long = postLayout({ lines: 8, format: 'feed' });   // the most the band holds
  assert.ok(Math.abs(long.sy + long.sh / 2 - 580) <= 1, `centre is ${long.sy + long.sh / 2}`);
  assert.ok(sheetInBand(long, 'feed'), `the sheet runs to ${long.sy + long.sh}`);

  // The story's own band does not move with it.
  assert.equal(postLayout({ lines: 3, photo: true }).sy, 263);
  assert.equal(postLayout({ lines: 2, big: true }).sy, 588);
});

test('feed: the canvas is 1080 x 1350 and the accent field fills it', async () => {
  const ops = await draw({ format: 'feed' });
  assert.deepEqual([ops[0].op, ops[0].x, ops[0].y, ops[0].w, ops[0].h, ops[0].fill],
    ['rect', 0, 0, 1080, 1350, MONO.accent_color]);

  const L = postLayout({ lines: 2, big: true, format: 'feed' });
  const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
  assert.deepEqual(roundOf(sheet), [POST_SX, L.sy, POST_SW, L.sh, POST_SHEET_RADIUS]);
  assert.ok(sheetInBand(L, 'feed'));

  // The two ghosts are still behind the sheet, at the story's width and angles.
  assert.equal(withRound(ops).filter((o) => roundOf(o)[0] === -POST_SW / 2).length, 2);
});

test('feed: the signature is at 1254, the story’s stays at 1704', async () => {
  const feed = texts(await draw({ format: 'feed' })).filter((t) => t.y === POST_FEED_BASELINE);
  assert.equal(feed.length, 2);
  assert.deepEqual(feed.map((t) => t.text), ['@maria.v', 'app.fiiyou.online/maria.v']);
  for (const t of feed) assert.ok(t.y > 0 && t.y < POST_FORMATS.feed.h);

  const story = texts(await draw());
  assert.equal(story.filter((t) => t.y === POST_BASELINE).length, 2);
  assert.equal(story.filter((t) => t.y === POST_FEED_BASELINE).length, 0);

  // The signature's top — the handle's cap — is the top the sheet must clear.
  const [handle] = feed;
  assert.equal(handle.y - handle.size, POST_FEED_SIGN_TOP);
  assert.ok(POST_FORMATS.feed.h - handle.y >= 96, 'the feed signature is closer than 96px to the edge');
});

test('feed: a tall photo keeps its cap, one caption line, and clears the signature', async () => {
  const TALL = { width: 900, height: 1600 };
  const ops = await draw({ format: 'feed', post: { body: 'word '.repeat(60) }, photoSrc: TALL });
  assert.equal(postPhotoHeight(TALL.width, TALL.height, 'feed'), POST_FEED_PHOTO_CAP);

  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
  const [x, y, w, h] = clip.path[0].round;
  assert.deepEqual([x, w, h], [POST_SX + POST_PAD, POST_CW, POST_FEED_PHOTO_CAP]);
  assert.ok(h >= POST_FEED_PHOTO_MIN, `the photo box is only ${h} tall`);
  assert.ok(y >= POST_FEED_TOP, `the photo box starts at ${y}`);
  assert.ok(y + h <= POST_FEED_SHEET_FLOOR, `the photo box runs to ${y + h}`);

  const lines = texts(ops).filter((t) => t.size === POST_TYPE.photo.size);
  const L = postLayout({ lines: lines.length, photo: true, photoH: POST_FEED_PHOTO_CAP, format: 'feed' });
  assert.equal(y, L.photoTop);
  assert.ok(sheetInBand(L, 'feed'), `the sheet runs to ${L.sy + L.sh}`);
  assert.ok(clearOfSignature(L, 'feed') >= POST_SIGN_GAP, `only ${clearOfSignature(L, 'feed')}px clear`);

  // The tall box takes most of the short canvas: the words are ellipsized to one line.
  assert.equal(lines.length, 1);
  assert.ok(lines[0].text.endsWith('…'));
  assert.ok(lines.at(-1).y < POST_FEED_SIGN_TOP, `the last caption sits at ${lines.at(-1).y}`);
});

test('feed: a wide photo keeps its own shape inside the band', async () => {
  const ops = await draw({ format: 'feed', post: { body: 'first snow, 7am' }, photoSrc: { width: 1600, height: 900 } });
  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
  const [x, y, w, h] = clip.path[0].round;
  assert.deepEqual([x, w, h], [POST_SX + POST_PAD, POST_CW, 459]);   // 816 * 900 / 1600
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.photo.size);
  const L = postLayout({ lines: lines.length, photo: true, photoH: h, format: 'feed' });
  assert.equal(y, L.photoTop);
  assert.ok(sheetInBand(L, 'feed'), `the sheet runs to ${L.sy + L.sh}`);
  assert.ok(clearOfSignature(L, 'feed') >= POST_SIGN_GAP);
});

test('feed: long text wraps to the feed’s budget, ellipsized, never past the canvas', async () => {
  const ops = await draw({ format: 'feed', post: { body: 'word '.repeat(120) } });
  const lines = texts(ops).filter((t) => t.size === POST_TYPE.body.size);
  assert.equal(lines.length, 8);   // the sheet's band cuts the ladder back from the lab's 11
  for (const line of lines) assert.ok(line.y > 0 && line.y < POST_FEED_SIGN_TOP, `"${line.text}" sits at ${line.y}`);

  const L = postLayout({ lines: lines.length, format: 'feed' });
  assert.ok(sheetInBand(L, 'feed'), `the sheet runs to ${L.sy + L.sh}`);
  assert.ok(clearOfSignature(L, 'feed') >= POST_SIGN_GAP, `only ${clearOfSignature(L, 'feed')}px clear`);
  assert.ok(L.textBottom <= L.sy + L.sh - POST_PAD, `the words end at ${L.textBottom}, the sheet at ${L.sy + L.sh}`);

  const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
  assert.ok(roundOf(sheet)[1] + roundOf(sheet)[3] <= POST_FORMATS.feed.h);
  assert.ok(lines.at(-1).text.endsWith('…'));
});

/* ------------------------------------------------- the signature clearance -- */

/* The five cases the card must hold on both formats. Each is the render's own budget:
   the panel of words the band leaves, with the box postPhotoHeight() hands it. */
const CASES = [
  ['short post, no photo', { post: { body: SHORT }, photoSrc: null }],
  ['long post, no photo', { post: { body: 'word '.repeat(120) }, photoSrc: null }],
  ['tall photo', { post: { body: 'word '.repeat(60) }, photoSrc: { width: 900, height: 1600 } }],
  ['wide photo', { post: { body: 'first snow, 7am, the light off the water' }, photoSrc: { width: 1600, height: 900 } }],
  ['photo, no words', { post: { body: '' }, photoSrc: { width: 1000, height: 1000 } }],
];

test('signature: the sheet clears it by 96px on both formats, shadow included', async () => {
  for (const format of ['story', 'feed']) {
    for (const [name, post] of CASES) {
      const ops = await draw({ format, ...post });
      const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
      const [, sy, , sh] = roundOf(sheet);
      const { floor, signTop } = bandOf(format);
      const clear = signTop - (sy + sh + POST_SHADOW_REACH);

      assert.ok(clear >= POST_SIGN_GAP, `${format} ${name}: the sheet ends ${clear}px above the signature's top`);
      assert.ok(sy >= bandOf(format).top, `${format} ${name}: the sheet starts at ${sy}`);
      assert.ok(sy + sh <= floor, `${format} ${name}: the sheet runs to ${sy + sh}`);

      // The signature itself: on the accent, above the canvas's bottom edge, and inside it.
      const sign = texts(ops).filter((t) => t.y === (format === 'feed' ? POST_FEED_BASELINE : POST_BASELINE));
      assert.equal(sign.length, 2, `${format} ${name}: no signature`);
      const drawnTop = Math.min(...sign.map((t) => t.y - t.size));
      assert.equal(drawnTop, signTop, `${format} ${name}: the signature's top is ${drawnTop}`);
      assert.ok(signTop - (sy + sh + POST_SHADOW_REACH) >= POST_SIGN_GAP, `${format} ${name}: the sheet is too close`);
      for (const t of sign) {
        assert.equal(t.fill, onColour(MONO.accent_color), `${format} ${name}: "${t.text}" is not on the accent`);
        assert.ok(t.x > 0 && t.x < POST_FORMATS[format].w, `${format} ${name}: "${t.text}" is off the canvas`);
        assert.ok(t.y < POST_FORMATS[format].h, `${format} ${name}: "${t.text}" is off the canvas`);
      }
    }
  }
});

test('signature: no caption reaches the signature area, and a long one ellipsizes', async () => {
  for (const format of ['story', 'feed']) {
    const ops = await draw({ format, post: { body: 'word '.repeat(120) } });
    const bodyLines = texts(ops).filter((t) => t.size === POST_TYPE.body.size);
    assert.ok(bodyLines.length > 1, `${format}: the long post lost its words`);
    assert.ok(bodyLines.at(-1).text.endsWith('…'), `${format}: the last line is not ellipsized`);

    // Every glyph box — the baseline plus its descent — sits inside the sheet's padding
    // and well above the signature's top.
    const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
    const [, sy, , sh] = roundOf(sheet);
    for (const t of bodyLines) {
      assert.ok(t.y + t.size * 0.25 < sy + sh - POST_PAD + 1, `${format}: "${t.text}" overflows the sheet`);
      assert.ok(t.y + t.size * 0.25 < bandOf(format).signTop - POST_SIGN_GAP, `${format}: "${t.text}" reaches the signature`);
    }
  }
});

test('story: the default pose keeps its canvas and its signature', async () => {
  const canvas = await renderPostCard({
    post: { body: SHORT, created_at: '2026-11-28T12:00:00Z' }, author, theme: MONO, photoSrc: null,
  });
  assert.deepEqual([canvas.width, canvas.height], [1080, 1920]);
  assert.equal(texts(canvas.ctx.ops).filter((t) => t.y === POST_BASELINE).length, 2);
});

/* ------------------------------------------------------------- the theme -- */

test('theme: accent, paper and ink are the app’s three inputs, used raw', async () => {
  for (const theme of [MONO, CREAM, LOUD]) {
    const ops = await draw({ theme });
    const pal = postPalette(theme);
    assert.deepEqual(pal, { accent: theme.accent_color, paper: theme.card_color, ink: theme.text_color });

    const field = ops.find((o) => o.op === 'rect' && o.w === 1080 && o.h === 1920);
    assert.equal(field.fill, theme.accent_color);

    const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
    assert.equal(sheet.fill, theme.card_color);

    const name = texts(ops).find((t) => t.text === 'Maria Vlad');
    assert.equal(name.fill, theme.text_color);
  }
  // A missing or unusable theme prints the lab’s mono sheet.
  const fallback = postPalette({ card_color: 'hotpink', text_color: '', accent_color: 'nope' });
  assert.deepEqual(fallback, postPalette({}));
  assert.deepEqual(fallback, { accent: '#c8141f', paper: '#141414', ink: '#f2f2f2' });
});

test('theme: onColour keeps the lab’s 0.4 luminance rule', () => {
  assert.equal(onColour('#c6ff3d'), '#111111');   // loud: light accent -> black
  assert.equal(onColour('#f4efe6'), '#111111');   // cream paper is light too
  assert.equal(onColour('#2a4bff'), '#ffffff');   // cream accent is dark -> white
  assert.equal(onColour('#c8141f'), '#ffffff');   // mono accent -> white
});

test('the ghost mix is the lab’s mix(), rounded to hex', () => {
  assert.equal(mixColour('#141414', '#c8141f', 0.55), '#77141a');
  assert.equal(mixColour('#141414', '#c8141f', 0.25), '#411417');
});

/* ------------------------------------------------------- the background -- */

/* The lab's relative luminance, the one onColour() measures with, so the tints can be
   pinned without exporting it: type on a field under 0.4 lum is white. */
const luminanceOf = (hex) => {
  const n = parseInt(String(hex).slice(1), 16);
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
};

test('background: two modes, accent first, and six mono tints', () => {
  assert.deepEqual([...POST_BACKGROUND_MODES], ['accent', 'mono']);
  assert.equal(POST_MONO_TINTS.length, 6);
  assert.equal(new Set(POST_MONO_TINTS).size, 6, 'two tints are the same colour');
  for (const tint of POST_MONO_TINTS) assert.match(tint, /^#[0-9a-f]{6}$/, `${tint} is not a 6-digit hex`);
});

test('background: every mono tint is dark (luminance below 0.25) and none is white or near-white', () => {
  for (const tint of POST_MONO_TINTS) {
    assert.ok(luminanceOf(tint) < 0.25, `${tint} is too light: luminance ${luminanceOf(tint)}`);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
    assert.ok(Math.max(r, g, b) < 200, `${tint} is near-white`);
    assert.notEqual(`${r}${g}${b}`, 'ffffff');
    assert.equal(onColour(tint), '#ffffff', `${tint} would print black on the field`);
  }
});

test('background: accent is the default, and the tint is ignored there', () => {
  const pal = postPalette(MONO);
  assert.deepEqual(postBackground({}), { mode: 'accent', tint: null, field: pal.accent, onField: '#ffffff' });
  assert.deepEqual(postBackground({ mode: 'accent', tint: '#24503a' }), postBackground({}));
  // An unusable accent falls back the way postPalette() does.
  assert.equal(postBackground({ accent: 'nope' }).field, '#c8141f');
});

test('background: mono fields with the tint and mixes the paper into it for the ghosts', async () => {
  for (const format of ['story', 'feed']) {
    for (const tint of [POST_MONO_TINTS[0], POST_MONO_TINTS[1], POST_MONO_TINTS[2]]) {
      const { w, h } = POST_FORMATS[format];
      const ops = await draw({ format, background: 'mono', tint });
      const field = ops.find((o) => o.op === 'rect' && o.w === w && o.h === h);
      assert.equal(field.fill, tint, `${format}: the field is not the tint`);

      const ghosts = withRound(ops).filter((o) => roundOf(o)[0] === -POST_SW / 2);
      assert.deepEqual(ghosts.map((o) => o.fill), [
        mixColour(MONO.card_color, tint, POST_GHOSTS[0].mix),
        mixColour(MONO.card_color, tint, POST_GHOSTS[1].mix),
      ], `${format}: the ghosts do not mix the paper into the tint`);

      // The sheet is still the theme's paper, and the words still the theme's ink.
      const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
      assert.equal(sheet.fill, MONO.card_color);
      assert.equal(texts(ops).find((t) => t.text === 'Maria Vlad').fill, MONO.text_color);
    }
  }
});

test('background: mono prints the field’s own contrast colour, and never the accent', async () => {
  for (const format of ['story', 'feed']) {
    for (const tint of POST_MONO_TINTS) {
      const ops = await draw({ format, background: 'mono', tint });
      const on = onColour(tint);

      // The signature takes the field's colour, both lines.
      const sign = texts(ops).filter((t) => t.y === (format === 'feed' ? POST_FEED_BASELINE : POST_BASELINE));
      assert.equal(sign.length, 2, `${format}: no signature`);
      for (const t of sign) assert.equal(t.fill, on, `${format} ${tint}: "${t.text}" is not on the field`);

      // The header disc too: it is the field, with the initial in the field's colour.
      const disc = fills(ops).find((o) => o.arcs.length === 1 && o.arcs[0].r === POST_AVATAR_R);
      assert.equal(disc.fill, tint);
      assert.equal(texts(ops).find((t) => t.text === 'M').fill, on);

      // No accent anywhere: not in a fill, not in type, on either format.
      const accent = MONO.accent_color.toLowerCase();
      for (const o of ops) {
        for (const key of ['fill']) if (o[key]) assert.notEqual(String(o[key]).toLowerCase(), accent, `${format} ${tint}: the accent is still drawn (${o.op})`);
      }
    }
  }
});

test('background: an unusable tint falls back to the first, an unknown mode to accent', async () => {
  const fallback = postBackground({ mode: 'mono', tint: 'nope' });
  assert.deepEqual(fallback, { mode: 'mono', tint: POST_MONO_TINTS[0], field: POST_MONO_TINTS[0], onField: '#ffffff' });
  assert.equal(postBackground({ mode: 'mono' }).tint, POST_MONO_TINTS[0]);

  const ops = await draw({ background: 'mono', tint: 'hotpink' });
  assert.equal(ops.find((o) => o.op === 'rect' && o.w === 1080 && o.h === 1920).fill, POST_MONO_TINTS[0]);

  // An unknown mode is the default card, tint and all.
  const accent = await draw({ background: 'spotty', tint: POST_MONO_TINTS[1] });
  assert.equal(accent.find((o) => o.op === 'rect' && o.w === 1080 && o.h === 1920).fill, MONO.accent_color);
});

test('background: mono keeps the photo block and the sheet’s clearance exactly as they are', async () => {
  const ops = await draw({ background: 'mono', tint: POST_MONO_TINTS[1], photoSrc: PHOTO });
  const clip = ops.find((o) => o.op === 'clip' && o.path.some((p) => p.round));
  const [x, y, w, h] = clip.path[0].round;
  assert.deepEqual([x, w, h], [POST_SX + POST_PAD, POST_CW, postPhotoHeight(PHOTO.width, PHOTO.height)]);
  assert.equal(y, postLayout({ lines: 1, photo: true, photoH: h }).photoTop);   // "the bee flies anyway." over a photo

  const sheet = withRound(ops).find((o) => roundOf(o)[0] === POST_SX && isSheet(roundOf(o)));
  const [, sy, , sh] = roundOf(sheet);
  assert.ok(POST_SIGN_TOP - (sy + sh + POST_SHADOW_REACH) >= POST_SIGN_GAP, 'the sheet is too close to the signature');
});

/* --------------------------------------------------------- determinism -- */

test('the same card rendered twice is the same picture', async () => {
  const a = await draw();
  const b = await draw();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});
