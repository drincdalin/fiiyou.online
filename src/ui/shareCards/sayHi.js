/* ======================================================================
   sayHi.js: the SAY HI card, ported from the owner's reference
   ("fiiyou say hi card v7 (polaroid).html"). One 1080 x 1920 sheet.

   The reference is the design of record, so this file ports its drawing
   code rather than reinterpreting it: the same order of drawing and, except
   where noted below, the same numbers. Two numbers had to move: the print is
   taller, and the handwriting's baselines are measured rather than fixed at
   the reference's 395 / 478, which collide once the face is not Caveat. The
   one addition is the field choice, which the sheet offers per share
   (background: accent | paper | profile); with no choice made the card is the
   reference's.

     * a full accent field. When the accent is light (luminance > 0.7) the
       field becomes the person's paper instead, so the print still reads.
       The other two fields are the card colour alone, or the card colour
       with an accent plate behind the print; the link's text colour follows
       whichever field is printed;
     * a cream polaroid print, 820 x 1150, tilted -4 degrees over a soft
       two-pass shadow, with a paper gradient and 1100 deterministic grain
       specks (seed 7). The print is 90px taller than the reference's: the
       strip under the photo has to hold both lines of the handwriting with
       60px of paper above and below them (see below);
     * the photo window 740 x 740 at (-370, -490) in print space, cover
       cropped with the reference's 0.3 vertical anchor, vignette, warm
       wash and glare; no photo prints the name's first letter in the
       accent, 640px, on the person's ink;
     * "say hi" in Caveat 700 at 160px and "@handle" in Caveat 600 at 58px
       (75% alpha) on the strip below the photo. "say hi" follows the owner's
       choice (SAY_FONTS in sayHiFont.js, saved in profiles.theme as
       say_font); "@handle" has no control and uses the font the profile
       already chose (theme.font). The two baselines are not the reference's
       fixed 395 / 478 — those overlap once the faces are measured — but are
       laid out from the measured ink: at least 24px of clear paper between
       the bottom of "say hi" and the top of "@handle", the block centred in
       the strip with at least 60px of paper above and below it. A line
       wider than the 740px strip is scaled down rather than allowed to run
       off the paper;
     * the field is accent, the person's card colour, or — for "profile" — the
       card colour with an accent plate behind the print, so the card shows
       the same two colours the profile does;
     * one accent tape strip across the top, torn on both short edges;
     * the person's stickers over the print, in the order given, at most
       five;
     * the link line centred on 1700, once, at 80%.

   The card needs no canvas package to be tested: SAY_HI_* and
   stickerPlacements() / sayHiBackground() / onColour() are pure;
   renderSayHiCard() is the only part that needs a 2D context.

   Colours: a person is { accent, paper, ink }. The app's three theme
   inputs map through sayHiPalette() — accent_color -> accent (the field),
   card_color -> paper (the print's alternative field), text_color -> ink
   (the no-photo window) — the same mapping shareCards/post.js uses.
   ====================================================================== */

import {
  loadSayHiFont, DEFAULT_SAY_FONT, sayFontStack, sayFontFamily, profileTypeface,
} from './sayHiFont.js';
import { FONT_STACKS } from '../theme.js';

/* ------------------------------------------------------------- the sheet -- */

export const SAY_HI_CARD = Object.freeze({ w: 1080, h: 1920 });

/** The print, in its own rotated frame: translate(540, 950), rotate(-4deg), rect(-410, -530, 820, 1150). */
export const SAY_HI_PRINT = Object.freeze({
  cx: 540, cy: 950, angle: -4, x: -410, y: -530, w: 820, h: 1150, radius: 8,
});

/** The photo window inside the print: (-370, -490), 740 square, vertical anchor 0.3. */
export const SAY_HI_PHOTO = Object.freeze({ x: -370, y: -490, size: 740, anchorY: 0.3 });

/**
 * The strip under the photo: the paper the handwriting sits on, from the
 * photo's bottom edge (250) to the print's bottom edge (620). `width` is the
 * photo's width, so neither line runs wider than the picture above it; `pad`
 * is the least paper left above and below the text block; `gap` is the least
 * clear paper between the two lines' ink.
 */
export const SAY_HI_STRIP = Object.freeze({
  width: SAY_HI_PHOTO.size, pad: 60, gap: 24,
});

