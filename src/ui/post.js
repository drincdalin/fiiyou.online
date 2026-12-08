/* ======================================================================
   post.js: the POST share card. One drawing in two poses: the 1080 x 1920
   story (9:16) and the 1080 x 1350 feed (4:5).

   It is meant to look like the post itself, lifted out of the app and put
   on a coloured sheet, not like a quote: the header (face, name, handle),
   the words at reading size, the photo, the time and date, and the likes
   and comments underneath. Hashtags and @mentions stand out of the text
   the way they do in the app.

     * the field: the app's accent by default, or one of six dark mono
       tints (POST_MONO_TINTS). With a mono field the accent is not used
       anywhere on the card;
     * the sheet: the person's card colour as paper, their text colour as
       ink, two ghost sheets behind it (a stack of posts) and one soft
       shadow. It is as tall as the post needs and sits centred in its band;
     * the words: three sizes by length (a one-liner 68px, a short post
       58px, a long one 50px), 46px over a photo; wrapped by measurement,
       line breaks kept, cut with an ellipsis to the lines the band has
       room for;
     * the photo: drawn whole inside a rounded box that follows its own
       shape, never cropped, on a blurred copy of itself where it does not
       fill the box. It comes after the words, as in the app;
     * the signature on the field, always clear of the paper:
       @handle left, app.fiiyou.online/<handle> right.

   Everything layout-related is a pure function (postType, postLayout,
   wrapRich), so the card is tested without a canvas package;
   renderPostCard() is the only part that needs a 2D context.
   ====================================================================== */

import { readableOn } from '../../lib/contrast.js';

/* -------------------------------------------------------------- the poses -- */

export const POST_FORMATS = Object.freeze({
  story: Object.freeze({ w: 1080, h: 1920 }),
  feed: Object.freeze({ w: 1080, h: 1350 }),
});
export const POST_CARD = POST_FORMATS.story;

/* ------------------------------------------------------------- the sheet -- */

/** The sheet's left edge, width and inner padding. The type column is SW - 2 * PAD = 824. */
export const POST_SX = 72;
export const POST_SW = 936;
export const POST_PAD = 56;
export const POST_CW = POST_SW - POST_PAD * 2;
export const POST_SHEET_RADIUS = 48;

/** The two ghost sheets behind the post, in drawing order: each is turned on its own by `angle` degrees (not added to the one before), so the stack leans evenly both ways. [angle, paper -> field mix]. */
export const POST_GHOSTS = Object.freeze([
  Object.freeze({ angle: 2.4, mix: 0.5 }),
  Object.freeze({ angle: -2.4, mix: 0.3 }),
]);
export const POST_SHADOW = Object.freeze({ colour: 'rgba(0,0,0,.28)', blur: 60, offsetY: 24 });

/* ---------------------------------------------------------------- blocks -- */

export const POST_HEAD_H = 96;          // the header: face, name, handle
export const POST_AVATAR_R = 44;
export const POST_AVATAR_RING = 5;      // the field's ring left showing around a face
export const POST_HEAD_TEXT_X = 116;    // name and handle start this far right of the padding
export const POST_GAP = 36;             // header -> words, and words -> photo
export const POST_META_GAP = 32;        // last block -> the time and date line
export const POST_META_H = 36;          // the time and date line
export const POST_COUNTS_H = 72;        // hairline + the likes and comments row, with their gaps (the space under the row then matches POST_PAD above the header)

/* ------------------------------------------------------------ the photo -- */

export const POST_PHOTO_MIN = 320;
export const POST_PHOTO_MAX = 760;
export const POST_PHOTO_H = 540;        // when the picture's own size is not known
export const POST_PHOTO_FLOOR = 240;    // the shortest photo box worth drawing; under this the card is text-only
export const POST_PHOTO_RADIUS = 28;
/** The wash behind a picture that does not fill its box (the feed's own backdrop). */
export const POST_PHOTO_BACKDROP = Object.freeze({ blur: 48, dim: 0.35 });
export const POST_PHOTO_SHRINK = 20;    // fallback blur on a canvas with no ctx.filter

