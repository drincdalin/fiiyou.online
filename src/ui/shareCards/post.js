/* ======================================================================
   post.js: the POST share card, ported from the owner's lab
   ("fiiyou post card lab", v1). One drawing in two poses: the 1080 x 1920
   story at 9:16 and the 1080 x 1350 feed at 4:5.

   The lab is the design of record, so this file ports its drawing code
   rather than reinterpreting it: the same geometry, the same numbers, the
   same order of drawing.

     * a full field, two ghost sheets behind the post (rotated +3.2 and
       -6.4 degrees, the paper mixed into the field at .55 and .25), then the
       paper sheet with one soft shadow. The field is the accent by default;
       it can instead be one of the six dark, muted single-hue tints in
       POST_MONO_TINTS (POST_BACKGROUND_MODES), and then nothing on the card
       uses the accent at all — see postBackground();
     * the header: a disc in the field's colour with the author's face (their
       initial when there is no avatar), the name, the handle at 60% and the
       date right-aligned;
     * the words: big (112px/800) for a short post with no photo, 50px for
       a long one, 54px over a photo; the lab's wrap, ellipsized on the last
       line, and cut to as many lines as the sheet has room for;
     * the photo block: a clipped 816px-wide rectangle with a 32px radius
       whose height follows the picture's own shape (816 * h / w), kept
       between 400 and 880px. The picture is drawn whole inside it, scaled
       to fit and centred, so a photo is never cropped — and, as on the
       feed (styles.css: .pimg::before), the room it does not fill is the
       same picture cover-cropped, blurred and dimmed behind it, never a
       flat bar. A tall photo is letterboxed on that wash instead, and the
       words give way first so the text still clears the signature;
     * the signature on the field at baseline 1704: @handle left,
       app.fiiyou.online/<handle> right at 75%. The sheet always stops short
       of it: the card keeps 96px of clear field between the sheet's shadow
       and the top of the handle, so the signature never touches the paper.

   The feed pose keeps every x and width and the whole drawing order. Only the
   canvas is shorter (1350), the sheet centres in its own band (120 down to
   1040), the photo box and its min/max scale to 2/3 of the story's, and the
   signature sits 96px above the bottom edge, at baseline 1254.

   The scaffold's Imprint is deliberately not drawn on this card; the lab's
   signature replaces it. Everything here is local to this file, so the card
   needs no canvas package to be tested: postType(), postLayout() and
   wrapPost() are pure; renderPostCard() is the only part that needs a 2D
   context.

   Colours: the app's three theme inputs map the way the lab maps its THEMES
   — accent_color -> accent (the field), card_color -> paper (the sheet),
   text_color -> ink (the words). They are used raw, as the lab uses its
   THEMES, and onColour() picks black or white for anything printed on the
   field. paletteFor() is not used: it nudges an accent that misses 3:1 on
   the paper, which is exactly the fidelity this port is meant to keep. For
   all three lab themes (and the default app theme) paletteFor() happens to
   return the same three values anyway, so this only differs on a theme
   whose accent is too dark to read on its own paper. A mono background
   (postBackground) replaces the accent with a tint the person picks, and is
   the only mode in which the accent is not used at all.
   ====================================================================== */

/* -------------------------------------------------------------- the poses -- */

/**
 * The two poses. The story is the lab's 1080 x 1920; the feed keeps every x and
 * width and only shortens the canvas to 4:5, 1080 x 1350 (570px less).
 */
export const POST_FORMATS = Object.freeze({
  story: Object.freeze({ w: 1080, h: 1920 }),
  feed: Object.freeze({ w: 1080, h: 1350 }),
});

export const POST_CARD = POST_FORMATS.story;

/* ------------------------------------------------------------- the sheet -- */

/** The sheet's left edge (SX), width (SW) and inner padding (PAD), verbatim. */
export const POST_SX = 72;
export const POST_SW = 936;
export const POST_PAD = 60;
/** The type column inside the sheet: SW - PAD * 2 = 816. */
export const POST_CW = POST_SW - POST_PAD * 2;

