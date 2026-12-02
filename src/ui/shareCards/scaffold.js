/* ======================================================================
   scaffold.js: the machine every share card is printed on. docs/SHARE_CARDS.md
   §0-§5, §6.0, §7, §8. A card is one sheet off a press that has been set up for
   one person: their paper, their ink, their accent. This file holds the parts
   that are identical on all five cards, so the five layouts only place content.

   What lives here: the canvas and safe-area constants, the Imprint's geometry
   (§2), the type scale (§3), the palette and its two fallbacks (§4), the single
   texture — one flat dot screen (§5) — and the two text-fitting helpers.

   The rules this file is allowed to break:
     * no gradients, no blur, no drop shadows, no randomness, no network;
     * every colour comes from paletteFor() (or the spec's neutral fallback);
       the only colour literals below are the defaults and the neutral pair;
     * nothing touches the DOM; every drawing helper takes the 2D context,
       so the geometry and the palette are testable in plain node.

   The palette maths (parse / hex / lum / contrast / mix / ensure / bestExtreme)
   is copied verbatim from src/ui/appTheme.js:26-39 because that module keeps
   those helpers private. Same code, same numbers, same 0.12 headroom.
   ====================================================================== */

/* ------------------------------------------------------------- the sheet */

export const CARD_W = 1080;
export const CARD_H = 1920;

/** The platform's bands: no type, no rule, no Imprint above SAFE_TOP or below SAFE_BOT (§7). */
export const SAFE_TOP = 190;
export const SAFE_BOT = 1730;

/** §6.0: the three layout constants every card shares. */
export const MARGIN_X = 96;       // left edge of the type column
export const COL_W = 888;         // width of the type column (96 -> 984)
export const CONTENT_END = 1504;  // the content band stops here; 1504 -> 1600 is the clear gutter

/* ------------------------------------------------- the Imprint (§2) ------ */

/** The tick is flush on top of the rule's left end and shares its 6px width. The right end has no tick. */
export const IMPRINT_TICK = Object.freeze({ x: 96, y: 1600, w: 6, h: 30 });
/** The 6px rule, dimensioned by the margin. */
export const IMPRINT_RULE = Object.freeze({ x: 96, y: 1630, w: 888, h: 6 });
/** The only 2px line on the sheet: 4px under the rule, same width. */
export const IMPRINT_HAIRLINE = Object.freeze({ x: 96, y: 1640, w: 888, h: 2 });
/** The text box: 96,1660,888,52 — bottom 1712, 208px clear of the canvas edge. */
export const IMPRINT_LINE = Object.freeze({ x: 96, y: 1660, w: 888, h: 52 });
/** Both baselines sit on 1704, inside the text box. */
export const IMPRINT_BASELINE = 1704;
/** @handle in L1, left-aligned on the margin. */
export const IMPRINT_HANDLE_X = 96;
/** app.fiiyou.online/<handle> in L2, right-aligned to the column's right edge. */
export const IMPRINT_URL_RIGHT = 984;

/* -------------------------------------------------- type scale (§3) ------ */

/* All px on the 1080 x 1920 canvas (§3.2). `condense` is the horizontal squeeze
   of the display register (canvas cannot select the width axis, so draw with
   scale(0.86, 1) and measure inside the transform, §3.4.3). `tracking` is em;
   `lh` is the line box and every box reserves `lines * lh + 0.22 * size` (§3.4.2).
   Sizes are the named constants cards use; the ladders (152 -> 96, §3.5) are
   applied at draw time by the card, never below the minimum named here. */
