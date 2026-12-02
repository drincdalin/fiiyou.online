/* ======================================================================
   music.js: the MUSIC card ("ON REPEAT"), ported from the owner's lab
   ("gb-music-cards.html", its musicCard() and the MU samples). One
   1080 x 1920 sheet at 9:16.

   The lab is the design of record, so this file ports its drawing code
   rather than reinterpreting it: the same geometry, the same numbers, the
   same order of drawing. Nothing is "improved" here, except the field:

     * the field is the album cover itself, not the owner's accent. The
       cover is drawn cover-cropped over the whole sheet and blurred hard,
       then darkened by a tonal gradient (the bottom third goes near-black,
       the top stays a little brighter) under a soft vignette. With no
       cover the field is the person's paper under the same gradient. The
       accent never fields the sheet: it is not a background colour here at
       all, only the record's label when there is no cover to take it from;
     * the cover's tone is read back from an 8x8 downsample of it — the
       mean of those 64 pixels, kept in a readable band — and it tints the
       vignette and colours the record's label, so the card takes its
       colour from the record;
     * the ink is the lab's on() applied to the field as the gradient
       leaves it under the words: white on the dark sheet this makes,
       near-black only if a field ever stays light enough;
     * ON REPEAT at 38px / 800 / 5px tracking on baseline 262;
     * the record at (705, 790), radius 345, sliding out to the right of
       the sleeve: its shadow, a groove every 11px, the highlight wedge,
       its label at radius 108 in the cover's tone (the accent when there
       is no cover) and the spindle hole at 13, under a grain of its own;
     * the sleeve, 780 square, centred on (486, 810) and tilted -3 degrees,
       over the lab's two-pass shadow: the cover square-cropped into its
       736 inset, or the lab's generic gradient, or the NO ARTWORK plate,
       then the lab's glare, a soft diagonal light sweep and 800
       deterministic specks (seed 11);
     * the title on baseline 1375, at 128 / 112 / 96 while it fits on one
       line, otherwise at 84 over at most two, with -2px tracking; the
       artist beneath it at 52px / 500 / 80%;
     * the sticker, when given, at (800, 60), 240 wide;
     * the link line centred on 540, once, on baseline 1700, at 80%.

   The finish, added after the lab and drawn in both modes (MUSIC_TEXTURE):
   one deterministic speckle pass over the whole sheet — 26000 one-pixel
   specks from seed 41, not a tiled pattern — a faint diagonal light falloff
   in from the top-left, a wash that takes the bottom third down, the field's
   own vignette, and a 1px inner highlight on the sleeve's top edge. All of it
   is faint on purpose: depth, not noise.

   Two fields (MUSIC_BACKGROUND_MODES):

     * 'cover' — the default, the lab's own: the cover blurred and darkened,
       tinted by its own dominant tone;
     * 'mono' — the same field turned grey and tinted with one of the six
       MUSIC_MONO_TINTS the person chooses: grayscale(100%) blur() over the
       sheet where ctx.filter exists, otherwise a small copy desaturated by
       luminance and smoothed back up, multiplied by the tint. No accent
       anywhere in mono: the record's label is the chosen tint lightened.
       With no artwork at all there is no cover to convert, so mono fields
       the sheet with the tint itself.

   Two deliberate departures, both visible in the exports below:

     * the lab's repeat symbol beside ON REPEAT is hand-drawn (an arc and
       an arrowhead). It is replaced by a real Phosphor glyph, VinylRecord
       (regular weight) — the icon the app already ships for a track — its
       own SVG path filled through Path2D at 40px in the ink. See
       MUSIC_ICON for the path and where it comes from;
     * the title and the artist are ellipsized on whole code points, not on
       UTF-16 units as the lab does, so a name is never cut through a glyph.
       The lab's sizes, ladder and line heights are unchanged.

   No DOM and no canvas package: the card needs none to be tested.
   musicBackground(), musicRecipe(), musicInk(), averageTone(), toneColour(),
   monoFloor(), liftColour(), onColour(), musicPalette(), fitMusicTitle(),
   wrapMusic() and ellipsizeMusic() are pure; renderMusicCard() is the only
   part that needs a 2D context.

   Colours: the card still takes the lab's theme as it stands — { paper,
   accent } — but the accent is no longer a field: the sheet is the cover
   (or the paper), the record's label is the cover's tone (or the accent),
   and the ink is derived from the field as the gradient leaves it.
   ====================================================================== */

/* ------------------------------------------------------------- the sheet -- */

export const MUSIC_CARD = Object.freeze({ w: 1080, h: 1920 });

/** The type column: left edge 96, 888 wide (96 -> 984), as on every card. */
export const MUSIC_MARGIN = 96;
export const MUSIC_COL_W = 888;

/** The vignette's frame: a soft radial wash 540,900 r200 -> r1250 over the
 *  whole field, tinted with the cover's tone (black when there is no cover). */
export const MUSIC_SURFACE = Object.freeze({ cx: 540, cy: 900, r0: 200, r1: 1250 });

/* ---------------------------------------------------------- the background -- */

/**
 * The sheet behind everything: the album cover, blown up and blurred, under a
 * dark tonal gradient. `blur` is the ctx.filter radius; a browser without
 * ctx.filter gets the same wash by shrinking the cover to 1/downscale and
 * smoothing it back up (storyImage.js's blurred(), the same trick).
 * `gradient` is [position down the sheet, black alpha]: the top stays a little
 * brighter, the bottom third goes near-black, so the sleeve and the words sit
 * on it. `tone` is how the cover's own colour is taken: an 8x8 mean, pushed a
 * little more saturated, kept between two luminances so a black cover still
 * gives a label you can see.
 */