/** The handwriting: 160px "say hi", 58px "@handle", rotated -1.5 degrees. */
export const SAY_HI_TYPE = Object.freeze({
  sayHi: 160, handle: 58, angle: -1.5,
  minSayHi: 72, minHandle: 32,
  fallback: 640, fallbackTracking: -14,
});

/** The link line: centred on 540, baseline 1700, 32px, 80%. */
export const SAY_HI_LINK = Object.freeze({ x: 540, baseline: 1700, size: 32, alpha: 0.8 });

/** At most five of the person's stickers are printed, in the order given. */
export const SAY_HI_STICKER_MAX = 5;

/**
 * The tape: translate(560, 398), rotate(5deg), 88%, the accent, torn at both
 * ends. The reference sits it at 430, where its lower-right corner drops over
 * the photo window; lifted, it still straddles the print's top edge but its
 * corners stay clear of the photo's top border.
 */
export const SAY_HI_TAPE = Object.freeze({ x: 560, y: 398, angle: 5, alpha: 0.88, halfW: 120, halfH: 36 });

/* --------------------------------------------------------------- colour -- */

const DEFAULT_ACCENT = '#c8141f';
const DEFAULT_PAPER = '#141414';
const DEFAULT_INK = '#f2f2f2';

/** The fixed colours of the print and the handwriting, from the reference. */
export const SAY_HI_INK = '#22262e';
export const SAY_HI_PRINT_PAPER = '#f6f2e8';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** #rgb or #rrggbb -> [r, g, b], or null. */
function parseColour(value) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  if (!m) return null;
  let s = m[1];
  if (s.length === 3) s = [...s].map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const hexOf = (rgb) => `#${rgb.map((c) => Math.round(clamp(c, 0, 255)).toString(16).padStart(2, '0')).join('')}`;

/** The reference's relative luminance (line 32). */
const luminance = ([r, g, b]) => {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** The reference's on(): a light surface takes black, everything else white. */
export const onColour = (colour) => (luminance(parseColour(colour) || [0, 0, 0]) > 0.4 ? '#111111' : '#ffffff');

/**
 * The reference's background rule (line 36): a light accent (> 0.7) gives way
 * to the person's paper; a dark accent is the field itself. Pure.
 */
export function sayHiBackground({ accent, paper } = {}) {
  const a = parseColour(accent) || parseColour(DEFAULT_ACCENT);
  const p = parseColour(paper) || parseColour(DEFAULT_PAPER);
  return luminance(a) > 0.7 ? hexOf(p) : hexOf(a);
}

const colour = (value, fallback) => {
  const rgb = parseColour(value);
  return rgb ? hexOf(rgb) : fallback;
};

/** How the field is filled. */
export const SAY_HI_BACKGROUNDS = Object.freeze(['accent', 'paper', 'profile']);
export const DEFAULT_SAY_HI_BACKGROUND = 'accent';

/** The accent plate behind the print when the profile field is chosen (a new part, not in the reference). */
export const SAY_HI_PLATE = Object.freeze({ pad: 56, radius: 20 });

/**
 * The field, for one of SAY_HI_BACKGROUNDS:
 *   accent  — the accent (a light accent gives way to the person's paper, the reference's rule);
 *   paper   — the person's card colour alone;
 *   profile — the card colour with the accent as a plate behind the print: both colours the
 *             profile page itself shows, in the same roles (surface + accent).
 * `plate` is null unless the profile field is chosen. Pure.
 */
export function sayHiField(choice, { accent, paper } = {}) {
  const a = colour(accent, DEFAULT_ACCENT);
  const p = colour(paper, DEFAULT_PAPER);
  if (choice === 'paper') return { field: p, plate: null };
  if (choice === 'profile') return { field: p, plate: a };
  return { field: sayHiBackground({ accent: a, paper: p }), plate: null };
}

/** The app's theme inputs -> the card's three colours, used raw (see the header). */
export function sayHiPalette(theme = {}) {
  const t = theme || {};
  return {
    accent: colour(t.accent_color, DEFAULT_ACCENT),
    paper: colour(t.card_color, DEFAULT_PAPER),
    ink: colour(t.text_color, DEFAULT_INK),
  };
}

/* ------------------------------------------------------------- stickers -- */

/**
 * The stickers the card prints: only the ones with an image, in the order
 * given, at most five. `x`, `y`, `w` are canvas coordinates and `rot` is in
 * degrees, exactly as the reference places them. `h` is optional: when the
 * sheet sends one (the grip was used) the sticker prints at that height;
 * without it the picture's own ratio decides, as in the reference. Pure.
 */
export function stickerPlacements(stickers = []) {
  const list = (Array.isArray(stickers) ? stickers : [])
    .filter((s) => s && (s.src || s.img) && Number(s.w) > 0)
    .slice(0, SAY_HI_STICKER_MAX);
  return list.map((s) => ({
    src: s.src || s.img,
    x: Number(s.x) || 0,
    y: Number(s.y) || 0,
    w: Number(s.w),
    ...(Number(s.h) > 0 ? { h: Number(s.h) } : {}),
    rot: Number(s.rot ?? s.rotation ?? 0) || 0,
  }));
}

/* --------------------------------------------------------------- canvas -- */

/** The longest a font or a picture may take to arrive. Past this the card prints without it. */
const LOAD_LIMIT = 4000;

/** `work`, but never longer than `ms`: a request that never answers must not hold the card. */
function ceiling(work, ms) {
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    const done = (v) => { clearTimeout(t); res(v); };
    work.then(done, done);
  });
}