/** Both the sheet and its two ghosts are 56px round. */
export const POST_SHEET_RADIUS = 56;

/** The two ghost sheets behind the post, in drawing order: [angle, paper->field mix]. */
export const POST_GHOSTS = Object.freeze([
  Object.freeze({ angle: 3.2, mix: 0.55 }),
  Object.freeze({ angle: -6.4, mix: 0.25 }),
]);

/** The one shadow on the sheet. */
export const POST_SHADOW = Object.freeze({ colour: 'rgba(0,0,0,.28)', blur: 60, offsetY: 24 });

/* ---------------------------------------------------------------- header -- */

export const POST_HEAD_H = 120;
export const POST_AVATAR_R = 52;
/** The field's ring left showing around a face: the face is clipped to R - RING. */
export const POST_AVATAR_RING = 6;
/** Name and handle start 132px right of the sheet's padding; the date ends on SW - PAD. */
export const POST_HEAD_TEXT_X = 132;

/* ------------------------------------------------------------ the photo -- */

/** The tallest and shortest the photo box may be. Between them the box takes the
 *  picture's own shape (POST_CW * height / width) and the picture fills it whole.
 *  880 is the lab's cap and it stays: under the 96px clearance the sheet keeps, a
 *  photo that tall leaves one caption line inside the band (1490 - 210 - 324 - 880
 *  = 76px, and 54 * 1.3 = 70.2). The words give way to the picture, never the rule. */
export const POST_PHOTO_MIN = 400;
export const POST_PHOTO_MAX = 880;
/** The height used when the picture's own size is not known (the lab's 640). */
export const POST_PHOTO_H = 640;
export const POST_PHOTO_GAP = 40;
export const POST_PHOTO_RADIUS = 32;

/** The wash behind a picture that does not fill its box: the feed's own backdrop,
 *  where .pimg::before is `background: var(--bgimg) center / cover; filter:
 *  blur(28px) brightness(.55)`. At this card's 1080px width the same wash is a
 *  40px blur, then black at .45 over it (brightness .55 and 45% black are the same
 *  darkening), so the sharp, whole picture on top is the one thing that reads. */
export const POST_PHOTO_BACKDROP = Object.freeze({ blur: 40, dim: 0.45 });
/** How far the picture is shrunk for the fallback blur when a canvas has no
 *  ctx.filter (Safari before 17): scaled back up smoothed, that is the wash. */
export const POST_PHOTO_SHRINK = 20;

/** The photo box's height for a picture of `width` x `height`: the content width's
 *  own aspect, kept between the format's minimum and maximum. The feed's minimum is
 *  the story's at 2/3; its cap is the tallest box that still leaves a caption line. */
export function postPhotoHeight(width, height, format = 'story') {
  const w = Number(width), h = Number(height);
  const feed = format === 'feed';
  if (!(w > 0) || !(h > 0)) return feed ? POST_FEED_PHOTO_H : POST_PHOTO_H;
  const box = Math.round((POST_CW * h) / w);
  return feed
    ? clamp(box, POST_FEED_PHOTO_MIN, POST_FEED_PHOTO_CAP)
    : clamp(box, POST_PHOTO_MIN, POST_PHOTO_MAX);
}

/* ------------------------------------------------------------- the type -- */

/** The lab's three type cases: over a photo, a short post with no photo, the rest. */
export const POST_TYPE = Object.freeze({
  photo: Object.freeze({ size: 54, lh: 1.3, weight: 500, maxLines: 3 }),
  big: Object.freeze({ size: 112, lh: 1.02, weight: 800, maxLines: 5 }),
  body: Object.freeze({ size: 50, lh: 1.42, weight: 500, maxLines: 11 }),
});

/** A post with no photo and at most 80 characters is set big. */
export const POST_BIG_MAX = 80;

/** The gutter between the header and the words: wider in the big case. */
export const POST_GAP = Object.freeze({ big: 56, other: 44 });