export const MUSIC_BG = Object.freeze({
  blur: 60,
  downscale: 60,
  grid: 8,
  gradient: Object.freeze([[0, 0.5], [0.34, 0.44], [0.66, 0.68], [1, 0.93]]),
  vignette: Object.freeze({ mid: 0.16, edge: 0.46, dark: 0.06 }),
  tone: Object.freeze({ min: 0.18, max: 0.6, sat: 1.3, floor: 0.008 }),
});

/* ------------------------------------------------------- background modes -- */

/** The two fields: 'cover' (the lab's, the default) and 'mono'. */
export const MUSIC_BACKGROUND_MODES = Object.freeze(['cover', 'mono']);

/**
 * The six tints a mono sheet can take, in the order the app offers them: ink,
 * deep blue, warm amber, oxblood, forest, slate. Each is dark enough that the
 * words stay white on it (the card still measures through musicInk); the
 * person picks one and the sheet, the record's label and its grooves follow it.
 */
export const MUSIC_MONO_TINTS = Object.freeze([
  '#1b1e24',   // ink
  '#2f5d8a',   // deep blue
  '#b8792b',   // warm amber
  '#6e1f2b',   // oxblood
  '#24503a',   // forest
  '#3a4450',   // slate
]);

/** How the mono field is built: the tint lightened by this much for the
 *  record's label, the groove's alpha, and the luminance the tint is taken
 *  down to for the floor under the grey wash. */
export const MUSIC_MONO = Object.freeze({ label: 0.34, groove: 0.07, floor: 0.05 });

/**
 * The finish, in both modes, and all of it faint: one grain pass over the
 * whole sheet (60000 one-pixel specks, seed 41 — the same card is always the
 * same picture), the corners taken down over the lab's tinted vignette, the
 * diagonal light falling in from the top-left over 760 x 1120, the bottom
 * third taken down from 60% of the sheet, and the sleeve's 1px inner edge
 * highlight.
 */
export const MUSIC_TEXTURE = Object.freeze({
  grain: Object.freeze({ count: 60000, seed: 41, size: 1, colour: 'rgba(255,255,255,.05)' }),
  corner: Object.freeze({ r0: 480, r1: 1020, mid: 0.09, edge: 0.24 }),
  light: Object.freeze({ alpha: 0.06, x: 760, y: 1120 }),
  bottom: Object.freeze([[0.6, 0], [1, 0.18]]),
  edge: Object.freeze({ alpha: 0.55, height: 1 }),
});

/* ---------------------------------------------------------- the eyebrow -- */

/** ON REPEAT, on the margin, on baseline 262, at 85%. */
export const MUSIC_EYEBROW = Object.freeze({
  text: 'ON REPEAT', size: 38, weight: 800, tracking: 5, baseline: 262, alpha: 0.85,
});

/* ------------------------------------------------------------- the icon -- */

/**
 * Phosphor's VinylRecord, regular weight, as the app ships it for a track
 * (src/ui/MusicDock.jsx imports the same icon). The path is the icon's own,
 * copied verbatim from its 256-unit box:
 *
 *   node_modules/@phosphor-icons/react/dist/defs/VinylRecord.es.js
 *
 * The app depends on @phosphor-icons/react, whose dist/defs/*.es.js holds the
 * path data; @phosphor-icons/core is not installed. The lab's hand-drawn arc
 * and arrowhead sat at 24..64 right of ON REPEAT and 230..270 down — 40px
 * square, centred on 250 — and the icon takes that same box.
 */
export const MUSIC_ICON = Object.freeze({
  name: 'VinylRecord',
  weight: 'regular',
  viewBox: 256,
  size: 40,
  gap: 24,
  cy: 250,
  path: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm0-144a56.06,56.06,0,0,0-56,56,8,8,0,0,1-16,0,72.08,72.08,0,0,1,72-72,8,8,0,0,1,0,16Zm72,56a72.08,72.08,0,0,1-72,72,8,8,0,0,1,0-16,56.06,56.06,0,0,0,56-56,8,8,0,0,1,16,0Zm-40,0a32,32,0,1,0-32,32A32,32,0,0,0,160,128Zm-48,0a16,16,0,1,1,16,16A16,16,0,0,1,112,128Z',
});

/* ----------------------------------------------------------- the record -- */

/** The record in its own frame: translate(705, 790), radius 345. */
export const MUSIC_RECORD = Object.freeze({
  cx: 705,
  cy: 790,
  r: 345,
  label: 108,
  hole: 13,
  grooveFrom: 135,
  grooveTo: 336,
  grooveStep: 11,
  groove: 'rgba(255,255,255,.055)',
  wedge: Object.freeze({ r: 342, from: -1.2, to: -0.7 }),
  speckle: Object.freeze({ count: 900, seed: 23, size: 1.8, colour: 'rgba(255,255,255,.05)' }),
});

/** The record's black; the sleeve's cream; the empty plate's two colours. */
export const MUSIC_RECORD_INK = '#0c0c0e';
export const MUSIC_SLEEVE_PAPER = '#f4f0e6';
export const MUSIC_NO_ART_PAPER = '#e8e2d4';
export const MUSIC_NO_ART_INK = '#22262e';

/* ----------------------------------------------------------- the sleeve -- */

