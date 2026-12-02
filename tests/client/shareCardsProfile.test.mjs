import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CARD_W, CARD_H, SAFE_TOP, SAFE_BOT, MARGIN_X, COL_W, CONTENT_END,
  IMPRINT_TICK, IMPRINT_RULE, IMPRINT_HAIRLINE, IMPRINT_LINE, IMPRINT_BASELINE,
  NEUTRAL, TYPE_SCALE, fontFor, paletteFor, ellipsize, wrapLines,
} from '../../src/ui/shareCards/scaffold.js';
import {
  profileLayout, fitDisplay, stickerBoxes, STICKER_CLIP, STICKER_MAX, STICKER_SCALE,
  editionDate, editionNumber, editionLine, renderProfileCard,
} from '../../src/ui/shareCards/profile.js';

/* The PROFILE card (docs/SHARE_CARDS.md §6a) on the shared scaffold. No canvas and no DOM:
   the geometry is a pure function, and every piece of type is fitted through the scaffold's
   helpers against a stub measurer, so the boxes and the fitting are checked without a browser. */

/* The spec's measurer: 0.55 em per character at whatever size the current font carries. */
function makeMeasure() {
  const state = { font: '' };
  const g = {
    get font() { return state.font; },
    set font(v) { state.font = v; },
    measureText(s) {
      const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1]) || 16;
      return { width: Array.from(String(s)).length * size * 0.55 };
    },
  };
  return g;
}

/* WCAG 2.2 luminance, written out here on purpose: the sheet is judged by the standard, not by
   the module's own copy of the same maths. */