/* ------------------------------------------------------------- the type -- */

/** Four cases: a one-liner, a short post, a long post, anything over a photo. `tracking` is letter spacing in px. */
export const POST_TYPE = Object.freeze({
  one: Object.freeze({ size: 68, lh: 1.2, weight: 700, tracking: -1, maxLines: 6 }),
  short: Object.freeze({ size: 58, lh: 1.3, weight: 600, tracking: -0.5, maxLines: 9 }),
  long: Object.freeze({ size: 50, lh: 1.4, weight: 500, tracking: 0, maxLines: 14 }),
  photo: Object.freeze({ size: 46, lh: 1.36, weight: 500, tracking: 0, maxLines: 4 }),
});
/** A post with no photo: up to POST_ONE_MAX characters is a one-liner, up to POST_SHORT_MAX a short post. */
export const POST_ONE_MAX = 60;
export const POST_SHORT_MAX = 140;

/* ------------------------------------------------------------ signature -- */

export const POST_BASELINE = 1704;
export const POST_SIGN_LEFT = 96;
export const POST_SIGN_RIGHT = 984;
export const POST_SIGN_HANDLE_SIZE = 34;
export const POST_SIGN_URL_SIZE = 28;
export const POST_SIGN_URL_ALPHA = 0.75;
export const POST_SIGN_TOP = POST_BASELINE - POST_SIGN_HANDLE_SIZE;
/** The clear field the sheet keeps above the signature, measured from the sheet's shadow. */
export const POST_SIGN_GAP = 96;
export const POST_SHADOW_REACH = POST_SHADOW.offsetY + POST_SHADOW.blur;

/* The story's band for the sheet: from 210 (clear of Instagram's top bar) down to the signature less the gap. */
export const POST_SHEET_TOP = 210;
export const POST_SHEET_FLOOR = POST_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH;

/* The feed is 570px shorter; its band starts at 120 and its signature sits 96px above the bottom edge. */
export const POST_FEED_DROP = POST_CARD.h - POST_FORMATS.feed.h;
export const POST_FEED_TOP = 120;
export const POST_FEED_BASELINE = 1254;
export const POST_FEED_SIGN_TOP = POST_FEED_BASELINE - POST_SIGN_HANDLE_SIZE;
export const POST_FEED_SHEET_FLOOR = POST_FEED_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH;

/* --------------------------------------------------------------- colour -- */