/** The cream sleeve: 780 square at (96 + 780 / 2, 810), tilted -3 degrees. */
export const MUSIC_SLEEVE = Object.freeze({
  cx: MUSIC_MARGIN + 390,
  y: 810,
  size: 780,
  inset: 22,          // the cover square is 780 - 44 = 736
  angle: -3,
  radius: 6,
  speckle: Object.freeze({ count: 800, seed: 11, size: 1.8, colour: 'rgba(90,70,40,.08)' }),
});

/* ------------------------------------------------------------ the words -- */

/** The title: the lab's ladder, its line box and its baseline. */
export const MUSIC_TITLE = Object.freeze({
  ladder: Object.freeze([128, 112, 96]),
  min: 84,
  maxLines: 2,
  lh: 1.05,
  tracking: -2,
  baseline: 1375,
});

/** The artist, one line under the title, at 80%. */
export const MUSIC_ARTIST = Object.freeze({ size: 52, weight: 500, alpha: 0.8, gap: 80 });

/** The link line: centred on 540, baseline 1700, 32px, 80%. */
export const MUSIC_FOOTER = Object.freeze({ x: 540, baseline: 1700, size: 32, weight: 500, tracking: 1, alpha: 0.8 });

/** The sticker, when the owner has one: 240 wide at (800, 60). */
export const MUSIC_STARS = Object.freeze({ x: 800, y: 60, w: 240 });

/* --------------------------------------------------------------- colour -- */

const DEFAULT_ACCENT = '#c8141f';
const DEFAULT_PAPER = '#141414';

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

/** The lab's relative luminance. */
const luminance = ([r, g, b]) => {
  const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/** The lab's on(): a light surface takes black, everything else white. */
export const onColour = (colour) => (luminance(parseColour(colour) || [0, 0, 0]) > 0.4 ? '#111111' : '#ffffff');

/**
 * The field, as a recipe the renderer draws from:
 *
 *   {
 *     mode: 'cover' | 'mono',
 *     tint: the chosen mono tint, or null in cover mode,
 *     base: the flat fill under the field, as a hex,
 *     label: the record's label,
 *     grooves: the record's groove colour,
 *     vignette: the hex the vignette's stops are taken from,
 *     greyscale: true when the wash is to be desaturated and tinted,
 *     ink: the text colour, measured as the gradient leaves the field,
 *   }
 *
 * The accent is never in it: cover mode's label falls back to the accent when
 * there is no cover to take a tone from, but that is resolved here, and mono
 * has no accent anywhere.
 *
 * `cover` is the cover's tone as toneColour() leaves it, `true` when there is a
 * cover the sampler could not read, or null when there is no cover at all —
 * mono then fields the sheet with the tint itself. Pure.
 *
 * Called with no mode, tint or cover — ({ paper }, tone), the shape the card
 * used before the modes existed — it is still the flat hex that fills the
 * sheet. musicBackground('mono', tint) is the same as the object form.
 */
export function musicBackground(request = {}, second = null) {
  if (typeof request === 'string') return musicRecipe({ mode: request, tint: second });

  const r = request && typeof request === 'object' ? request : {};
  if ('mode' in r || 'tint' in r || 'cover' in r) return musicRecipe(r);

  /* The flat field on its own, the shape the card used before the modes
     existed: ({ paper }, tone) -> the hex that fills the sheet. */
  const t = parseColour(second);
  const p = parseColour(r.paper) || parseColour(DEFAULT_PAPER);
  return hexOf(t || p);
}

/**
 * The recipe behind musicBackground(): the mode, the tint, and the four
 * colours that follow from them. Pure.
 */
export function musicRecipe({ mode = 'cover', tint, cover = null, paper, accent } = {}) {
  const hasCover = !!cover;

  if (mode === 'mono') {
    const t = parseColour(tint) ? hexOf(parseColour(tint)) : MUSIC_MONO_TINTS[0];
    const label = liftColour(t, MUSIC_MONO.label);
    const floor = monoFloor(t);
    return {
      mode: 'mono',
      tint: t,
      /* No cover to convert: the tint itself fields the sheet. With a cover
         the grey wash covers the sheet, and the floor is a deep tint of the
         chosen colour for the gap at the edges. */
      base: hasCover ? floor : t,
      label,
      grooves: rgbaOf(label, MUSIC_MONO.groove),
      vignette: floor,
      greyscale: hasCover,
      ink: musicInk(hasCover ? floor : t),
    };
  }

  const tone = parseColour(cover) ? hexOf(parseColour(cover)) : null;
  const base = tone || hexOf(parseColour(paper) || parseColour(DEFAULT_PAPER));
  return {
    mode: 'cover',
    tint: null,
    base,
    label: tone || (parseColour(accent) ? hexOf(parseColour(accent)) : DEFAULT_ACCENT),
    grooves: MUSIC_RECORD.groove,
    vignette: tone || '#000000',
    greyscale: false,
    ink: musicInk(base),
  };
}

/** The black alpha the tonal gradient leaves at `t` (0 top -> 1 bottom). Pure. */
export function gradientAlpha(t, stops = MUSIC_BG.gradient) {
  const at = clamp(t, 0, 1);
  for (let i = 1; i < stops.length; i += 1) {
    const [t0, a0] = stops[i - 1];
    const [t1, a1] = stops[i];
    if (at <= t1) return a0 + (a1 - a0) * ((at - t0) / (t1 - t0));
  }
  return stops[stops.length - 1][1];
}

/** sRGB byte -> linear light, and back; the tone is kept in a readable band. */
const toLinear = (c) => { const x = clamp(c, 0, 255) / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v) => {
  const x = clamp(v, 0, 1);
  return (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055) * 255;
};

/**
 * The cover's tone: the mean of its downsample. `pixels` is the RGBA the
 * sampler read back from the 8x8 grid; null when nothing was read. Pure.
 */
export function averageTone(pixels) {
  if (!pixels || !pixels.length) return null;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue;                 // a transparent sample carries no colour
    r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; n += 1;
  }
  return n ? [r / n, g / n, b / n] : null;
}