/** A rounded-rect subpath, opened; arcTo keeps browsers without roundRect working. */
function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (typeof g.roundRect === 'function') { g.roundRect(x, y, w, h, r); return; }
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

/** A photo that is already a bitmap passes through; a URL loads best effort with a ceiling. */
function asImage(src) {
  if (!src) return Promise.resolve(null);
  if (typeof src !== 'string') {
    const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
    return Promise.resolve(w > 0 && h > 0 ? src : null);
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const load = new Promise((res) => { img.onload = () => res(img); img.onerror = () => res(null); img.src = src; });
  return ceiling(load, LOAD_LIMIT).then((v) => v || null);
}

const cleanHandle = (h) => String(h ?? '').trim().replace(/^@+/, '');

const initialOf = (name, handle) => {
  const s = String(name ?? '').trim() || cleanHandle(handle);
  return Array.from(s)[0] || '?';
};

/* ---------------------------------------------------------- the writing -- */

const fontOf = (weight, size, stack) => `${weight} ${size}px ${stack}`;

/**
 * The ink one line takes above and below its baseline, and how wide it is, as
 * the context measures it. A context that cannot report the ink box (an old
 * browser) falls back to the em box, which is never smaller than the ink.
 */
function lineInk(g, font, text, size) {
  g.font = font;
  const m = g.measureText(text);
  const ascent = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent
    : Number.isFinite(m.fontBoundingBoxAscent) ? m.fontBoundingBoxAscent : size * 0.72;
  const descent = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent
    : Number.isFinite(m.fontBoundingBoxDescent) ? m.fontBoundingBoxDescent : size * 0.22;
  return { width: Number.isFinite(m.width) ? m.width : 0, ascent, descent };
}

/**
 * A line at its chosen size, unless it is wider than the strip: then it is
 * scaled down until it fits (never past `min`). The reference's 160px only
 * holds while the face's own metrics let it.
 */
function fitLine(g, { weight, size, stack, text, max, min }) {
  let s = size;
  let ink = lineInk(g, fontOf(weight, s, stack), text, s);
  for (let i = 0; i < 10 && ink.width > max && s > min; i += 1) {
    s = Math.max(min, Math.floor(s * (max / ink.width)));
    ink = lineInk(g, fontOf(weight, s, stack), text, s);
  }
  return { size: s, font: fontOf(weight, s, stack), ...ink };
}

/**
 * Where the two lines sit on the strip, from the ink the faces really take:
 * the handle's ascender starts `gap` below the "say hi" descender, and the
 * block is centred in the strip with `pad` left over at its top and bottom.
 * If the block cannot keep that paper at 160px, "say hi" is scaled down too.
 */
function layOutWriting(g, { sayStack, handleStack, handle }) {
  const top = SAY_HI_PHOTO.y + SAY_HI_PHOTO.size;
  const bottom = SAY_HI_PRINT.y + SAY_HI_PRINT.h;
  const height = bottom - top;
  const { pad, gap, width } = SAY_HI_STRIP;

  const say = fitLine(g, {
    weight: 700, size: SAY_HI_TYPE.sayHi, min: SAY_HI_TYPE.minSayHi,
    stack: sayStack, text: 'say hi', max: width,
  });
  const handleText = handle ? `@${handle}` : '';
  const hand = handleText ? fitLine(g, {
    weight: 600, size: SAY_HI_TYPE.handle, min: SAY_HI_TYPE.minHandle,
    stack: handleStack, text: handleText, max: width,
  }) : { size: SAY_HI_TYPE.handle, font: '', width: 0, ascent: 0, descent: 0 };

  const between = handleText ? gap + hand.ascent + hand.descent : 0;
  let sayLine = say;
  for (let i = 0; i < 8; i += 1) {
    const room = height - pad * 2 - between;
    const ink = sayLine.ascent + sayLine.descent;
    if (ink <= room || sayLine.size <= SAY_HI_TYPE.minSayHi) break;
    const s = Math.max(SAY_HI_TYPE.minSayHi,
      Math.floor(sayLine.size * (room / ink)));
    sayLine = fitLine(g, {
      weight: 700, size: s, min: SAY_HI_TYPE.minSayHi,
      stack: sayStack, text: 'say hi', max: width,
    });
  }

  const block = sayLine.ascent + sayLine.descent + between;
  const blockTop = top + Math.max(pad, (height - block) / 2);
  const sayBaseline = blockTop + sayLine.ascent;
  return {
    say: sayLine,
    hand,
    handleText,
    sayBaseline,
    handleBaseline: sayBaseline + sayLine.descent + gap + hand.ascent,
  };
}

/* ------------------------------------------------------------- the card -- */

/**
 * @param person  { name, handle, photoSrc, accent, paper, ink, stickers }:
 *                the reference's PEOPLE entry. `stickers` are
 *                [{ src | img, x, y, w, rot }] in canvas coordinates.
 * @param url     the link line; defaults to app.fiiyou.online/<handle>.
 * @param sayFont  an id from SAY_FONTS for the "say hi" line; an unknown id
 *                prints in the handwriting stack the card always had.
 * @param typeface  { stack, family } for the "@handle" line: the profile's own
 *                font (profileTypeface(theme) in sayHiFont.js). Defaults to it.
 * @param background  'accent' | 'paper' | 'profile' (see sayHiField); anything
 *                else prints the accent field.
 * @returns a 1080 x 1920 canvas.
 */
export async function renderSayHiCard({
  person = {}, url = '', sayFont = DEFAULT_SAY_FONT,
  typeface = null, background = DEFAULT_SAY_HI_BACKGROUND,
} = {}) {
  const p = person && typeof person === 'object' ? person : {};
  const accent = colour(p.accent, DEFAULT_ACCENT);
  const paper = colour(p.paper, DEFAULT_PAPER);
  const ink = colour(p.ink, DEFAULT_INK);
  const name = String(p.name ?? '').trim();
  const handle = cleanHandle(p.handle);
  const type = typeface && typeof typeface.stack === 'string' ? typeface : profileTypeface();
  // A custom profile face arrives as `"Name", var(--ui-font)` (sayHiFont.js).
  // Canvas cannot parse a CSS variable, so print the profile's face over the
  // app's own stack instead of silently keeping whatever font was set last.
  const handleStack = /var\(/.test(type.stack)
    ? type.stack.replace(/var\([^)]*\)/g, FONT_STACKS.ubuntu)
    : type.stack;
  const sayStack = sayFontStack(sayFont);
  const sayFace = sayFontFamily(sayFont);
  const field = sayHiField(background, { accent, paper });

  await loadSayHiFont();
  try {
    if (typeof document !== 'undefined' && document.fonts) {
      await Promise.all([
        ceiling(document.fonts.load('800 40px "Ubuntu Sans"'), LOAD_LIMIT),
        ceiling(document.fonts.load('500 40px "Ubuntu Sans"'), LOAD_LIMIT),
        ...(type.family ? [ceiling(document.fonts.load(`600 40px "${type.family}"`), LOAD_LIMIT)] : []),
        ...(sayFace ? [ceiling(document.fonts.load(`700 40px "${sayFace}"`), LOAD_LIMIT)] : []),
      ]);
    }
  } catch { /* fonts are best effort, here as everywhere else */ }

  const placements = stickerPlacements(p.stickers);
  const [photo, ...stickerImgs] = await Promise.all([
    asImage(p.photoSrc),
    ...placements.map((s) => asImage(s.src)),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = SAY_HI_CARD.w;
  canvas.height = SAY_HI_CARD.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('say hi card: no 2d context');

  /* 1. The field, and the reference's shade over it. */
  g.clearRect(0, 0, SAY_HI_CARD.w, SAY_HI_CARD.h);
  g.fillStyle = field.field;
  g.fillRect(0, 0, SAY_HI_CARD.w, SAY_HI_CARD.h);
  {
    const shade = g.createRadialGradient(540, 900, 200, 540, 900, 1250);
    shade.addColorStop(0, 'rgba(255,255,255,.03)');
    shade.addColorStop(1, 'rgba(0,0,0,.32)');
    g.fillStyle = shade;
    g.fillRect(0, 0, SAY_HI_CARD.w, SAY_HI_CARD.h);
  }
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';

  /* 1b. The profile's other colour, when the "profile" field is chosen: a plate behind the print. */
  if (field.plate) {
    g.save();
    g.translate(SAY_HI_PRINT.cx, SAY_HI_PRINT.cy);
    g.rotate((SAY_HI_PRINT.angle * Math.PI) / 180);
    g.fillStyle = field.plate;
    rr(g, SAY_HI_PRINT.x - SAY_HI_PLATE.pad, SAY_HI_PRINT.y - SAY_HI_PLATE.pad,
      SAY_HI_PRINT.w + SAY_HI_PLATE.pad * 2, SAY_HI_PRINT.h + SAY_HI_PLATE.pad * 2, SAY_HI_PLATE.radius);
    g.fill();
    g.restore();
  }

  /* 2. The print, tilted, with its two-pass shadow. */
  g.save();
  g.translate(SAY_HI_PRINT.cx, SAY_HI_PRINT.cy);
  g.rotate((SAY_HI_PRINT.angle * Math.PI) / 180);
  g.fillStyle = SAY_HI_PRINT_PAPER;
  g.shadowColor = 'rgba(0,0,0,.34)';
  g.shadowBlur = 70;
  g.shadowOffsetY = 34;
  rr(g, SAY_HI_PRINT.x, SAY_HI_PRINT.y, SAY_HI_PRINT.w, SAY_HI_PRINT.h, SAY_HI_PRINT.radius);
  g.fill();
  g.shadowColor = 'rgba(0,0,0,.42)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 5;
  rr(g, SAY_HI_PRINT.x, SAY_HI_PRINT.y, SAY_HI_PRINT.w, SAY_HI_PRINT.h, SAY_HI_PRINT.radius);
  g.fill();
  g.shadowColor = 'transparent';

  /* 3. The paper's own gradient and its deterministic grain. */
  {
    const pg = g.createLinearGradient(0, SAY_HI_PRINT.y, 0, SAY_HI_PRINT.y + SAY_HI_PRINT.h);
    pg.addColorStop(0, 'rgba(255,255,255,.4)');
    pg.addColorStop(1, 'rgba(120,96,50,.05)');
    g.fillStyle = pg;
    rr(g, SAY_HI_PRINT.x, SAY_HI_PRINT.y, SAY_HI_PRINT.w, SAY_HI_PRINT.h, SAY_HI_PRINT.radius);
    g.fill();
  }
  {
    let sd = 7;
    const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    g.fillStyle = 'rgba(90,70,40,.08)';
    for (let i = 0; i < 1100; i += 1) {
      g.fillRect(SAY_HI_PRINT.x + rnd() * SAY_HI_PRINT.w, SAY_HI_PRINT.y + rnd() * SAY_HI_PRINT.h, 1.8, 1.8);
    }
  }

  /* 4. The photo window: cover crop, anchored low, with its vignette, warm wash and glare. */
  const { x: px, y: py, size: ps } = SAY_HI_PHOTO;
  g.save();
  g.beginPath();
  g.rect(px, py, ps, ps);
  g.clip();
  if (photo) {
    const iw = photo.naturalWidth || photo.width;
    const ih = photo.naturalHeight || photo.height;
    const k = Math.max(ps / iw, ps / ih);
    const dw = iw * k, dh = ih * k;
    g.drawImage(photo, px + (ps - dw) / 2, py + (ps - dh) * SAY_HI_PHOTO.anchorY, dw, dh);
  } else {
    g.fillStyle = ink;
    g.fillRect(px, py, ps, ps);
    g.fillStyle = accent;
    g.font = `800 ${SAY_HI_TYPE.fallback}px "Ubuntu Sans",sans-serif`;
    if ('letterSpacing' in g) g.letterSpacing = `${SAY_HI_TYPE.fallbackTracking}px`;
    g.textAlign = 'center';
    g.fillText(initialOf(name, handle).toLowerCase(), 0, py + ps * 0.8);
    g.textAlign = 'left';
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }
  {
    const v = g.createRadialGradient(0, py + ps / 2, ps * 0.35, 0, py + ps / 2, ps * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = v;
    g.fillRect(px, py, ps, ps);
  }
  g.fillStyle = 'rgba(255,196,120,.07)';
  g.fillRect(px, py, ps, ps);
  {
    const gl = g.createLinearGradient(px, py, px + ps, py + ps);
    gl.addColorStop(0, 'rgba(255,255,255,.16)');
    gl.addColorStop(0.45, 'rgba(255,255,255,0)');
    g.fillStyle = gl;
    g.fillRect(px, py, ps, ps);
  }
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,.28)';
  g.lineWidth = 3;
  g.strokeRect(px, py, ps, ps);

  /* 5. The handwriting on the strip, tilted a degree and a half the other way.
        each line follows the owner's choice; with none made, "say hi" is the
        reference's face and "@handle" the handwriting stack it always had.
        The baselines come from the measured ink, not the reference's fixed
        395 / 478, which collide once the face is not Caveat. */
  const writing = layOutWriting(g, { sayStack, handleStack, handle });
  g.save();
  g.rotate((SAY_HI_TYPE.angle * Math.PI) / 180);
  g.fillStyle = SAY_HI_INK;
  g.textAlign = 'center';
  g.font = writing.say.font;
  g.fillText('say hi', 0, writing.sayBaseline);
  if (writing.handleText) {
    g.font = writing.hand.font;
    g.globalAlpha = 0.75;
    g.fillText(writing.handleText, 0, writing.handleBaseline);
    g.globalAlpha = 1;
  }
  g.restore();
  g.restore();

  /* 6. The tape holding it up: the accent, torn along both short edges. */
  g.save();
  g.translate(SAY_HI_TAPE.x, SAY_HI_TAPE.y);
  g.rotate((SAY_HI_TAPE.angle * Math.PI) / 180);
  g.globalAlpha = SAY_HI_TAPE.alpha;
  g.fillStyle = accent;
  g.beginPath();
  g.moveTo(-SAY_HI_TAPE.halfW, -SAY_HI_TAPE.halfH);
  g.lineTo(SAY_HI_TAPE.halfW, -SAY_HI_TAPE.halfH);
  for (let i = 0; i <= 6; i += 1) g.lineTo(SAY_HI_TAPE.halfW + (i % 2 ? -7 : 7), -36 + i * 12);
  g.lineTo(-SAY_HI_TAPE.halfW, SAY_HI_TAPE.halfH);
  for (let i = 6; i >= 0; i -= 1) g.lineTo(-SAY_HI_TAPE.halfW + (i % 2 ? 7 : -7), -36 + i * 12);
  g.closePath();
  g.fill();
  g.globalAlpha = 0.18;
  g.fillStyle = '#fff';
  g.fillRect(-114, -SAY_HI_TAPE.halfH, 228, 22);
  g.globalAlpha = 1;
  g.restore();

  /* 7. The person's stickers over the print, in the order given. */
  placements.forEach((s, i) => {
    const img = stickerImgs[i];
    if (!img) return;
    const w = s.w;
    const h = s.h || (w * img.height) / img.width;
    g.save();
    g.translate(s.x + w / 2, s.y + h / 2);
    g.rotate((s.rot * Math.PI) / 180);
    g.drawImage(img, -w / 2, -h / 2, w, h);
    g.restore();
  });

  /* 8. The link, once, on whatever the field turned out to be. */
  const link = String(url || '').replace(/^https?:\/\//, '') || `app.fiiyou.online/${handle}`;
  g.fillStyle = onColour(field.field);
  g.globalAlpha = SAY_HI_LINK.alpha;
  g.font = `500 ${SAY_HI_LINK.size}px "Ubuntu Sans",sans-serif`;
  if ('letterSpacing' in g) g.letterSpacing = '1px';
  g.textAlign = 'center';
  g.fillText(link, SAY_HI_LINK.x, SAY_HI_LINK.baseline);
  g.globalAlpha = 1;
  g.textAlign = 'left';
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  return canvas;
}