const DEFAULT_ACCENT = '#c8141f';
const DEFAULT_PAPER = '#141414';
const DEFAULT_INK = '#f2f2f2';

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
const luminance = ([r, g, b]) => {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** The rule for type on a field: a light one takes black, everything else white. */
export const onColour = (colour) => (luminance(parseColour(colour) || [0, 0, 0]) > 0.4 ? '#111111' : '#ffffff');

/** Round each channel, print as hex. */
export const mixColour = (a, b, t) => {
  const A = parseColour(a), B = parseColour(b);
  if (!A || !B) return String(a);
  return hexOf(A.map((c, i) => c + (B[i] - c) * t));
};

const colour = (value, fallback) => {
  const rgb = parseColour(value);
  return rgb ? hexOf(rgb) : fallback;
};

/** The app's three theme inputs, used as they are: accent_color -> accent, card_color -> paper, text_color -> ink. */
export function postPalette(theme = {}) {
  const t = theme || {};
  return {
    accent: colour(t.accent_color, DEFAULT_ACCENT),
    paper: colour(t.card_color, DEFAULT_PAPER),
    ink: colour(t.text_color, DEFAULT_INK),
  };
}

/* ------------------------------------------------------ background modes -- */

/** The two fields the card can take: the app's accent (the default) and mono. */
export const POST_BACKGROUND_MODES = Object.freeze(['accent', 'mono']);

/** The six tints a mono field can take: ink, deep blue, oxblood, forest, slate, aubergine. Each is one muted, dark hue, so the paper sheet and its shadow read on it and white type stays legible. */
export const POST_MONO_TINTS = Object.freeze([
  '#1b1e24',   // ink
  '#2f5d8a',   // deep blue
  '#6e1f2b',   // oxblood
  '#24503a',   // forest
  '#3a4450',   // slate
  '#4a2a45',   // aubergine
]);

/** The field and the type printed on it. An unknown tint falls back to the first one, an unusable accent to the default. Pure. */
export function postBackground({ mode = POST_BACKGROUND_MODES[0], tint, accent } = {}) {
  if (mode === 'mono') {
    const t = colour(tint, POST_MONO_TINTS[0]);
    return { mode: 'mono', tint: t, field: t, onField: onColour(t) };
  }
  const a = colour(accent, DEFAULT_ACCENT);
  return { mode: 'accent', tint: null, field: a, onField: onColour(a) };
}

/** The colour of #hashtags and @mentions: the accent when it reads on the paper (3:1 is the floor for large type), nudged until it does; on a mono field the accent is not used, so they take the ink and a heavier weight instead. */
export function postTagColour({ mode, accent, paper, ink }) {
  return mode === 'mono' ? ink : readableOn(accent, paper, 3);
}

/* ------------------------------------------------------------------ type -- */

const FONT_STACK = '"Ubuntu Sans",system-ui,sans-serif';
const font = (weight, size) => `${weight} ${size}px ${FONT_STACK}`;

/** The size, line height and weight for these words, and whether there is a photo. Pure. */
export function postType({ text = '', photo = false } = {}) {
  const n = Array.from(String(text ?? '').trim()).length;
  const key = photo ? 'photo' : n <= POST_ONE_MAX ? 'one' : n <= POST_SHORT_MAX ? 'short' : 'long';
  return { key, ...POST_TYPE[key] };
}

/** The photo box's height for a picture of `width` x `height`: the type column's own aspect, kept between the minimum and `max`. */
export function postPhotoHeight(width, height, max = POST_PHOTO_MAX) {
  const w = Number(width), h = Number(height);
  if (!(w > 0) || !(h > 0)) return clamp(POST_PHOTO_H, POST_PHOTO_MIN, max);   // (the minimum is the shape's floor; the render may shrink the box below it to keep the words)
  return clamp(Math.round((POST_CW * h) / w), POST_PHOTO_MIN, Math.max(POST_PHOTO_MIN, max));
}

/** The band the sheet may take: top and floor, for the story or the feed. */
export const postBand = (format = 'story') => (format === 'feed'
  ? { top: POST_FEED_TOP, floor: POST_FEED_SHEET_FLOOR }
  : { top: POST_SHEET_TOP, floor: POST_SHEET_FLOOR });

/**
 * The sheet's height and where everything sits, from counts only. Pure: no canvas.
 *
 *   SH = PAD + head + (words ? GAP + wordsH : 0) + (photo ? GAP + photoH : 0) + (meta ? META_GAP + META_H : 0) + (counts ? COUNTS_H : 0) + PAD
 *   SY = the sheet centred in its band, never above the band's top
 *
 * The render cuts the words to the band first, so a sheet that does not fit is not asked for.
 */
export function postLayout({ lines = 0, size = POST_TYPE.long.size, lh = POST_TYPE.long.lh, photoH = 0, meta = false, counts = false, format = 'story' } = {}) {
  const textH = Math.max(0, Number(lines) || 0) * size * lh;
  const hasText = textH > 0;
  const ph = photoH > 0 ? photoH : 0;
  const sh = Math.round(POST_PAD + POST_HEAD_H
    + (hasText ? POST_GAP + textH : 0)
    + (ph ? POST_GAP + ph : 0)
    + (meta ? POST_META_GAP + POST_META_H : 0)
    + (counts ? POST_COUNTS_H : 0)
    + POST_PAD);
  const { top, floor } = postBand(format);
  const sy = Math.round(Math.max(top, Math.min(floor - sh, (top + floor - sh) / 2)));
  const headTop = sy + POST_PAD;
  const textTop = headTop + POST_HEAD_H + POST_GAP;
  const photoTop = textTop + (hasText ? textH + POST_GAP : 0);
  const afterBody = photoTop + ph;                       // bottom of the last block above the meta line
  const metaTop = afterBody + POST_META_GAP;
  const countsTop = metaTop + (meta ? POST_META_H : 0);  // the hairline of the counts row
  return { sh, sy, textH, textTop, photoH: ph, photoTop, metaTop, countsTop, bottom: sy + sh };
}

/* -------------------------------------------------------------- the words -- */

const TAG = /^[#@][\p{L}\p{N}_]/u;

/** Words and line breaks -> tokens: [{ t, tag }]. A "\n" is { br: true }. Blank runs of lines collapse to one blank line. */
function tokens(text) {
  const out = [];
  const paras = String(text ?? '').replace(/\r\n?/g, '\n').trim().split('\n');
  let blank = 0;
  paras.forEach((para, i) => {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { blank += 1; return; }
    if (i > 0) { out.push({ br: true }); if (blank) out.push({ br: true }); }
    blank = 0;
    for (const w of words) out.push({ t: w, tag: TAG.test(w) });
  });
  return out;
}

/**
 * Wraps `text` to `maxW` by measurement and cuts it to `maxLines` with an ellipsis on the last line.
 * Returns lines, each a list of { t, tag } tokens. `g.font` and `g.letterSpacing` must be set for the body type; `tagFont`
 * (a font string, or null for "same as the body") measures the #hashtags and @mentions. Line breaks are kept.
 */
export function wrapRich(g, text, maxW, maxLines, { bodyFont = g.font, tagFont = null } = {}) {
  if (!(maxLines > 0)) return [];
  const w = (s, tag) => { g.font = tag && tagFont ? tagFont : bodyFont; return g.measureText(s).width; };
  g.font = bodyFont;
  const space = g.measureText(' ').width;
  const width = (line) => line.reduce((sum, k, i) => sum + w(k.t, k.tag) + (i ? space : 0), 0);
  const lines = [];
  let line = [];
  const flush = () => { lines.push(line); line = []; };
  for (const tk of tokens(text)) {
    if (tk.br) { flush(); continue; }
    let next = { t: tk.t, tag: tk.tag };
    // a word wider than the column is broken so it never runs off the sheet
    while (w(next.t, next.tag) > maxW) {
      let cut = Array.from(next.t);
      while (cut.length > 1 && w(cut.join(''), next.tag) > maxW) cut = cut.slice(0, -1);
      if (line.length) flush();
      lines.push([{ t: cut.join(''), tag: next.tag }]);
      next = { t: Array.from(next.t).slice(cut.length).join(''), tag: next.tag };
      if (!next.t) break;
    }
    if (!next.t) continue;
    if (!line.length || width([...line, next]) <= maxW) line.push(next); else { flush(); line.push(next); }
  }
  if (line.length) flush();
  while (lines.length && !lines[lines.length - 1].length) lines.pop();
  if (lines.length > maxLines) {
    const last = lines[maxLines - 1].map((k) => ({ ...k }));
    const dotted = () => { const c = last.map((k) => ({ ...k })); if (c.length) c[c.length - 1].t += '…'; else c.push({ t: '…', tag: false }); return c; };
    while (last.length && width(dotted()) > maxW) {   // trim the end of the last line until the ellipsis fits
      const tail = last[last.length - 1];
      const chars = Array.from(tail.t).slice(0, -1);
      if (chars.length) tail.t = chars.join('').trimEnd(); else last.pop();
    }
    lines.length = maxLines;
    lines[maxLines - 1] = dotted();
  }
  g.font = bodyFont;
  return lines;
}

/** The plain-text view of wrapped lines (for tests and fallbacks). */
export const linesToText = (lines) => lines.map((l) => l.map((k) => k.t).join(' '));

/* --------------------------------------------------------------- canvas -- */

const LOAD_LIMIT = 4000;

/** `work`, but never longer than `ms`: a request that never answers must not hold the card. */
function ceiling(work, ms) {
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    const done = (v) => { clearTimeout(t); res(v); };
    work.then(done, done);
  });
}