/**
 * The cover's tone as a colour the card can use: a little more saturated than
 * the average, and kept between MUSIC_BG.tone's two luminances so it reads as a
 * colour rather than as near-black or a blown-out white. Null in, null out.
 * Pure.
 */
export function toneColour(rgb) {
  if (!rgb) return null;
  const { min, max, sat, floor } = MUSIC_BG.tone;
  const mean = (rgb[0] + rgb[1] + rgb[2]) / 3;
  const lin = rgb.map((c) => Math.max(toLinear(mean + (c - mean) * sat), floor));
  // linear light, so the tone can be moved to its band by its own luminance
  const l = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  let out = lin;
  if (l > max) out = lin.map((v) => v * (max / l));                     // down: never clips
  else if (l < min) { const t = (min - l) / (1 - l); out = lin.map((v) => v + (1 - v) * t); } // up toward white
  return hexOf(out.map((v) => toSrgb(v)));
}

/**
 * The ink: the lab's on() applied to the field as the gradient leaves it under
 * the words (the title's own band), so the words and the sheet are chosen
 * together. Pure.
 */
export function musicInk(base) {
  const rgb = parseColour(base) || parseColour(DEFAULT_PAPER);
  const a = gradientAlpha(MUSIC_TITLE.baseline / MUSIC_CARD.h);
  return onColour(hexOf(rgb.map((c) => c * (1 - a))));
}

/**
 * The vignette's own colour: the cover's tone taken down to a dark shade, so
 * the corners carry the record's colour and still darken (a vignette that
 * lightened the corners would be the opposite of a vignette). Black when there
 * is no cover to tint it with. Pure.
 */
export function vignetteColour(tone) {
  const rgb = parseColour(tone);
  if (!rgb) return [0, 0, 0];
  const lin = rgb.map(toLinear);
  const l = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const k = l > MUSIC_BG.vignette.dark ? MUSIC_BG.vignette.dark / l : 1;
  return lin.map((v) => Math.round(clamp(toSrgb(v * k), 0, 255)));
}

/**
 * The mono field's floor: the tint taken down to a near-black of its own hue in
 * linear light, the luminance MUSIC_MONO.floor asks for. Pure.
 */
export function monoFloor(tone) {
  const rgb = parseColour(tone) || parseColour(MUSIC_MONO_TINTS[0]);
  const lin = rgb.map(toLinear);
  const l = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  const k = l > 0 ? clamp(MUSIC_MONO.floor / l, 0, 1) : 0;
  return hexOf(lin.map((v) => toSrgb(v * k)));
}

/** `value` mixed toward white by `amount` (0..1): the mono record's label is
 *  the chosen tint lightened, never the accent. Pure. */
export function liftColour(value, amount = 0.35) {
  const rgb = parseColour(value) || parseColour(DEFAULT_PAPER);
  const k = clamp(amount, 0, 1);
  return hexOf(rgb.map((c) => c + (255 - c) * k));
}

/** A hex as an rgba() string at `alpha`; black when the hex is unusable. Pure. */
const rgbaOf = (value, alpha) => {
  const rgb = parseColour(value) || [0, 0, 0];
  return `rgba(${rgb.join(',')},${alpha})`;
};

const colour = (value, fallback) => {
  const rgb = parseColour(value);
  return rgb ? hexOf(rgb) : fallback;
};

/** The card's theme, used raw: { paper, accent }, with the house defaults when unusable. */
export function musicPalette(theme = {}) {
  const t = theme || {};
  return {
    accent: colour(t.accent, DEFAULT_ACCENT),
    paper: colour(t.paper, DEFAULT_PAPER),
  };
}

/* ----------------------------------------------------------------- type -- */

const FONT_STACK = '"Ubuntu Sans",system-ui,sans-serif';

const titleFont = (size) => `800 ${size}px ${FONT_STACK}`;
const artistFont = () => `${MUSIC_ARTIST.weight} ${MUSIC_ARTIST.size}px ${FONT_STACK}`;

const setTracking = (g, value) => { if ('letterSpacing' in g) g.letterSpacing = value; };

/**
 * The lab's wrap(), kept: split on whitespace, fill each line by measurement,
 * and on overflow trim the last allowed line by whole code points until "…"
 * fits. g.font must already be set. Exported so the wrapping can be tested
 * against a stub measurer.
 */
export function wrapMusic(g, text, maxW, maxLines) {
  if (!(maxLines > 0)) return [];
  const lines = [];
  let line = '';
  for (const word of String(text ?? '').split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= maxW) line = next;
    else { if (line) lines.push(line); line = word; }
  }
  if (line) lines.push(line);

  if (lines.length > maxLines) {
    let last = lines[maxLines - 1];
    const over = () => g.measureText(`${last}…`).width > maxW;
    while (last.includes(' ') && over()) last = last.slice(0, last.lastIndexOf(' '));
    // Whole code points only: never a half glyph, never a lone surrogate.
    while (last && over()) last = Array.from(last).slice(0, -1).join('').trimEnd();
    lines.length = maxLines;
    lines[maxLines - 1] = `${last}…`;
  }
  return lines;
}