export const TYPE_SCALE = Object.freeze({
  D1: Object.freeze({ size: 152, weight: 800, condense: 0.86, tracking: -0.02, lh: 140, maxLines: 2 }),   // 1 at 152, 2 at 96 (§3.5 case 1)
  D2: Object.freeze({ size: 96, weight: 800, condense: 0.86, tracking: -0.015, lh: 104, maxLines: 3 }),
  D3: Object.freeze({ size: 96, weight: 800, condense: 0.86, tracking: -0.02, lh: 96, maxLines: 1 }),
  T1: Object.freeze({ size: 48, weight: 500, condense: 1, tracking: 0, lh: 72, maxLines: 7 }),
  T2: Object.freeze({ size: 40, weight: 500, condense: 1, tracking: 0, lh: 56, maxLines: 2 }),
  L1: Object.freeze({ size: 28, weight: 700, condense: 1, tracking: 0.08, lh: 40, maxLines: 1 }),
  L2: Object.freeze({ size: 24, weight: 500, condense: 1, tracking: 0.06, lh: 32, maxLines: 1 }),
  N1: Object.freeze({ size: 32, weight: 700, condense: 1, tracking: 0.04, lh: 40, maxLines: 1 }),
});

const SANS = '"Ubuntu Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"Ubuntu Sans Mono", ui-monospace, Menlo, Consolas, monospace';
const MONO_ROLES = ['L1', 'L2', 'N1'];

/** A canvas font string for a scale id. Canvas has no width axis, so the display squeeze is a transform, not a font. */
export function fontFor(id) {
  const t = TYPE_SCALE[id];
  if (!t) throw new Error(`unknown type scale id: ${id}`);
  return `${t.weight} ${t.size}px ${MONO_ROLES.includes(id) ? MONO : SANS}`;
}

/* ------------------------------------------------------- palette (§4) ---- */

/* §4.1: three theme keys only. The spec names these defaults; PAPER's #111111
   is MONO_COLORS.card_color (THEME_DEFAULTS.card_color is #141414 — spec gap,
   the spec's own value is used). */
const DEFAULT_PAPER = '#111111';
const DEFAULT_INK = '#f2f2f2';
const DEFAULT_ACCENT = '#b3121b';

/** §4.4 stage 1: the pair already in the codebase (storyImage.js CARD_NEUTRAL), 16.7:1. */
export const NEUTRAL = Object.freeze({ paper: '#0e0e10', ink: '#f5f3ee' });

const parse = (h) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(h || '').trim());
  if (!m) return null;
  let s = m[1]; if (s.length === 3) s = [...s].map((c) => c + c).join('');
  const n = parseInt(s, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const hex = (rgb) => '#' + rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, '0')).join('');