/** A rounded-rect subpath, opened. Browsers without roundRect (Safari before 16.4) get the same path from arcTo. */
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

/** A source that is already a bitmap passes through; a URL is loaded best effort, with a ceiling. A failure is the text-only card. */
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

/** `g.filter = value` where the canvas honours it, false where it does not. */
function setFilter(g, value) {
  try { g.filter = value; return g.filter === value; } catch { return false; }
}

function shrunk(img, iw, ih) {
  try {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw / POST_PHOTO_SHRINK));
    c.height = Math.max(1, Math.round(ih / POST_PHOTO_SHRINK));
    const s = c.getContext('2d');
    if (!s) return img;
    s.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in s) s.imageSmoothingQuality = 'high';
    s.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } catch { return img; }
}

/** The feed's backdrop behind a picture that does not fill its box: cover-cropped, blurred, dimmed. The box must already be clipped. */
function paintBackdrop(g, img, iw, ih, x, y, w, h) {
  const { blur, dim } = POST_PHOTO_BACKDROP;
  const bx = x - blur, by = y - blur, bw = w + blur * 2, bh = h + blur * 2;
  const filtered = setFilter(g, `blur(${blur}px)`);
  const src = filtered ? img : shrunk(img, iw, ih);
  const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
  const k = Math.max(bw / sw, bh / sh);
  const dw = sw * k, dh = sh * k;
  g.drawImage(src, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
  if (filtered) setFilter(g, 'none');
  g.fillStyle = `rgba(0,0,0,${dim})`;
  g.fillRect(bx, by, bw, bh);
}

/** The picture, whole, inside the clip rectangle, over its own blurred copy. */
function paintPhoto(g, img, x, y, w, h, radius) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  g.save();
  rr(g, x, y, w, h, radius);
  g.clip();
  paintBackdrop(g, img, iw, ih, x, y, w, h);
  const k = Math.min(w / iw, h / ih);
  const dw = iw * k, dh = ih * k;
  const dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
  if (w - dw > 2 || h - dh > 2) {   // it does not fill the box: frame it, so no hard seam is left against the wash
    g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 28; g.shadowOffsetY = 8;
    rr(g, dx, dy, dw, dh, Math.min(POST_PHOTO_RADIUS - 6, dw / 2, dh / 2));
    g.fillStyle = '#000'; g.fill();
    g.shadowColor = 'transparent';
    g.clip();
  }
  g.drawImage(img, dx, dy, dw, dh);
  g.restore();
}