/* ------------------------------------------------------------ signature -- */

/** @handle left, the address right, both on this baseline, on the field. */
export const POST_BASELINE = 1704;
export const POST_SIGN_LEFT = 96;
export const POST_SIGN_RIGHT = 984;
export const POST_SIGN_HANDLE_SIZE = 34;
export const POST_SIGN_URL_SIZE = 28;
export const POST_SIGN_URL_ALPHA = 0.75;

/** The top of the signature as the eye reads it: the 34px handle's cap above its baseline. */
export const POST_SIGN_TOP = POST_BASELINE - POST_SIGN_HANDLE_SIZE;

/** The clear field the sheet keeps above the signature, on both formats, measured from
 *  the sheet's shadow rather than its paper. */
export const POST_SIGN_GAP = 96;

/** How far the sheet's shadow reaches below the sheet's own bottom edge: its 24px offset
 *  plus its 60px blur, a safe bound for where the soft edge stops reading. The two ghost
 *  sheets' corners dip under the sheet by at most 468 * sin(6.4°) = 52px, inside it. */
export const POST_SHADOW_REACH = POST_SHADOW.offsetY + POST_SHADOW.blur;

/* ------------------------------------------------------------ the feed -- */

/** 1920 - 1350: how much shorter the feed's canvas is. The sheet band and the photo box
 *  scale with it; the signature sets its own baseline from the feed's bottom edge. */
export const POST_FEED_DROP = POST_CARD.h - POST_FORMATS.feed.h;

/** The feed's top margin: its sheet band starts here. */
export const POST_FEED_TOP = 120;

/** The feed's signature baseline: 96px above the canvas's bottom edge (1350 - 96). */
export const POST_FEED_BASELINE = 1254;

/** The feed's signature top, and the lowest its sheet's shadow may reach: the same 96px
 *  clear gap the story keeps (1220 - 96 - 84 = 1040). */
export const POST_FEED_SIGN_TOP = POST_FEED_BASELINE - POST_SIGN_HANDLE_SIZE;
export const POST_FEED_SHEET_FLOOR = POST_FEED_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH;

/** The feed photo box: the story's minimum at 2/3 (267), and the 525px that still leaves
 *  one caption line in the band (1040 - 120 - 284 - 40 - 70.2). A picture is never
 *  cropped to fit: a tall one keeps the cap and is letterboxed on its own wash. */
export const POST_FEED_PHOTO_MIN = Math.round((POST_PHOTO_MIN * 2) / 3);
export const POST_FEED_PHOTO_CAP = 525;
/** The fallback box when the picture's own size is unknown: the story's 640 at 2/3. */
export const POST_FEED_PHOTO_H = Math.round((POST_PHOTO_H * 2) / 3);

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