const lum = ([r, g, b]) => { const f = (c) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

const BLACK = [0, 0, 0], WHITE = [255, 255, 255];

/* appTheme.js:32 and :39, verbatim: nudge `c` toward `toward` in 2% steps until
   every surface in `on` reaches `min` + 0.12; stop at `toward` so it terminates. */
const ensure = (c, on, min, toward) => {
  const goal = min + 0.12;
  let v = c;
  for (let k = 0.02; k <= 1.0001 && on.some((s) => contrast(v, s) < goal); k += 0.02) v = mix(c, toward, k);
  return v;
};
const bestExtreme = (on) => (Math.min(...on.map((s) => contrast(BLACK, s))) >= Math.min(...on.map((s) => contrast(WHITE, s))) ? BLACK : WHITE);

/** The accent rule (§4.3): nudged toward the card's ink until it reaches 3:1 on the paper.
 *  Returns the hex, or null when even the ink cannot get it there — §4.4 stage 2 then drops
 *  the accent and the Imprint is drawn in INK2. Exported so the fallback can be tested on its
 *  own: paletteFor can never reach it, because its ink is always at ≥ 4.5:1 already. */
export function accentFor(paper, ink, accent) {
  const P = parse(paper), K = parse(ink), A = parse(accent);
  if (!P || !K || !A) return null;
  const out = ensure(A, [P], 3.0, K);
  return contrast(out, P) >= 3 ? hex(out) : null;
}

/** The card's palette, computed in the order §4.4 gives. Always returns a usable sheet:
 *  paper, ink (INK), accent (Imprint only, or dropped to INK2), mute (INK3) and label (INK2).
 *  Roles per §4.2: ink = D1/D2/D3/T1/T2; label = L1 + the imprint hairline; mute = L2. */
export function paletteFor(theme = {}) {
  const t = theme || {};
  let paper = parse(t.card_color) || parse(DEFAULT_PAPER);
  let ink = ensure(parse(t.text_color) || parse(DEFAULT_INK), [paper], 4.5, bestExtreme([paper]));

  // §4.4 stage 1: a pair that still cannot reach 4.5:1 is replaced wholesale by the neutral pair.
  if (contrast(ink, paper) < 4.5) { paper = parse(NEUTRAL.paper); ink = parse(NEUTRAL.ink); }

  const label = ensure(mix(paper, ink, 0.70), [paper], 4.5, ink);   // INK2
  const mute = ensure(mix(paper, ink, 0.52), [paper], 4.5, ink);    // INK3

  const raw = parse(t.accent_color) || parse(DEFAULT_ACCENT);
  const accent = accentFor(hex(paper), hex(ink), hex(raw)) || hex(label);   // §4.4 stage 2

  return { paper: hex(paper), ink: hex(ink), accent, mute: hex(mute), label: hex(label) };
}

/* ------------------------------------------------ the texture (§5) ------- */

/* One screen, and nothing else: a flat tint of round dots on a 12px lattice,
   ink at 4.5% (9.0% on the one permitted doubled plate). The lattice is
   arithmetic — x = 12k, y = 12j — so it is byte-identical on every render, in
   every browser, and needs no random state at all. `seed` is accepted for API
   stability and deliberately does not move the lattice. */
export const SCREEN = Object.freeze({ pitch: 12, radius: 1.5, opacity: 0.045, doubleOpacity: 0.09 });

/**
 * Draw the dot screen over the whole 0,0,1080,1920 sheet, or over whatever
 * region the caller has clipped to (plates are excluded by the caller).
 * `opacity` is snapped to the two densities §5 permits: 0.045, or 0.09 when
 * `kind` is 'screen-double' or opacity is at least the doubled value.
 * `ink` is the palette's ink; if omitted the current fillStyle is used.
 */
export function drawTexture(g, { seed = 0, kind = 'screen', opacity, ink } = {}) {
  const colour = parse(ink) ? String(ink) : (parse(g.fillStyle) ? String(g.fillStyle) : null);
  if (!colour) return;
  const alpha = kind === 'screen-double' || (Number.isFinite(opacity) && opacity >= (SCREEN.opacity + SCREEN.doubleOpacity) / 2)
    ? SCREEN.doubleOpacity
    : SCREEN.opacity;

  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = colour;
  g.beginPath();
  for (let y = 0; y < CARD_H; y += SCREEN.pitch) {
    for (let x = 0; x < CARD_W; x += SCREEN.pitch) {
      g.moveTo(x + SCREEN.radius, y);
      g.arc(x, y, SCREEN.radius, 0, Math.PI * 2);
    }
  }
  g.fill();
  g.restore();
}

/* --------------------------------------------------- the Imprint (§2) ---- */

const setTracking = (g, id) => {
  const t = TYPE_SCALE[id];
  if ('letterSpacing' in g) g.letterSpacing = `${(t.tracking * t.size).toFixed(2)}px`;
};

/**
 * The one signature device: tick + rule in the accent, the 2px hairline in INK2,
 * @handle on the left and the URL on the right, both on baseline 1704.
 * `ink` is the palette (or just its ink string, which then serves all text
 * colours); `accent` is the palette's accent, already through the §4.4 gate.
 * Without an accent the mark is drawn in INK2 and no second colour appears.
 */
export function drawImprint(g, { handle = '', url = '', accent, ink } = {}) {
  const family = ink && typeof ink === 'object' ? ink : { ink, label: ink, mute: ink };
  const INK2 = family.label || family.ink;
  const INK3 = family.mute || INK2;
  const mark = parse(accent) ? accent : INK2;

  g.save();

  g.fillStyle = mark;
  g.fillRect(IMPRINT_TICK.x, IMPRINT_TICK.y, IMPRINT_TICK.w, IMPRINT_TICK.h);
  g.fillRect(IMPRINT_RULE.x, IMPRINT_RULE.y, IMPRINT_RULE.w, IMPRINT_RULE.h);

  g.fillStyle = INK2;
  g.fillRect(IMPRINT_HAIRLINE.x, IMPRINT_HAIRLINE.y, IMPRINT_HAIRLINE.w, IMPRINT_HAIRLINE.h);

  g.textBaseline = 'alphabetic';
  if (handle) {
    g.font = fontFor('L1'); setTracking(g, 'L1');
    g.fillStyle = INK2;
    g.textAlign = 'left';
    g.fillText(String(handle), IMPRINT_HANDLE_X, IMPRINT_BASELINE);
  }
  if (url) {
    g.font = fontFor('L2'); setTracking(g, 'L2');
    g.fillStyle = INK3;
    g.textAlign = 'right';
    g.fillText(String(url), IMPRINT_URL_RIGHT, IMPRINT_BASELINE);
  }

  g.restore();
}

/* ------------------------------------------------ text fitting (§3.5) ---- */

/* Both helpers work on whole code points (Array.from), never on UTF-16 units,
   so an emoji or any astral glyph is dropped entire — no half-character, no
   lone surrogate. Callers measure inside the display transform (§3.4.3), i.e.
   pass maxW already divided by 0.86 for condensed text. */

/** Shorten `text` with an ellipsis until it fits `maxW`; returns text unchanged when it
 *  already fits, and '' when not even the ellipsis fits (never overhangs the column). */
const cutToFit = (g, s, maxW) => {
  const chars = Array.from(s);
  while (chars.length) {
    const cand = `${chars.join('').trimEnd()}…`;
    if (g.measureText(cand).width <= maxW) return cand;
    chars.pop();
  }
  return g.measureText('…').width <= maxW ? '…' : '';
};

export function ellipsize(g, text, maxW) {
  const s = String(text ?? '');
  if (g.measureText(s).width <= maxW) return s;
  return cutToFit(g, s, maxW);
}

/** Wrap into at most `maxLines` lines, ellipsizing the last one. Long words break
 *  inside the run at the widest whole code point that fits; the final line drops a
 *  whole word before it breaks a glyph (§3.5 case 2). g.font must already be set. */
export function wrapLines(g, text, maxW, maxLines) {
  if (!(maxLines > 0)) return [];
  const out = [];
  const fits = (s) => g.measureText(s).width <= maxW;

  for (const para of String(text ?? '').replace(/\r/g, '').split('\n')) {
    const words = para.match(/\S+/g) || [];
    if (!words.length) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }

    let line = '';
    for (let word of words) {
      while (!fits(word) && Array.from(word).length > 1) {
        const cp = Array.from(word);
        let i = cp.length;
        while (i > 1 && !fits(cp.slice(0, i).join(''))) i--;
        if (line) { out.push(line); line = ''; }
        out.push(cp.slice(0, i).join(''));
        word = cp.slice(i).join('');
      }
      const next = line ? `${line} ${word}` : word;
      if (fits(next)) line = next;
      else { if (line) out.push(line); line = word; }
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === '') out.pop();

  if (out.length > maxLines) {
    const kept = out.slice(0, maxLines);
    const last = kept[maxLines - 1].trimEnd();
    let body = last;
    if (!fits(`${last}…`)) {
      const words = last.split(' ');
      if (words.length > 1) {
        const shorter = words.slice(0, -1).join(' ');
        if (fits(`${shorter}…`)) body = shorter;   // drop the whole word, never a one-letter orphan
      }
    }
    kept[maxLines - 1] = fits(`${body}…`) ? `${body}…` : cutToFit(g, body, maxW);
    return kept;
  }
  return out;
}