/** Cover crop, centred, inside the header's face circle. */
function paintAvatar(g, img, cx, cy, r) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = Math.max((2 * r) / iw, (2 * r) / ih);
  const dw = iw * k, dh = ih * k;
  g.save();
  g.beginPath(); g.arc(cx, cy, r, 0, 7);
  g.clip();
  g.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  g.restore();
}

/** A heart outline centred on (cx, cy), `s` = its half width. */
function paintHeart(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx, cy + s * 0.9);
  g.bezierCurveTo(cx - s * 1.7, cy - s * 0.1, cx - s * 0.95, cy - s * 1.25, cx, cy - s * 0.4);
  g.bezierCurveTo(cx + s * 0.95, cy - s * 1.25, cx + s * 1.7, cy - s * 0.1, cx, cy + s * 0.9);
  g.closePath();
  g.stroke();
}

/** A speech bubble outline centred on (cx, cy), radius `s`, its tail at the bottom left. */
function paintBubble(g, cx, cy, s) {
  const rad = (d) => (d * Math.PI) / 180;
  g.beginPath();
  g.arc(cx, cy, s, rad(150), rad(100 + 360));
  g.lineTo(cx - s * 1.0, cy + s * 1.1);
  g.closePath();
  g.stroke();
}

/* ----------------------------------------------------------------- copy -- */