const luminance = (h) => {
  const n = parseInt(h.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

const boxText = (r) => `${r.x},${r.y} ${r.w}x${r.h}`;
const inside = (r, frame) => r.x >= frame.x && r.y >= frame.y
  && r.x + r.w <= frame.x + frame.w && r.y + r.h <= frame.y + frame.h;

const PHOTO = profileLayout({ hasPhoto: true });
const PLAIN = profileLayout({ hasPhoto: false });

/* ------------------------------------------------------------------ geometry */

test('profile: the §6a boxes with a photo, exact to the pixel', () => {
  assert.deepEqual(PHOTO.portrait, { x: 96, y: 326, w: 888, h: 848 }, boxText(PHOTO.portrait));
  assert.deepEqual(PHOTO.name, { x: 96, y: 1222, w: 888, h: 216 }, boxText(PHOTO.name));
  assert.equal(PHOTO.bio, null);                               // the bio is hidden when a plate exists
  assert.deepEqual(PHOTO.handle, { x: 96, y: 1450, w: 888, h: 48 }, boxText(PHOTO.handle));
  assert.deepEqual(PHOTO.edition, { x: 96, y: 190, w: 888, h: 40 }, boxText(PHOTO.edition));
  assert.deepEqual(PHOTO.stickerOrigin, { x: 136, y: 1134 });   // 40px inside the plate's bottom-left
  assert.deepEqual([PHOTO.paper.w, PHOTO.paper.h], [CARD_W, CARD_H]);
});

test('profile: no photo is a different card, not a gap', () => {
  assert.equal(PLAIN.portrait, null);
  assert.deepEqual(PLAIN.name, { x: 96, y: 326, w: 888, h: 424 }, boxText(PLAIN.name));   // up to 3 lines at 96
  assert.deepEqual(PLAIN.bio, { x: 96, y: 810, w: 888, h: 576 }, boxText(PLAIN.bio));     // T1, 8 lines
  assert.deepEqual(PLAIN.handle, { x: 96, y: 1450, w: 888, h: 48 }, boxText(PLAIN.handle));
  assert.deepEqual(PLAIN.stickerOrigin, { x: 96, y: 1402 });   // left of the handle line
});

test('profile: the edition line is the scaffold header, and the geometry is one column', () => {
  for (const L of [PHOTO, PLAIN]) {
    assert.deepEqual(L.header, L.edition);
    assert.equal(L.edition.y, SAFE_TOP);
    assert.equal(L.content.y, SAFE_TOP);
    assert.equal(L.content.h, 1314);                            // 190 -> 1504, §6.0
    assert.equal(L.content.y + L.content.h, CONTENT_END);
    for (const r of [L.edition, L.name, L.handle, L.bio].filter(Boolean)) {
      assert.equal(r.x, MARGIN_X);
      assert.equal(r.w, COL_W);
    }
  }
});

test('profile: every box that carries type is in the safe band and off the 60px edge', () => {
  for (const L of [PHOTO, PLAIN]) {
    for (const r of [L.edition, L.name, L.bio, L.handle].filter(Boolean)) {
      assert.ok(r.y >= SAFE_TOP, `${boxText(r)} enters the top band`);
      assert.ok(r.y + r.h <= SAFE_BOT, `${boxText(r)} enters the bottom band`);
      assert.ok(r.y + r.h <= CONTENT_END, `${boxText(r)} runs past the content band`);
      assert.ok(r.x >= 60 && r.x + r.w <= CARD_W - 60, `${boxText(r)} breaks the 60px edge rule`);
    }
    assert.ok(L.portrait === null || L.portrait.y + L.portrait.h <= SAFE_BOT);
    assert.ok(L.portrait === null || L.portrait.y + L.portrait.h <= L.name.y, 'the plate runs into the name');
  }
});

test('profile: the plate may leave the column but never the sheet or the bottom band', () => {
  const plate = PHOTO.portrait;
  assert.ok(plate.x >= 0 && plate.x + plate.w <= CARD_W, 'the plate leaves the sheet sideways');
  assert.ok(plate.y >= 0 && plate.y + plate.h <= CARD_H, 'the plate leaves the sheet vertically');
  assert.ok(plate.y + plate.h <= SAFE_BOT, 'the plate enters the bottom band the folio owns');   // decision 5
  assert.equal(plate.y + plate.h, 1174);                        // and 6a leaves the top band to the edition line
  assert.ok(plate.y >= SAFE_TOP);
});

test('profile: the Imprint is the scaffold’s, in its spec position', () => {
  for (const L of [PHOTO, PLAIN]) {
    assert.deepEqual(L.imprint, { x: 96, y: 1600, w: 888, h: 112 }, boxText(L.imprint));
    assert.equal(L.imprint.y, IMPRINT_TICK.y);
    assert.equal(L.imprint.y + L.imprint.h, IMPRINT_LINE.y + IMPRINT_LINE.h);   // 1712
    assert.equal(IMPRINT_BASELINE, 1704);
    assert.equal(L.imprint.y + L.imprint.h, 1712);
    assert.ok(L.imprint.y >= SAFE_TOP && L.imprint.y + L.imprint.h <= SAFE_BOT);
    assert.ok(IMPRINT_RULE.x >= MARGIN_X && IMPRINT_RULE.x + IMPRINT_RULE.w === MARGIN_X + COL_W);
    assert.equal(IMPRINT_HAIRLINE.x, MARGIN_X);
  }
});

test('profile: the clear gutter 1504 -> 1600 stays empty on both layouts', () => {
  for (const L of [PHOTO, PLAIN]) {
    for (const r of [L.edition, L.name, L.bio, L.handle, L.portrait].filter(Boolean)) {
      assert.ok(r.y + r.h <= CONTENT_END, `${boxText(r)} prints in the gutter`);
    }
    assert.equal(L.imprint.y, 1600);
  }
});

/* -------------------------------------------------------------------- palette */

test('palette: the person’s theme reaches the sheet, and it still prints when it cannot', () => {
  // The card takes its four colours from paletteFor() and from nowhere else.
  for (const theme of [{}, { card_color: '#ffffff', text_color: '#1a1a1a', accent_color: '#b3121b' },
    { card_color: '#241a14', text_color: '#f7efe6', accent_color: '#ff7a3d' },
    { card_color: '#7f7f7f', text_color: '#808080', accent_color: '#7e7e7e' },
    { card_color: 'not-a-colour', text_color: '', accent_color: 'hotpink' }]) {
    const p = paletteFor(theme);
    for (const k of ['paper', 'ink', 'label', 'mute', 'accent']) assert.match(p[k], /^#[0-9a-f]{6}$/i, `${k}: ${p[k]}`);
    for (const k of ['ink', 'label', 'mute']) assert.ok(contrast(p[k], p.paper) >= 4.5, `${k} ${p[k]} on ${p.paper}`);
    assert.ok(contrast(p.accent, p.paper) >= 3, `accent ${p.accent} on ${p.paper}`);
  }
  // The defaults of §4.1 when the theme says nothing (or says something unusable).
  assert.deepEqual([paletteFor({}).paper, paletteFor(null).ink], ['#111111', '#f2f2f2']);
  // §4.4 stage 1's pair is the codebase's neutral pair, 17.4:1.
  assert.deepEqual({ ...NEUTRAL }, { paper: '#0e0e10', ink: '#f5f3ee' });
  assert.ok(contrast(NEUTRAL.paper, NEUTRAL.ink) > 16);
});

test('palette: an accent with no contrast to spare is nudged to 3:1, never printed as given', () => {
  const p = paletteFor({ card_color: '#111111', text_color: '#f2f2f2', accent_color: '#222222' });
  assert.notEqual(p.accent, '#222222');                         // unreadable as set, so it moves...
  assert.ok(contrast(p.accent, p.paper) >= 3);                  // ...to the nearest readable accent
  const asSet = paletteFor({ card_color: '#111111', text_color: '#f2f2f2', accent_color: '#ff7a3d' });
  assert.equal(asSet.accent, '#ff7a3d');                        // a readable accent is left alone
});

/* ------------------------------------------------------------------- stickers */

const sticker = (over) => ({ src: 'sticker.png', x: 0, y: 0, w: 100, h: 100, rotation: 0, z: 0, ...over });

test('stickers: at most five, the top of the pile, in their own z order', () => {
  const six = [1, 2, 3, 4, 5, 6].map((z) => sticker({ z, x: z * 40, y: 0 }));
  const boxes = stickerBoxes(six);
  assert.equal(boxes.length, STICKER_MAX);
  assert.equal(STICKER_MAX, 5);
  assert.deepEqual(boxes.map((b) => b.z), [2, 3, 4, 5, 6]);     // the last placed survive, in page order
  assert.deepEqual(boxes.map((b) => b.index), [1, 2, 3, 4, 5]);

  assert.deepEqual(stickerBoxes([]), []);
  assert.deepEqual(stickerBoxes(null), []);
  assert.deepEqual(stickerBoxes([sticker({ src: null }), sticker({ w: 0 })]), []);
});

test('stickers: 60% of their page size, clipped to 60,190,960,1314', () => {
  assert.deepEqual(STICKER_CLIP, { x: 60, y: 190, w: 960, h: 1314 });
  const unit = (CARD_W / 1000) * STICKER_SCALE;
  const boxes = stickerBoxes([sticker({ x: 0, y: 0, w: 100, h: 80 })]);
  assert.equal(boxes[0].w, 100 * unit);                         // 64.8
  assert.equal(boxes[0].h, 80 * unit);

  const crowd = Array.from({ length: 5 }, (_, i) => sticker({ x: i * 90, y: i * 30, w: 120, h: 90, rotation: -14, z: i }));
  for (const b of stickerBoxes(crowd)) {
    assert.ok(inside(b, STICKER_CLIP), `sticker ${b.index} is outside the clip: ${boxText(b)}`);
    assert.equal(b.rotation, -14);                              // a person's own angle is kept
  }
  // Even an absurd set cannot leave the band: the cluster gives way as one piece.
  const huge = stickerBoxes([sticker({ w: 4000, h: 3000 })]);
  assert.ok(inside(huge[0], STICKER_CLIP), boxText(huge[0]));
});

test('stickers: one cluster on the plate’s bottom-left corner, and left of the handle with no plate', () => {
  const one = stickerBoxes([sticker({ x: 0, y: 0, w: 100, h: 100 })], PHOTO.stickerOrigin);
  assert.equal(one[0].x, 136);
  assert.equal(one[0].y + one[0].h, 1134);                      // the group's bottom-left is the origin
  assert.ok(one[0].y < PHOTO.portrait.y + PHOTO.portrait.h);    // it sits over the plate

  const none = stickerBoxes([sticker({ x: 0, y: 0, w: 100, h: 100 })], PLAIN.stickerOrigin);
  assert.equal(none[0].x, 96);
  assert.equal(none[0].y + none[0].h, 1402);
  assert.ok(none[0].y + none[0].h < PLAIN.handle.y);            // clear of the handle line
});

/* --------------------------------------------------------------- the type */

test('name: the §3.5 ladder, and every line fits the column', () => {
  const g = makeMeasure();

  const short = fitDisplay(g, 'Dalin Suresh', COL_W, 2);
  assert.deepEqual([short.size, short.lines.length], [152, 1]);   // D1 at full size
  assert.ok(g.measureText(short.lines[0]).width * 0.86 <= COL_W);

  const middle = fitDisplay(g, 'Alexandria Montgomery', COL_W, 2);   // 20 characters
  assert.deepEqual([middle.size, middle.lines.length], [96, 2]);     // never below 96
  assert.deepEqual(middle.lines, ['Alexandria', 'Montgomery']);

  const long = fitDisplay(g, 'Alexandria Catherine Montgomery-Fitzgerald', COL_W, 2);
  assert.equal(long.size, 96);
  assert.ok(long.lines.length <= 2);
  assert.ok(long.lines[long.lines.length - 1].endsWith('…'), long.lines.join(' | '));
  for (const line of long.lines) assert.ok(g.measureText(line).width * 0.86 <= COL_W, line);

  // The no-photo card may set three lines in its 424 box, and still never overflows.
  const three = fitDisplay(g, 'Alexandria Catherine Montgomery-Fitzgerald', COL_W, 3);
  assert.ok(three.lines.length <= 3);
  for (const line of three.lines) assert.ok(g.measureText(line).width * 0.86 <= COL_W, line);
  assert.ok(three.lines.length * three.lh <= PLAIN.name.h);

  assert.deepEqual(fitDisplay(g, '   ', COL_W, 2).lines, []);     // no invented placeholder
});

test('type: the handle, the edition line and the bio all fit their boxes', () => {
  const g = makeMeasure();

  g.font = fontFor('L1');
  const handle = ellipsize(g, `@${'a'.repeat(60)}`, PHOTO.handle.w);
  assert.ok(handle.endsWith('…') && g.measureText(handle).width <= PHOTO.handle.w, handle);
  assert.ok(g.measureText('@dalin').width <= PHOTO.handle.w);

  g.font = fontFor('L2');
  const stamp = ellipsize(g, editionLine({ serial: 37 }, 'dalin', new Date(2026, 9, 31)), PHOTO.edition.w);
  assert.equal(stamp, 'NO. 0037 · 31 OCT 2026');
  assert.ok(g.measureText(stamp).width <= PHOTO.edition.w);
  assert.ok(g.measureText('PROFILE').width + g.measureText(stamp).width <= PHOTO.edition.w);   // one line, two ends

  g.font = fontFor('T1');
  const bio = wrapLines(g, 'word '.repeat(80).trim(), PLAIN.bio.w, 8);
  assert.equal(bio.length, 8);
  for (const line of bio) assert.ok(g.measureText(line).width <= PLAIN.bio.w, line);
  assert.ok(bio[bio.length - 1].endsWith('…'));
  assert.ok(8 * TYPE_SCALE.T1.lh <= PLAIN.bio.h);
});

test('type: the plate keeps a 50% / 42% crop anchor', async () => {
  // The anchor is fixed at design time; a focal point on the profile overrides it, and the
  // card is still a card (nothing here reads the clock or a random number).
  const src = readFileSync(new URL('../../src/ui/shareCards/profile.js', import.meta.url), 'utf8');
  assert.ok(/PORTRAIT_ANCHOR\s*=\s*Object\.freeze\(\{\s*x:\s*0\.5,\s*y:\s*0\.42\s*\}\)/.test(src));
  assert.equal(typeof renderProfileCard, 'function');
});

test('edition: a number and a print date, both stable', () => {
  assert.equal(editionNumber({ serial: 37 }), '0037');
  assert.equal(editionNumber({ serial: '0042' }), '0042');
  assert.equal(editionNumber({ no: 7 }), '0007');
  const derived = editionNumber({ username: 'dalin' }, 'dalin');
  assert.match(derived, /^\d{4}$/);
  assert.equal(editionNumber({ username: 'dalin' }, 'dalin'), derived);   // same person, same number
  assert.notEqual(editionNumber({ username: 'someone' }, 'someone'), derived);
  assert.equal(editionDate(new Date(2026, 9, 31)), '31 OCT 2026');
  assert.equal(editionDate(new Date(2026, 0, 1)), '01 JAN 2026');
  assert.equal(editionLine({ serial: 37 }, 'dalin', new Date(2026, 9, 31)), 'NO. 0037 · 31 OCT 2026');
});

/* -------------------------------------------------------------------- rules */

test('banned list: no colour literal, gradient, shadow, alpha text or randomness in the card', () => {
  const src = readFileSync(new URL('../../src/ui/shareCards/profile.js', import.meta.url), 'utf8');
  for (const banned of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'shadowBlur', 'ctx.filter', 'Math.random', 'rgba(', 'filter =']) {
    assert.ok(!src.includes(banned), `profile.js contains ${banned}`);
  }
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src), 'profile.js carries a colour literal; every colour comes from paletteFor()');
  // The accent is printed in exactly one place: the Imprint's argument.
  assert.equal((src.match(/\.accent\b/g) || []).length, 1);
  assert.equal((src.match(/drawImprint\(/g) || []).length, 1);
});