/** Shorten `text` with an ellipsis on whole code points until it fits `maxW`. */
export function ellipsizeMusic(g, text, maxW) {
  const s = String(text ?? '');
  if (g.measureText(s).width <= maxW) return s;
  const chars = Array.from(s);
  while (chars.length) {
    const candidate = `${chars.join('').trimEnd()}…`;
    if (g.measureText(candidate).width <= maxW) return candidate;
    chars.pop();
  }
  return g.measureText('…').width <= maxW ? '…' : '';
}

/**
 * The title, down the lab's ladder and stopping at the first step that fits:
 * 128 -> 112 -> 96 on one line, otherwise 84 over at most two, ellipsized on
 * the last. g.font and g.letterSpacing are left as the chosen step needs
 * them. Returns { size, lines }; the title is always at least one line, so
 * the artist keeps its own baseline.
 */
export function fitMusicTitle(g, title) {
  const text = String(title ?? '');
  setTracking(g, `${MUSIC_TITLE.tracking}px`);
  for (const size of MUSIC_TITLE.ladder) {
    g.font = titleFont(size);
    if (g.measureText(text).width <= MUSIC_COL_W) return { size, lines: [text] };
  }
  g.font = titleFont(MUSIC_TITLE.min);
  return { size: MUSIC_TITLE.min, lines: wrapMusic(g, text, MUSIC_COL_W, MUSIC_TITLE.maxLines) };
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

/** A cover that is already a bitmap passes through; a URL loads best effort, with a
 *  ceiling. A failure is the sleeve's own NO ARTWORK plate, never a broken image and
 *  never a card that waits forever. */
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

/** Cover crop, centred, in the sleeve's own frame. */
function cover(g, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = Math.max(w / iw, h / ih);
  const dw = iw * k, dh = ih * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/**
 * Does this context really take `value` as a filter? ctx.filter is not
 * everywhere (Safari before 16.4, and any context that only pretends to have
 * it): set it, read it back.
 */
function filters(g, value) {
  if (!('filter' in g)) return false;
  const before = g.filter;
  g.filter = value;
  const ok = g.filter === value;
  g.filter = before;
  return ok;
}

/**
 * The cover over the whole sheet, cover-cropped, past the edges by the blur's
 * own reach so the wash does not fade out at the border. The crop stays the
 * sheet's own: the padding is proportional, so nothing is stretched.
 */
function wash(g, img, w = MUSIC_CARD.w, h = MUSIC_CARD.h) {
  const padX = MUSIC_BG.blur * 2;
  const padY = (padX * h) / w;
  cover(g, img, -padX, -padY, w + padX * 2, h + padY * 2);
}

/**
 * The blurred cover over the sheet. ctx.filter blurs it in one pass where the
 * browser has it; without it the same wash comes from shrinking the cover to
 * 1/downscale and smoothing it back up (storyImage.js's blurred(), the same
 * trick) — coarser, and it looks it, but the card still draws.
 *
 * `mono` asks for the same wash in grey: grayscale(100%) rides along in the
 * same filter where it exists, and the shrunk copy is desaturated by hand
 * where it does not.
 */
function paintWash(g, img, mono = false) {
  const value = mono ? `grayscale(100%) blur(${MUSIC_BG.blur}px)` : `blur(${MUSIC_BG.blur}px)`;
  if (filters(g, value)) {
    g.save();
    g.filter = value;
    wash(g, img);
    g.restore();
    return;
  }
  const w = Math.max(2, Math.round(MUSIC_CARD.w / MUSIC_BG.downscale));
  const h = Math.max(2, Math.round(MUSIC_CARD.h / MUSIC_BG.downscale));
  const scratch = document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const s = scratch.getContext('2d');
  if (!s) { wash(g, img); return; }              // no scratch: unblurred beats nothing
  if ('imageSmoothingQuality' in s) s.imageSmoothingQuality = 'high';
  cover(s, img, 0, 0, w, h);
  if (mono) desaturate(s, w, h);
  const padX = MUSIC_BG.blur * 2;
  const padY = (padX * MUSIC_CARD.h) / MUSIC_CARD.w;
  g.save();
  if ('imageSmoothingQuality' in g) g.imageSmoothingQuality = 'high';
  g.drawImage(scratch, -padX, -padY, MUSIC_CARD.w + padX * 2, MUSIC_CARD.h + padY * 2);
  g.restore();
}

/**
 * The mono fallback's grey: every pixel of the small copy is replaced by its
 * own luminance (the 0.2126/0.7152/0.0722 the ink rule uses), then the copy is
 * drawn back up with smoothing. A context that can read or write no pixels
 * keeps the colour; the tint's multiply still darkens it.
 */
function desaturate(s, w, h) {
  if (typeof s.getImageData !== 'function' || typeof s.putImageData !== 'function') return;
  try {
    const pixels = s.getImageData(0, 0, w, h);
    const px = pixels.data;
    for (let i = 0; i + 3 < px.length; i += 4) {
      const l = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
      px[i] = l;
      px[i + 1] = l;
      px[i + 2] = l;
    }
    s.putImageData(pixels, 0, 0);
  } catch { /* a tainted scratch keeps its colour */ }
}

/**
 * The cover's tone, read back from the 8x8 downsample of it: the record's
 * label and the vignette's tint come from the record itself, not the owner's
 * accent. Null when the pixels cannot be read (a tainted canvas, no
 * getImageData, a broken bitmap): the card then keeps its paper and the
 * accent, and still prints.
 */
function coverTone(img) {
  try {
    const n = MUSIC_BG.grid;
    const scratch = document.createElement('canvas');
    scratch.width = n;
    scratch.height = n;
    const s = scratch.getContext('2d', { willReadFrequently: true });
    if (!s || typeof s.getImageData !== 'function') return null;
    cover(s, img, 0, 0, n, n);
    return toneColour(averageTone(s.getImageData(0, 0, n, n).data));
  } catch { return null; }
}

/** The lab's two-pass shadow, then the fill it belongs to. */
function shadowFill(g, x, y, w, h, r, fill) {
  g.save();
  g.fillStyle = fill;
  g.shadowColor = 'rgba(0,0,0,.34)';
  g.shadowBlur = 70;
  g.shadowOffsetY = 34;
  rr(g, x, y, w, h, r);
  g.fill();
  g.shadowColor = 'rgba(0,0,0,.42)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 5;
  rr(g, x, y, w, h, r);
  g.fill();
  g.restore();
}

/** The deterministic grain: a linear congruential list of specks from one seed,
 *  so the same card is always the same picture (the lab's 800 on the sleeve,
 *  seed 11; the record's own pass is seed 23). */
function speckle(g, x, y, w, h, { count, seed, size, colour: fill }) {
  let sd = seed;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  g.fillStyle = fill;
  for (let i = 0; i < count; i += 1) g.fillRect(x + rnd() * w, y + rnd() * h, size, size);
}

/* ------------------------------------------------------------- the card -- */

/**
 * 1. The field: the recipe's base as a flat fill (so the sheet is never a
 * hole), the cover blown up and blurred over it — grey and multiplied by the
 * tint in mono — the tonal gradient down the sheet, then the vignette in the
 * field's own dark colour, and finally the finish: the light falloff, the
 * bottom third and the grain.
 */
function paintSurface(g, { bg, img }) {
  g.clearRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);
  g.fillStyle = bg.base;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);

  const mono = bg.mode === 'mono';
  if (img) {
    paintWash(g, img, mono);
    /* Mono: the grey wash multiplied by the chosen tint is the duotone from
       near-black to that tint — none of the cover's own colour survives it,
       and no accent is involved. */
    if (mono) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = bg.tint;
      g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);
      g.restore();
    }
  }

  const tonal = g.createLinearGradient(0, 0, 0, MUSIC_CARD.h);
  for (const [at, alpha] of MUSIC_BG.gradient) tonal.addColorStop(at, `rgba(0,0,0,${alpha})`);
  g.fillStyle = tonal;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);

  /* The vignette takes the field's own dark colour — the cover's tone in cover
     mode, the tint's floor in mono — and stays black without a cover: the
     corners belong to the field, not the accent. */
  const rgb = vignetteColour(bg.vignette);
  const washAt = (a) => `rgba(${rgb.join(',')},${a})`;
  const vignette = g.createRadialGradient(MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, MUSIC_SURFACE.r0,
    MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, MUSIC_SURFACE.r1);
  vignette.addColorStop(0, washAt(0));
  vignette.addColorStop(0.55, washAt(MUSIC_BG.vignette.mid));
  vignette.addColorStop(1, washAt(MUSIC_BG.vignette.edge));
  g.fillStyle = vignette;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);

  paintLight(g);
  paintGrain(g);

  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  setTracking(g, '0px');
}