const cleanHandle = (h) => String(h ?? '').trim().replace(/^@+/, '');
const initialOf = (name) => Array.from(String(name ?? '').trim())[0] || '';

/** `12:02 · 2 dec 2026` from a timestamp (time and date), or the plain date text when there is no timestamp. */
export function postWhen(post = {}) {
  const d = post?.created_at ? new Date(post.created_at) : null;
  if (d && !Number.isNaN(d.getTime())) {
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
    const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toLowerCase();
    return `${time} · ${date}`;
  }
  return String(post?.date ?? '').trim();
}

/** 1200 -> "1.2k": counts stay short on the card. */
export function shortCount(n) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  if (v < 1000) return String(v);
  if (v < 10000) return `${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(v / 1000)}k`;
}

/** `text` shortened with an ellipsis until it fits `maxW` at the font already set on `g`. */
function fit(g, text, maxW) {
  let s = String(text ?? '');
  if (g.measureText(s).width <= maxW) return s;
  while (s.length > 1 && g.measureText(`${s}…`).width > maxW) s = s.slice(0, -1).trimEnd();
  return `${s}…`;
}

/* ------------------------------------------------------------- the card -- */

/**
 * @param post      { body, title, created_at, date, likes, comments }
 * @param author    { handle, displayName } or a bare handle string.
 * @param theme     the app's theme inputs: accent_color, card_color, text_color.
 * @param photoSrc  the post's picture: a URL, an ImageBitmap / HTMLImageElement / canvas, or null.
 * @param avatarSrc the author's face, in the same shapes. Missing or broken falls back to the initial in the field's disc.
 * @param format    'story' (1080 x 1920) or 'feed' (1080 x 1350): the same drawing in a shorter canvas.
 * @param background 'accent' (default) or 'mono'; with mono the chosen `tint` fills the canvas and the accent is not used.
 * @returns a canvas.
 */