/** The lab's relative luminance, used only by onColour(). */
const luminance = ([r, g, b]) => {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** The lab's rule for type on a field: a light one takes black, everything else white. */
export const onColour = (colour) => (luminance(parseColour(colour) || [0, 0, 0]) > 0.4 ? '#111111' : '#ffffff');

/** The lab's mix(), kept exactly: round each channel, print as hex. */
export const mixColour = (a, b, t) => {
  const A = parseColour(a), B = parseColour(b);
  if (!A || !B) return String(a);
  return hexOf(A.map((c, i) => c + (B[i] - c) * t));
};

const colour = (value, fallback) => {
  const rgb = parseColour(value);
  return rgb ? hexOf(rgb) : fallback;
};

/** The lab's THEMES -> the app's theme inputs, used raw (see the header). */
export function postPalette(theme = {}) {
  const t = theme || {};
  return {
    accent: colour(t.accent_color, DEFAULT_ACCENT),
    paper: colour(t.card_color, DEFAULT_PAPER),
    ink: colour(t.text_color, DEFAULT_INK),
  };
}

/* ------------------------------------------------------ background modes -- */

/** The two fields the card can take: the app's accent (the lab's own, the default) and mono. */
export const POST_BACKGROUND_MODES = Object.freeze(['accent', 'mono']);

/**
 * The six tints a mono field can take, in the order the app offers them: ink,
 * deep blue, oxblood, forest, slate, aubergine. Each is a single hue, muted, and
 * dark enough that the paper sheet and its shadow still read on it and onColour()
 * still prints white on it — none is white or near-white (all under 0.25 luminance,
 * so the field never has to take black type over the lab's 0.4 rule).
 */
export const POST_MONO_TINTS = Object.freeze([
  '#1b1e24',   // ink
  '#2f5d8a',   // deep blue
  '#6e1f2b',   // oxblood
  '#24503a',   // forest
  '#3a4450',   // slate
  '#4a2a45',   // aubergine
]);

/**
 * The field and the type printed on it, from the theme and the person's choice. Pure.
 *
 *   { mode: 'accent', ... }  the lab's own card: the accent fills the canvas and
 *                            onColour() picks the type on it (the default);
 *   { mode: 'mono',   ... }  the chosen tint fills it instead, and the accent leaves
 *                            the card entirely: the two ghosts mix the paper into the
 *                            tint by the same rule, the header disc and the signature
 *                            follow the field's colour and its type.
 *
 * An unknown or unusable tint falls back to the first one; an unusable accent to
 * the lab's default, as postPalette() does.
 */
export function postBackground({ mode = POST_BACKGROUND_MODES[0], tint, accent } = {}) {
  if (mode === 'mono') {
    const t = colour(tint, POST_MONO_TINTS[0]);
    return { mode: 'mono', tint: t, field: t, onField: onColour(t) };
  }
  const a = colour(accent, DEFAULT_ACCENT);
  return { mode: 'accent', tint: null, field: a, onField: onColour(a) };
}

/* ------------------------------------------------------------------ type -- */

const FONT_STACK = '"Ubuntu Sans",system-ui,sans-serif';
const HEADER_STACK = '"Ubuntu Sans",sans-serif';

const bodyFont = (weight, size) => `${weight} ${size}px ${FONT_STACK}`;
const headerFont = (weight, size) => `${weight} ${size}px ${HEADER_STACK}`;

/** The lab's three cases from the words and whether there is a photo. Pure. */
export function postType({ text = '', photo = false } = {}) {
  const big = !photo && String(text ?? '').length <= POST_BIG_MAX;
  const t = POST_TYPE[photo ? 'photo' : big ? 'big' : 'body'];
  return { big, ...t, gap: big ? POST_GAP.big : POST_GAP.other };
}

/**
 * The sheet's band: the room the sheet may take above the signature. The floor is the
 * signature's top less the 96px gap and the shadow's reach, so a sheet that fills the
 * band still leaves the handle clear of the paper; the story never rises above 210, and
 * the feed starts at its 120px top margin (POST_FEED_TOP, POST_FEED_SHEET_FLOOR).
 */
export const POST_SHEET_TOP = 210;
export const POST_SHEET_FLOOR = POST_SIGN_TOP - POST_SIGN_GAP - POST_SHADOW_REACH;

/**
 * The sheet's height and top, from the number of lines only. Pure: no canvas,
 * because the test pins the arithmetic without one.
 *
 *   SH = PAD + headH + gap + (photo ? photoH + photoGap : 0) + textH + PAD
 *   SY = round(max(TOP, min(FLOOR - SH, (TOP + FLOOR - SH) / 2)))
 *
 * with (TOP, FLOOR) = the story's (210, 1490) or the feed's (120, 1040). A sheet that
 * fits is centred in its band; one that does not is pushed to the band's top, which the
 * render never asks for: it cuts the caption to the band first (see renderPostCard).
 *
 * `photoH` is the measured box (postPhotoHeight); the lab's 640 is the default
 * when the caller does not know the picture (the feed's 427, its 2/3).
 */
export function postLayout({ lines = 0, photo = false, big = false, photoH, format = 'story' } = {}) {
  const feed = format === 'feed';
  const t = POST_TYPE[photo ? 'photo' : big ? 'big' : 'body'];
  const gap = big ? POST_GAP.big : POST_GAP.other;
  const fallback = feed ? POST_FEED_PHOTO_H : POST_PHOTO_H;
  const ph = photo ? (Number.isFinite(photoH) && photoH > 0 ? photoH : fallback) : 0;
  const photoGap = photo ? POST_PHOTO_GAP : 0;
  const textH = Math.max(0, Number(lines) || 0) * t.size * t.lh;
  const sh = POST_PAD + POST_HEAD_H + gap + (photo ? ph + photoGap : 0) + textH + POST_PAD;
  const top = feed ? POST_FEED_TOP : POST_SHEET_TOP;
  const floor = feed ? POST_FEED_SHEET_FLOOR : POST_SHEET_FLOOR;
  const sy = Math.round(Math.max(top, Math.min(floor - sh, (top + floor - sh) / 2)));
  const photoTop = sy + POST_PAD + POST_HEAD_H + gap;
  const textTop = photoTop + ph + photoGap;
  return { sh, sy, gap, photoH: ph, photoGap, textH, photoTop, textTop, textBottom: textTop + textH };
}

/**
 * The lab's wrap(), kept exactly: split on whitespace, fill each line by
 * measurement, and on overflow ellipsize the last allowed line by trimming
 * characters until "…" fits. g.font must already be set. Exported so the
 * wrapping can be tested against a stub measurer.
 */
export function wrapPost(g, text, maxW, maxLines) {
  if (!(maxLines > 0)) return [];
  const words = String(text ?? '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width <= maxW) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    let last = lines[maxLines - 1];
    while (last && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1).trimEnd();
    lines.length = maxLines;
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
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

/** A rounded-rect subpath, opened. The lab calls the native roundRect; a browser without it
 *  (Safari and iOS before 16.4, Firefox before 112) throws on that call, so the same path is
 *  traced with arcTo instead and the card still draws. */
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

/** A photo or avatar source that is already a bitmap passes through; a URL is
 *  loaded best effort, with a ceiling. A failure is the card's own text-only layout,
 *  never a broken image and never a card that waits forever. */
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

/** `g.filter = value` where the canvas honours it, and false where it does not:
 *  older Safari keeps the assignment on the context but never filters by it. */
function setFilter(g, value) {
  try {
    g.filter = value;
    return g.filter === value;
  } catch { return false; }
}

/** The picture shrunk by POST_PHOTO_SHRINK, for a canvas with no ctx.filter: drawn
 *  back up smoothed, it is the same soft wash the blur gives. The original picture
 *  if a scratch canvas cannot be made. */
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

/** The feed's backdrop (.pimg::before), behind a picture that does not fill its box:
 *  the picture cover-cropped to the box and then past its edge by the blur radius
 *  (so the blur softens into the crop, not into a light rim), blurred, and dimmed
 *  by POST_PHOTO_BACKDROP.dim so the whole picture drawn on top stands out.
 *  The box must already be clipped. */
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

/** The picture, whole, inside the clip rectangle: scaled to fit (never cropped) and
 *  centred, over the same picture blurred to fill the box behind it. A picture whose
 *  shape matches the box covers its backdrop exactly; a taller or wider one sits on
 *  its own blurred bleed instead of on grey bars. */
function paintPhoto(g, img, x, y, w, h, radius) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  g.save();
  rr(g, x, y, w, h, radius);
  g.clip();
  paintBackdrop(g, img, iw, ih, x, y, w, h);
  const k = Math.min(w / iw, h / ih);
  const dw = iw * k, dh = ih * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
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

/* ----------------------------------------------------------------- copy -- */

const cleanHandle = (h) => String(h ?? '').trim().replace(/^@+/, '');

/** `28 nov`, as the lab writes it: day and short month, lower case, no year. */
function shortDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toLowerCase();
}

const initialOf = (name) => Array.from(String(name ?? '').trim())[0] || '';

/* ------------------------------------------------------------- the card -- */

/**
 * @param post      { body, title, created_at, date }: the words and the date.
 * @param author    { handle, displayName } or a bare handle string.
 * @param theme     the app's theme inputs: accent_color, card_color, text_color.
 * @param photoSrc  the post's picture: a URL, an ImageBitmap/HTMLImageElement/
 *                  canvas, or null. A failure falls back to the text-only card.
 * @param avatarSrc the author's face, in the same shapes. Missing or broken
 *                  falls back to the author's initial in the field's disc.
 * @param url       accepted for the caller's sake; the lab's signature prints
 *                  the canonical app.fiiyou.online/<handle> instead.
 * @param format    'story' (1080 x 1920, 9:16) or 'feed' (1080 x 1350, 4:5):
 *                  the same drawing, centred on the shorter canvas.
 * @param background 'accent' (the default, the lab's card) or 'mono': what fills
 *                  the canvas. In mono the accent is not used anywhere on the
 *                  card; the chosen `tint` fields it instead (postBackground).
 * @param tint      the mono tint, one of POST_MONO_TINTS (or any hex); ignored
 *                  in accent mode and falling back to the first tint when unusable.
 * @returns a 1080 x 1920 story canvas, or a 1080 x 1350 feed canvas.
 */
export async function renderPostCard({ post = {}, author = {}, theme = {}, photoSrc = null, avatarSrc = null, url = '', format = 'story', background = POST_BACKGROUND_MODES[0], tint } = {}) {
  void url;
  const pose = POST_FORMATS[format] || POST_FORMATS.story;
  const feed = pose === POST_FORMATS.feed;
  const p = post && typeof post === 'object' ? post : {};
  const a = author && typeof author === 'object' ? author : { handle: author };
  const handle = cleanHandle(a.handle ?? a.username);
  const name = String(a.displayName ?? a.display_name ?? '').trim() || handle;
  const text = String(p.body ?? p.text ?? p.title ?? '').trim();
  const date = shortDate(p.created_at) || String(p.date ?? '').trim();

  await loadFonts();
  const photo = await asImage(photoSrc);
  const avatar = await asImage(avatarSrc);

  const canvas = document.createElement('canvas');
  canvas.width = pose.w; canvas.height = pose.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('post card: no 2d context');

  const pal = postPalette(theme);
  const { field: bg, onField: onBg } = postBackground({ mode: background, tint, accent: pal.accent });
  const type = postType({ text, photo: !!photo });
  const photoH = photo ? postPhotoHeight(photo.naturalWidth || photo.width, photo.naturalHeight || photo.height, feed ? 'feed' : 'story') : 0;

  /* 1. The field: the accent, or the chosen mono tint. */
  g.clearRect(0, 0, pose.w, pose.h);
  g.fillStyle = bg;
  g.fillRect(0, 0, pose.w, pose.h);

  /* 2. Measure the sheet before anything is drawn on it. The caption's ladder is cut to
        the band first, with the same ellipsis: the sheet must stop 96px above the
        signature, shadow included, so a long post shows fewer lines rather than a sheet
        that runs into the handle. The photo box keeps its measured height (never below
        its minimum), so it is the words that give way. */
  const bandTop = feed ? POST_FEED_TOP : POST_SHEET_TOP;
  const bandFloor = feed ? POST_FEED_SHEET_FLOOR : POST_SHEET_FLOOR;
  const fixedNoText = POST_PAD * 2 + POST_HEAD_H + type.gap + (photo ? photoH + POST_PHOTO_GAP : 0);
  const maxLines = Math.max(0, Math.min(type.maxLines,
    Math.floor((bandFloor - bandTop - fixedNoText) / (type.size * type.lh))));
  g.font = bodyFont(type.weight, type.size);
  const lines = wrapPost(g, text, POST_CW, maxLines);
  const L = postLayout({ lines: lines.length, photo: !!photo, big: type.big, photoH, format: feed ? 'feed' : 'story' });

  /* 3. The ghost sheets behind: they make it read as a stack of posts. */
  g.save();
  g.translate(pose.w / 2, L.sy + L.sh / 2);
  for (const ghost of POST_GHOSTS) {
    g.rotate((ghost.angle * Math.PI) / 180);
    g.fillStyle = mixColour(pal.paper, bg, ghost.mix);
    rr(g, -POST_SW / 2, -L.sh / 2, POST_SW, L.sh, POST_SHEET_RADIUS);
    g.fill();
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

  /* 5. Header: the field's disc with the face (or the initial), name, handle, date. */
  let y = L.sy + POST_PAD;
  const avatarX = POST_SX + POST_PAD + POST_AVATAR_R;
  g.fillStyle = bg;
  g.beginPath(); g.arc(avatarX, y + 60, POST_AVATAR_R, 0, 7); g.fill();
  if (avatar) paintAvatar(g, avatar, avatarX, y + 60, POST_AVATAR_R - POST_AVATAR_RING);
  else {
    g.fillStyle = onBg;
    g.font = headerFont(800, 52);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(initialOf(name), avatarX, y + 62);
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  g.fillStyle = pal.ink;
  g.font = headerFont(800, 44);
  if (name) g.fillText(name, POST_SX + POST_PAD + POST_HEAD_TEXT_X, y + 54);
  g.globalAlpha = 0.6;
  g.font = headerFont(500, 34);
  if (handle) g.fillText(`@${handle}`, POST_SX + POST_PAD + POST_HEAD_TEXT_X, y + 100);
  g.textAlign = 'right';
  if (date) g.fillText(date, POST_SX + POST_SW - POST_PAD, y + 54);
  g.textAlign = 'left'; g.globalAlpha = 1;
  y += POST_HEAD_H + L.gap;

  /* 6. The photo, whole, on a blurred copy of itself inside its rounded box. */
  if (photo) {
    paintPhoto(g, photo, POST_SX + POST_PAD, y, POST_CW, L.photoH, POST_PHOTO_RADIUS);
    y += L.photoH + L.photoGap;
  }

  /* 7. The words, on the lab's baselines. */
  g.fillStyle = pal.ink;
  g.font = bodyFont(type.weight, type.size);
  if ('letterSpacing' in g) g.letterSpacing = type.big ? '-2px' : '0px';
  lines.forEach((line, i) => g.fillText(line, POST_SX + POST_PAD,
    Math.round(y + type.size * type.lh * i + type.size * (type.lh + 0.62) / 2 - type.size * 0.1)));
  if ('letterSpacing' in g) g.letterSpacing = '0px';

  /* 8. The signature, on the field, clear of the paper: baseline 1704 on the story and
        1254 on the feed (96px above its bottom edge). The sheet's band stops 96px short
        of the signature's top, shadow included, so the handle always prints on the field
        and takes the field's contrast colour — never the paper's. */
  const baseline = feed ? POST_FEED_BASELINE : POST_BASELINE;
  g.fillStyle = onBg;
  g.font = headerFont(800, POST_SIGN_HANDLE_SIZE);
  if (handle) g.fillText(`@${handle}`, POST_SIGN_LEFT, baseline);
  g.globalAlpha = POST_SIGN_URL_ALPHA;
  g.font = headerFont(500, POST_SIGN_URL_SIZE);
  g.textAlign = 'right';
  if (handle) g.fillText(`app.fiiyou.online/${handle}`, POST_SIGN_RIGHT, baseline);
  g.textAlign = 'left'; g.globalAlpha = 1;

  return canvas;
}

/** The two weights the lab loads, best effort as everywhere, and never longer than
 *  the load limit: a font that does not answer may not hold the whole card. */
async function loadFonts() {
  try {
    if (typeof document === 'undefined' || !document.fonts?.load) return;
    await ceiling(Promise.all([
      document.fonts.load('800 50px "Ubuntu Sans"'),
      document.fonts.load('500 50px "Ubuntu Sans"'),
    ]), LOAD_LIMIT);
  } catch { /* fonts are best effort, here as everywhere else */ }
}