/**
 * The light: the corners taken down a little further over the field's own
 * tinted vignette, a faint diagonal falloff in from the top-left — the lamp
 * the sleeve is under — and a wash that takes the bottom third down so the
 * words and the link have a floor to stand on. All over the whole sheet, all
 * underneath the grain.
 */
function paintLight(g) {
  const T = MUSIC_TEXTURE;
  const corner = g.createRadialGradient(MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, T.corner.r0,
    MUSIC_SURFACE.cx, MUSIC_SURFACE.cy, T.corner.r1);
  corner.addColorStop(0, 'rgba(0,0,0,0)');
  corner.addColorStop(0.6, `rgba(0,0,0,${T.corner.mid})`);
  corner.addColorStop(1, `rgba(0,0,0,${T.corner.edge})`);
  g.fillStyle = corner;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);

  const light = g.createLinearGradient(0, 0, T.light.x, T.light.y);
  light.addColorStop(0, `rgba(255,255,255,${T.light.alpha})`);
  light.addColorStop(0.55, 'rgba(255,255,255,.02)');
  light.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = light;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);

  const bottom = g.createLinearGradient(0, 0, 0, MUSIC_CARD.h);
  for (const [at, alpha] of T.bottom) bottom.addColorStop(at, `rgba(0,0,0,${alpha})`);
  g.fillStyle = bottom;
  g.fillRect(0, 0, MUSIC_CARD.w, MUSIC_CARD.h);
}

/** The grain: one seeded pass of 1px specks over the whole sheet, so the
 *  field has tooth at 1:1 and the same card always prints the same grain. */
function paintGrain(g) {
  speckle(g, 0, 0, MUSIC_CARD.w, MUSIC_CARD.h, MUSIC_TEXTURE.grain);
}