export async function renderPostCard({ post = {}, author = {}, theme = {}, photoSrc = null, avatarSrc = null, format = 'story', background = POST_BACKGROUND_MODES[0], tint } = {}) {
  const pose = POST_FORMATS[format] || POST_FORMATS.story;
  const fmt = pose === POST_FORMATS.feed ? 'feed' : 'story';
  const p = post && typeof post === 'object' ? post : {};
  const a = author && typeof author === 'object' ? author : { handle: author };
  const handle = cleanHandle(a.handle ?? a.username);
  const name = String(a.displayName ?? a.display_name ?? '').trim() || handle;
  const body = String(p.body ?? p.text ?? '').trim();
  const title = String(p.title ?? '').trim();
  const text = body && title && title !== body ? `${title}\n${body}` : (body || title);
  const when = postWhen(p);
  const likes = Math.max(0, Math.floor(Number(p.likes ?? p.like_count) || 0));
  const comments = Math.max(0, Math.floor(Number(p.comments ?? p.comment_count) || 0));
  const counts = likes > 0 || comments > 0;

  await loadFonts();
  const photo = await asImage(photoSrc);
  const avatar = await asImage(avatarSrc);

  const canvas = document.createElement('canvas');
  canvas.width = pose.w; canvas.height = pose.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('post card: no 2d context');

  const pal = postPalette(theme);
  const bgm = postBackground({ mode: background, tint, accent: pal.accent });
  const { field: bg, onField: onBg } = bgm;
  const tagColour = postTagColour({ mode: bgm.mode, accent: pal.accent, paper: pal.paper, ink: pal.ink });
  const type = postType({ text, photo: !!photo });

  /* 1. The field. */
  g.clearRect(0, 0, pose.w, pose.h);
  g.fillStyle = bg;
  g.fillRect(0, 0, pose.w, pose.h);

  /* 2. Measure everything before drawing. The words come first: a photo may take what the band has left, but never so much that the
        words it came with are cut to a line or two (it shrinks instead); and when there is no room worth a photo at all, the card is text-only. */
  const { top: bandTop, floor: bandFloor } = postBand(fmt);
  const fixed = POST_PAD * 2 + POST_HEAD_H + (when ? POST_META_GAP + POST_META_H : 0) + (counts ? POST_COUNTS_H : 0);
  const lineH = type.size * type.lh;
  const room = bandFloor - bandTop - fixed;
  const bodyFont = font(type.weight, type.size);
  const tagFont = bgm.mode === 'mono' ? font(Math.min(800, type.weight + 200), type.size) : null;
  g.font = bodyFont;
  if ('letterSpacing' in g) g.letterSpacing = `${type.tracking}px`;
  const wrapTo = (n) => (text && n > 0 ? wrapRich(g, text, POST_CW, n, { bodyFont, tagFont }) : []);
  const fitLines = (taken) => Math.max(1, Math.min(type.maxLines, Math.floor((room - (text ? POST_GAP : 0) - taken) / lineH)));   // how many lines of words fit beside `taken` px of other blocks
  let lines; let photoH = 0;
  if (photo) {
    const want = postPhotoHeight(photo.naturalWidth || photo.width, photo.naturalHeight || photo.height, fmt === 'feed' ? 520 : POST_PHOTO_MAX);
    lines = wrapTo(fitLines(POST_GAP + POST_PHOTO_FLOOR));   // the words, leaving at least a usable photo
    const avail = Math.floor(room - POST_GAP - (lines.length ? POST_GAP + lines.length * lineH : 0));
    photoH = Math.min(want, avail);
    if (photoH < POST_PHOTO_FLOOR) { photoH = 0; lines = wrapTo(fitLines(0)); }   // no room worth a picture: the card is text-only
  } else lines = wrapTo(fitLines(0));
  const usePhoto = photoH > 0;
  const L = postLayout({ lines: lines.length, size: type.size, lh: type.lh, photoH: usePhoto ? photoH : 0, meta: !!when, counts, format: fmt });

  /* 3. The ghost sheets behind: they make it read as a stack of posts. */
  g.save();
  g.translate(pose.w / 2, L.sy + L.sh / 2);
  for (const ghost of POST_GHOSTS) {
    g.save();
    g.rotate((ghost.angle * Math.PI) / 180);
    g.fillStyle = mixColour(pal.paper, bg, ghost.mix);
    rr(g, -POST_SW / 2, -L.sh / 2, POST_SW, L.sh, POST_SHEET_RADIUS);
    g.fill();
    g.restore();
  }
  g.restore();

  /* 4. The post sheet. */
  g.save();
  g.shadowColor = POST_SHADOW.colour;
  g.shadowBlur = POST_SHADOW.blur;
  g.shadowOffsetY = POST_SHADOW.offsetY;
  g.fillStyle = pal.paper;
  rr(g, POST_SX, L.sy, POST_SW, L.sh, POST_SHEET_RADIUS);
  g.fill();
  g.restore();

  const left = POST_SX + POST_PAD;
  const right = POST_SX + POST_SW - POST_PAD;

  /* 5. Header: the field's disc with the face (or the initial), the name and the handle. */
  const hy = L.sy + POST_PAD;
  const cy = hy + POST_HEAD_H / 2;
  g.fillStyle = bg;
  g.beginPath(); g.arc(left + POST_AVATAR_R, cy, POST_AVATAR_R, 0, 7); g.fill();
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  if (avatar) paintAvatar(g, avatar, left + POST_AVATAR_R, cy, POST_AVATAR_R - POST_AVATAR_RING);
  else {
    g.fillStyle = onBg;
    g.font = font(800, 44);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(initialOf(name), left + POST_AVATAR_R, cy + 2);
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const headW = right - left - POST_HEAD_TEXT_X;
  g.fillStyle = pal.ink;
  g.font = font(800, 40);
  if (name) g.fillText(fit(g, name, headW), left + POST_HEAD_TEXT_X, cy - 6);
  g.globalAlpha = 0.6;
  g.font = font(500, 30);
  if (handle) g.fillText(fit(g, `@${handle}`, headW), left + POST_HEAD_TEXT_X, cy + 32);
  g.globalAlpha = 1;

  /* 6. The words, tags in their own colour. */
  if (lines.length) {
    g.font = bodyFont;
    if ('letterSpacing' in g) g.letterSpacing = `${type.tracking}px`;
    const space = g.measureText(' ').width;
    lines.forEach((line, i) => {
      const base = Math.round(L.textTop + lineH * i + (lineH - type.size) / 2 + type.size * 0.8);
      let x = left;
      for (const k of line) {
        g.font = k.tag && tagFont ? tagFont : bodyFont;
        g.fillStyle = k.tag ? tagColour : pal.ink;
        g.fillText(k.t, x, base);
        x += g.measureText(k.t).width + space;
      }
    });
    if ('letterSpacing' in g) g.letterSpacing = '0px';
  }

  /* 7. The photo, whole, on a blurred copy of itself. */
  if (usePhoto) paintPhoto(g, photo, left, L.photoTop, POST_CW, L.photoH, POST_PHOTO_RADIUS);

  /* 8. When it was posted, then the likes and comments. */
  if (when) {
    g.fillStyle = pal.ink; g.globalAlpha = 0.6;
    g.font = font(500, 30);
    g.fillText(when, left, Math.round(L.metaTop + 28));
    g.globalAlpha = 1;
  }
  if (counts) {
    const ry = L.countsTop + 66;   // the row's text baseline, below the hairline
    g.fillStyle = pal.ink; g.globalAlpha = 0.14;
    g.fillRect(left, L.countsTop + 22, POST_CW, 2);
    g.globalAlpha = 0.8;
    g.strokeStyle = pal.ink; g.lineWidth = 4; g.lineJoin = 'round'; g.lineCap = 'round';
    g.font = font(700, 36);
    let x = left;
    const stat = (icon, n) => {
      icon(g, x + 20, ry - 12, 17);
      g.fillText(shortCount(n), x + 52, ry);
      x += 52 + g.measureText(shortCount(n)).width + 44;
    };
    if (likes > 0) stat(paintHeart, likes);
    if (comments > 0) stat(paintBubble, comments);
    g.globalAlpha = 1;
  }

  /* 9. The signature, on the field, clear of the paper. */
  const baseline = fmt === 'feed' ? POST_FEED_BASELINE : POST_BASELINE;
  g.fillStyle = onBg;
  g.font = font(800, POST_SIGN_HANDLE_SIZE);
  if (handle) g.fillText(`@${handle}`, POST_SIGN_LEFT, baseline);
  g.globalAlpha = POST_SIGN_URL_ALPHA;
  g.font = font(500, POST_SIGN_URL_SIZE);
  g.textAlign = 'right';
  if (handle) g.fillText(`app.fiiyou.online/${handle}`, POST_SIGN_RIGHT, baseline);
  g.textAlign = 'left'; g.globalAlpha = 1;

  return canvas;
}

/** The two weights the card uses, best effort and never longer than the load limit. */
async function loadFonts() {
  try {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    await ceiling(Promise.all([
      document.fonts.load('800 50px "Ubuntu Sans"'),
      document.fonts.load('700 50px "Ubuntu Sans"'),
      document.fonts.load('500 50px "Ubuntu Sans"'),
    ]), LOAD_LIMIT);
  } catch { /* fonts are best effort */ }
}