/** 3. The Phosphor glyph beside ON REPEAT, 40px, in the ink. */
function paintIcon(g, x, y, ink) {
  const Path = globalThis.Path2D;
  if (typeof Path !== 'function') return;
  g.save();
  g.translate(x, y);
  g.scale(MUSIC_ICON.size / MUSIC_ICON.viewBox, MUSIC_ICON.size / MUSIC_ICON.viewBox);
  g.fillStyle = ink;
  g.fill(new Path(MUSIC_ICON.path));
  g.restore();
}

/** 4. The record, sliding out to the right of the sleeve. `groove` is the
 *  recipe's: white in cover mode, the lightened tint in mono. */
function paintRecord(g, label, groove) {
  const R = MUSIC_RECORD;
  g.save();
  g.translate(R.cx, R.cy);

  g.shadowColor = 'rgba(0,0,0,.4)';
  g.shadowBlur = 50;
  g.shadowOffsetY = 24;
  g.fillStyle = MUSIC_RECORD_INK;
  g.beginPath();
  g.arc(0, 0, R.r, 0, 7);
  g.fill();
  g.shadowColor = 'transparent';

  /* The record's own grain, clipped to the disc: the sound of the surface. */
  g.save();
  g.beginPath();
  g.arc(0, 0, R.r, 0, 7);
  g.clip();
  speckle(g, -R.r, -R.r, R.r * 2, R.r * 2, R.speckle);
  g.restore();

  g.strokeStyle = groove;
  g.lineWidth = 2;
  for (let r = R.grooveFrom; r < R.grooveTo; r += R.grooveStep) {
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.stroke();
  }

  g.fillStyle = 'rgba(255,255,255,.06)';
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, R.wedge.r, R.wedge.from, R.wedge.to);
  g.closePath();
  g.fill();

  g.fillStyle = label;
  g.beginPath();
  g.arc(0, 0, R.label, 0, 7);
  g.fill();

  g.fillStyle = MUSIC_RECORD_INK;
  g.beginPath();
  g.arc(0, 0, R.hole, 0, 7);
  g.fill();

  g.restore();
}

/** 5. The sleeve: cream, tilted, with the cover (or the generic art, or NO ARTWORK). */
function paintSleeve(g, img, generic) {
  const S = MUSIC_SLEEVE.size;
  const C = S - MUSIC_SLEEVE.inset * 2;                 // 736

  g.save();
  g.translate(MUSIC_SLEEVE.cx, MUSIC_SLEEVE.y);
  g.rotate((MUSIC_SLEEVE.angle * Math.PI) / 180);
  shadowFill(g, -S / 2, -S / 2, S, S, MUSIC_SLEEVE.radius, MUSIC_SLEEVE_PAPER);

  /* The paper catches the light on its top edge: 1px inside the edge (so it
     lands on the paper rather than on the anti-aliased boundary), inset by the
     corner radius so it never pokes out of the rounded corner. */
  g.fillStyle = `rgba(255,255,255,${MUSIC_TEXTURE.edge.alpha})`;
  g.fillRect(-S / 2 + MUSIC_SLEEVE.radius, -S / 2 + MUSIC_TEXTURE.edge.height,
    S - MUSIC_SLEEVE.radius * 2, MUSIC_TEXTURE.edge.height);

  g.save();
  g.beginPath();
  g.rect(-C / 2, -C / 2, C, C);
  g.clip();

  if (img) {
    cover(g, img, -C / 2, -C / 2, C, C);
  } else if (generic) {
    const art = g.createLinearGradient(-C / 2, -C / 2, C / 2, C / 2);
    art.addColorStop(0, '#f2b134');
    art.addColorStop(1, '#2f5d8a');
    g.fillStyle = art;
    g.fillRect(-C / 2, -C / 2, C, C);
    g.fillStyle = 'rgba(255,255,255,.85)';
    g.beginPath();
    g.arc(80, -70, 190, 0, 7);
    g.fill();
    g.fillStyle = '#1d2b3a';
    g.beginPath();
    g.arc(-130, 160, 130, 0, 7);
    g.fill();
  } else {
    g.fillStyle = MUSIC_NO_ART_PAPER;
    g.fillRect(-C / 2, -C / 2, C, C);
    g.fillStyle = MUSIC_NO_ART_INK;
    g.globalAlpha = 0.5;
    g.font = `800 40px ${FONT_STACK}`;
    setTracking(g, '5px');
    g.textAlign = 'center';
    g.fillText('NO ARTWORK', 0, 14);
    g.textAlign = 'left';
    setTracking(g, '0px');
    g.globalAlpha = 1;
  }

  const glare = g.createLinearGradient(-C / 2, -C / 2, C / 2, C / 2);
  glare.addColorStop(0, 'rgba(255,255,255,.16)');
  glare.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.fillStyle = glare;
  g.fillRect(-C / 2, -C / 2, C, C);

  /* A soft diagonal sweep across the sleeve: one band of light, corner to
     corner, so the cover reads as a printed sleeve under a lamp. */
  const sweep = g.createLinearGradient(-C / 2, -C / 2, C / 2, C / 2);
  sweep.addColorStop(0, 'rgba(255,255,255,0)');
  sweep.addColorStop(0.34, 'rgba(255,255,255,0)');
  sweep.addColorStop(0.5, 'rgba(255,255,255,.1)');
  sweep.addColorStop(0.66, 'rgba(255,255,255,0)');
  sweep.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = sweep;
  g.fillRect(-C / 2, -C / 2, C, C);
  g.restore();

  speckle(g, -S / 2, -S / 2, S, S, MUSIC_SLEEVE.speckle);
  g.restore();
}

/** 7. The link line, centred, once, in the ink the field was given. */
function paintFooter(g, ink, user) {
  g.fillStyle = ink;
  g.globalAlpha = MUSIC_FOOTER.alpha;
  g.font = `${MUSIC_FOOTER.weight} ${MUSIC_FOOTER.size}px ${FONT_STACK}`;
  setTracking(g, `${MUSIC_FOOTER.tracking}px`);
  g.textAlign = 'center';
  g.fillText(`app.fiiyou.online/${user}`, MUSIC_FOOTER.x, MUSIC_FOOTER.baseline);
  g.globalAlpha = 1;
  g.textAlign = 'left';
  setTracking(g, '0px');
}

/**
 * @param track   { title, artist, cover, generic, mode, tint }: the song. `cover`
 *                is a URL, an ImageBitmap/HTMLImageElement/canvas, or null; a
 *                cover that fails or takes longer than four seconds prints the
 *                NO ARTWORK plate, and the field falls back to the person's
 *                paper. `generic` prints the lab's gradient art when there is
 *                no cover at all. `mode` is MUSIC_BACKGROUND_MODES' 'cover'
 *                (the default) or 'mono'; in mono `tint` is one of
 *                MUSIC_MONO_TINTS (any hex is accepted, the first tint is the
 *                fallback) and the field is the cover turned grey and tinted.
 * @param owner   { user, theme: { paper, accent } }: whose card it is, and
 *                their two colours (see the header). The accent colours the
 *                record's label only when there is no cover to take it from.
 * @param stars   the owner's sticker: a URL or a bitmap, or null/absent for none.
 * @returns a 1080 x 1920 canvas.
 */
export async function renderMusicCard({ track = {}, owner = {}, stars = null } = {}) {
  const t = track && typeof track === 'object' ? track : {};
  const o = owner && typeof owner === 'object' ? owner : {};
  const theme = musicPalette(o.theme);
  const user = String(o.user ?? '').trim().replace(/^@+/, '');

  await loadFonts();
  const [img, sticker] = await Promise.all([asImage(t.cover), asImage(stars)]);

  const canvas = document.createElement('canvas');
  canvas.width = MUSIC_CARD.w;
  canvas.height = MUSIC_CARD.h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('music card: no 2d context');

  /* The card's colour is the record's own: the cover's tone tints the field and
     colours the label. With no cover, or one that cannot be sampled, the
     person's paper fields the sheet and the accent keeps the label. In mono
     the field is the cover turned grey and multiplied by the chosen tint. */
  const tone = img ? coverTone(img) : null;
  const bg = musicBackground({
    mode: t.mode,
    tint: t.tint,
    cover: tone || (img ? true : null),
    paper: theme.paper,
    accent: theme.accent,
  });

  /* 1. The field: the base, the blurred cover (grey and tinted in mono), the
        tonal gradient, the vignette, the light and the grain. */
  paintSurface(g, { bg, img });

  /* 2. ON REPEAT on the margin, at 85%. */
  g.fillStyle = bg.ink;
  g.globalAlpha = MUSIC_EYEBROW.alpha;
  g.font = `${MUSIC_EYEBROW.weight} ${MUSIC_EYEBROW.size}px ${FONT_STACK}`;
  setTracking(g, `${MUSIC_EYEBROW.tracking}px`);
  g.fillText(MUSIC_EYEBROW.text, MUSIC_MARGIN, MUSIC_EYEBROW.baseline);
  const labelW = g.measureText(MUSIC_EYEBROW.text).width;
  g.globalAlpha = 1;
  setTracking(g, '0px');

  /* 3. The Phosphor record, in the box the lab's hand-drawn mark took. */
  paintIcon(g, MUSIC_MARGIN + labelW + MUSIC_ICON.gap, MUSIC_ICON.cy - MUSIC_ICON.size / 2, bg.ink);

  /* 4. The record behind the sleeve, its label in the field's colour. */
  paintRecord(g, bg.label, bg.grooves);

  /* 5. The sleeve, over the record's left half. */
  paintSleeve(g, img, !!t.generic);

  /* 6. The title, then the artist under it. */
  const fit = fitMusicTitle(g, t.title);
  g.fillStyle = bg.ink;
  g.font = titleFont(fit.size);
  fit.lines.forEach((line, i) => {
    g.fillText(line, MUSIC_MARGIN, MUSIC_TITLE.baseline + i * fit.size * MUSIC_TITLE.lh);
  });
  setTracking(g, '0px');

  g.globalAlpha = MUSIC_ARTIST.alpha;
  g.font = artistFont();
  g.fillText(ellipsizeMusic(g, t.artist, MUSIC_COL_W), MUSIC_MARGIN,
    MUSIC_TITLE.baseline + (fit.lines.length - 1) * fit.size * MUSIC_TITLE.lh + MUSIC_ARTIST.gap);
  g.globalAlpha = 1;

  /* 7. The owner's sticker, over the top right of the sheet. */
  if (sticker) {
    const iw = sticker.naturalWidth || sticker.width;
    const ih = sticker.naturalHeight || sticker.height;
    g.drawImage(sticker, MUSIC_STARS.x, MUSIC_STARS.y, MUSIC_STARS.w, (MUSIC_STARS.w * ih) / iw);
  }

  /* 8. The link, once, in the ink the field was given. */
  paintFooter(g, bg.ink, user);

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
