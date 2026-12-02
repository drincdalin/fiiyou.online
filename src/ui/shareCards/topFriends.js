/* ======================================================================
   topFriends.js: the "TOP 8" share card, 1080 x 1920 (9:16, Stories).
   docs/SHARE_CARDS.md §6d, printed on the scaffold every card shares.

   A contact sheet: nine frames, flush, ranked. The order is the person's
   own top_friends list, printed 01-08 in their paper and their ink; the
   accent appears once, in the Imprint, and nowhere else (§4.3). A ninth
   frame holds +N when they keep more than eight people; when they keep
   fewer, the remaining frames stay bare paper, because a blank frame on a
   contact sheet is honest (§6d). No sticker is printed here: everything on
   this sheet is something the press put there.

   The grid divides the type column exactly (296 x 3 = 888, 336 x 3 =
   1008), so the photographs butt against each other and there is no gutter
   to tune. The rank sits on paper in the caption gutter under its photo,
   never on the image.

   Pure canvas: no React, no app import but the scaffold. The geometry is
   pure maths (topFriendsLayout) so it can be tested without a DOM; the
   drawing takes a 2D context (drawTopFriendsCard); only
   renderTopFriendsCard touches document.
   ====================================================================== */

import {
  CARD_W, CARD_H, SAFE_TOP, SAFE_BOT, MARGIN_X, COL_W, CONTENT_END,
  TYPE_SCALE, fontFor, paletteFor, drawTexture, drawImprint, ellipsize,
} from './scaffold.js';

/* ------------------------------------------------------- the layout (§6d) */

/** The edition line: the card type left, the sheet number right. Same row as §6.0's header. */
export const TOP_FRIENDS_EDITION = Object.freeze({ x: MARGIN_X, y: SAFE_TOP, w: COL_W, h: 40 });
/** The contact sheet: 3 x 3 cells of 296 x 336, flush, no gutters. */
export const TOP_FRIENDS_GRID = Object.freeze({ x: MARGIN_X, y: 326, w: COL_W, h: 1008 });
export const TOP_FRIENDS_CELL = Object.freeze({ w: 296, h: 336 });
/** The counter row, hung off the grid: "08 KEPT CLOSE" left, "+15 MORE" right. */
export const TOP_FRIENDS_COUNTER = Object.freeze({ x: MARGIN_X, y: 1398, w: COL_W, h: 48 });

/** The plate inside a cell, and the caption gutter under it. */
const PHOTO_H = 296;
/* §6d puts the caption line at cy+304 — 8px of paper under the plate — with the rank in N1 and
   the name in L2. Read as a box y (304..344) the line would be 8px taller than a 336 cell and its
   cap-centred type would land on the next row's plate, so the line is set the way the 304 says it:
   its top, the rank's capitals, sits 8px under the plate, and both registers share that baseline. */
const CAPTION_Y = 304;
const MARK_PAD = 8;      // the +N frame's inner gutter, the same 8px as plate -> caption
const RANK_W = 40;
const NAME_X = 44;       // flush after the 40px rank column
const NAME_W = 244;      // 44 + 244 + 8 = 296: the name stops 8px inside the cell
const CAPTION_H = 40;

const MAX_FRIENDS = 8;
const MAX_CELLS = 9;

/** A square contact-sheet frame keeps faces: the same 42% anchor §6a uses on the portrait. */
const CROP = Object.freeze({ x: 0.5, y: 0.42 });

const pad2 = (n) => String(n).padStart(2, '0');

/** "NO. 0037": the sheet number. An explicit owner.serial always wins; without one the
 *  handle hashes to a stable four-digit number (FNV-1a, the hash profile.js and ledger.js
 *  use), so one person's five cards carry one number and two people never share one.
 *  No randomness, and no placeholder printed for everybody. */
export function serialLabel(owner = {}) {
  const digits = String(owner?.serial ?? owner?.no ?? '').replace(/[^0-9]/g, '');
  if (digits) return `NO. ${digits.slice(-4).padStart(4, '0')}`;
  const key = String(owner?.username ?? owner?.name ?? '').replace(/^@/, '').trim() || 'fiiyou';
  let h = 2166136261;
  for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `NO. ${String((h % 9999) + 1).padStart(4, '0')}`;
}

const cellOrigin = (i) => ({
  x: TOP_FRIENDS_GRID.x + (i % 3) * TOP_FRIENDS_CELL.w,
  y: TOP_FRIENDS_GRID.y + Math.floor(i / 3) * TOP_FRIENDS_CELL.h,
});

/**
 * Every box of the card, measured before anything is drawn. Pure: friends in, numbers out.
 * `friends` is the person's own ordered list; the first eight are printed and the rest are
 * counted into `more`. Fewer than one friend means the card is not offered (§6d) — that is
 * `offered: false` plus an empty cell list, never a placeholder frame.
 *
 * A cell is one of:
 *   kind 'friend' — {@link cell.photo}, {@link cell.rank}, {@link cell.name}
 *   kind 'more'   — {@link cell.mark} holds "+N" at D3 on paper, where the ninth photo would be
 *
 * @returns {{ w, h, offered, count, total, more, edition, grid, counter, cells }}
 */
export function topFriendsLayout(friends = []) {
  const list = Array.isArray(friends) ? friends : [];
  const kept = list.slice(0, MAX_FRIENDS);
  const more = Math.max(0, list.length - MAX_FRIENDS);

  const cells = kept.map((_, i) => {
    const { x, y } = cellOrigin(i);
    const captionY = y + CAPTION_Y;
    return {
      index: i,
      kind: 'friend',
      number: i + 1,
      x, y, w: TOP_FRIENDS_CELL.w, h: TOP_FRIENDS_CELL.h,
      photo: { x, y, w: TOP_FRIENDS_CELL.w, h: PHOTO_H },
      rank: { x, y: captionY, w: RANK_W, h: CAPTION_H },
      name: { x: x + NAME_X, y: captionY, w: NAME_W, h: CAPTION_H },
      mark: null,
    };
  });

  if (more > 0) {
    const { x, y } = cellOrigin(MAX_FRIENDS);
    cells.push({
      index: MAX_FRIENDS,
      kind: 'more',
      number: null,
      x, y, w: TOP_FRIENDS_CELL.w, h: TOP_FRIENDS_CELL.h,
      photo: null,
      rank: null,
      name: null,
      // The frame's paper, inset by the same 8px the caption line keeps (§6d cell gutter):
      // a numeral flush against the plate beside it reads as a crop, not as a margin.
      mark: { x: x + MARK_PAD, y, w: TOP_FRIENDS_CELL.w - MARK_PAD * 2, h: PHOTO_H },
      more,
    });
  }

  return {
    w: CARD_W, h: CARD_H,
    offered: kept.length > 0,
    count: kept.length,
    total: list.length,
    more,
    edition: { ...TOP_FRIENDS_EDITION },
    grid: { ...TOP_FRIENDS_GRID },
    counter: {
      ...TOP_FRIENDS_COUNTER,
      left: `${pad2(kept.length)} KEPT CLOSE`,
      right: more > 0 ? `+${more} MORE` : '',
    },
    cells,
  };
}

/* ------------------------------------------------------------- the plate */

function drawCover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
  const ax = Math.max(0, Math.min(1, CROP.x)), ay = Math.max(0, Math.min(1, CROP.y));
  g.drawImage(img, x + (w - dw) * ax, y + (h - dh) * ay, dw, dh);
}

const loadImg = (src) => new Promise((res) => {
  if (!src) return res(null);
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = src;
});

/* --------------------------------------------------------------- setting */

/** Cap height of a face, from the glyph itself: text sits on its capitals, never on the line box (§3.4.1). */
const capOf = (g, id) => {
  g.font = fontFor(id);
  const a = g.measureText('H').actualBoundingBoxAscent;
  return Number.isFinite(a) && a > 0 ? a : TYPE_SCALE[id].size * 0.72;
};

/** §3.2 tracking, applied through the canvas letterSpacing property when the browser has it. */
const setTracking = (g, id) => {
  const t = TYPE_SCALE[id];
  if ('letterSpacing' in g) g.letterSpacing = `${(t.tracking * t.size).toFixed(2)}px`;
};

/** The baseline that centres a line of capitals in a box (§3.4.1). */
const capCentre = (box, cap) => Math.round(box.y + (box.h + cap) / 2);

/** One label line: left on the margin, or right on the column's right edge. */
function labelLine(g, text, { box, id, colour, align = 'left', x }) {
  if (!text) return;
  g.save();
  setTracking(g, id);
  const cap = capOf(g, id);
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(String(text), x, capCentre(box, cap));
  g.restore();
}

const handleOf = (owner = {}) => {
  const u = String(owner.username ?? '').replace(/^@/, '').trim();
  return u ? `@${u}` : '';
};

/** The URL names the app once, bottom-right (§2): the shell is stripped, never invented. */
const displayUrl = (url, owner = {}) => {
  const given = String(url ?? '').trim();
  if (given) return given.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const u = String(owner.username ?? '').replace(/^@/, '').trim();
  return u ? `app.fiiyou.online/${u}` : '';
};

/* -------------------------------------------------------------- drawing */

/**
 * Draw the TOP 8 card onto an existing 2D context and return its layout.
 * `images` is indexed exactly like `friends` (null / undefined for a friend with no plate).
 * Draws nothing at all when there is no friend to print: §6d does not define an empty TOP 8.
 *
 * @param {CanvasRenderingContext2D} g
 * @param {{ owner?: {username?: string, serial?: string|number}, theme?: object,
 *           friends?: Array<{name?: string, username?: string, photoSrc?: string}>,
 *           url?: string, images?: Array<any> }} card
 */
export function paintTopFriends(g, { owner = {}, theme, friends = [], url = '', images = [] } = {}) {
  const L = topFriendsLayout(friends);
  if (!L.offered) return L;

  const p = paletteFor(theme);

  /* ---- the sheet: opaque paper, then the one screen (§5). Photographs are drawn
     after the screen, so it never prints over a plate, and a bare frame keeps it. ---- */
  g.fillStyle = p.paper;
  g.fillRect(0, 0, CARD_W, CARD_H);
  drawTexture(g, { ink: p.ink });

  /* ---- the plates: cover crops, radius 0, no ring, no border, no shadow ---- */
  for (const cell of L.cells) {
    const img = cell.kind === 'friend' ? images?.[cell.index] : null;
    if (!img) continue;
    const b = cell.photo;
    g.save();
    g.beginPath();
    g.rect(b.x, b.y, b.w, b.h);
    g.clip();
    drawCover(g, img, b.x, b.y, b.w, b.h);
    g.restore();
  }

  /* ---- the caption line: the rank in N1 INK2 and the name in L2 INK, on one baseline,
     on paper in the gutter under the plate (§6d). The rank's capitals set the baseline, so
     the tallest mark on the line starts exactly 8px under the plate and nothing lands on the
     plate below. ---- */
  {
    g.save();
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const cap = capOf(g, 'N1');
    const baselineOf = (cell) => cell.rank.y + cap;

    g.font = fontFor('N1'); setTracking(g, 'N1');
    g.fillStyle = p.label;
    for (const cell of L.cells) {
      if (cell.kind !== 'friend') continue;
      g.fillText(pad2(cell.number), cell.rank.x, baselineOf(cell));
    }

    g.font = fontFor('L2'); setTracking(g, 'L2');
    g.fillStyle = p.ink;
    for (const cell of L.cells) {
      if (cell.kind !== 'friend') continue;
      const name = String(friends[cell.index]?.name ?? '').trim().toUpperCase();
      if (!name) continue;                   // handles are hidden (§6d): a missing name prints nothing
      g.fillText(ellipsize(g, name, cell.name.w), cell.name.x, baselineOf(cell));
    }
    g.restore();
  }

  /* ---- the ninth frame: +N at D3, condense-aware, flush left on the frame ---- */
  for (const cell of L.cells) {
    if (cell.kind !== 'more' || !cell.mark) continue;
    const m = cell.mark;
    const id = 'D3', t = TYPE_SCALE[id];
    g.save();
    setTracking(g, id);
    const cap = capOf(g, id);
    g.fillStyle = p.label;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    const text = ellipsize(g, `+${cell.more}`, m.w / t.condense);   // measured inside the transform (§3.4.3)
    g.save();
    g.translate(m.x, capCentre(m, cap));
    g.scale(t.condense, 1);
    g.fillText(text, 0, 0);
    g.restore();
    g.restore();
  }

  /* ---- the edition line: TOP 8 in INK2, the sheet number in INK3 ---- */
  labelLine(g, 'TOP 8', { box: L.edition, id: 'L1', colour: p.label, x: L.edition.x });
  labelLine(g, serialLabel(owner), { box: L.edition, id: 'L2', colour: p.mute, align: 'right', x: L.edition.x + L.edition.w });

  /* ---- the counter: what was kept, and what was not ---- */
  labelLine(g, L.counter.left, { box: L.counter, id: 'L1', colour: p.mute, x: L.counter.x });
  labelLine(g, L.counter.right, { box: L.counter, id: 'L1', colour: p.mute, align: 'right', x: L.counter.x + L.counter.w });

  /* ---- the Imprint: the only accent on the sheet (§2, §4.3) ---- */
  drawImprint(g, { handle: handleOf(owner), url: displayUrl(url, owner), accent: p.accent, ink: p });

  return L;
}

/* --------------------------------------------------------------- the card */

/**
 * Print the TOP 8 card and resolve to its 1080 x 1920 canvas.
 * Fewer than one friend resolves to null: §6d says the card is not offered, so there is no
 * sheet to hand back (the share sheet's own gate should have caught it first).
 *
 * @param {{ owner?: {username?: string, serial?: string|number}, theme?: object,
 *           friends?: Array<{name?: string, username?: string, photoSrc?: string}>,
 *           url?: string }} card
 * @returns {Promise<HTMLCanvasElement|null>}
 */
export async function renderTopFriendsCard({ owner = {}, theme, friends = [], url = '' } = {}) {
  const list = Array.isArray(friends) ? friends : [];
  if (!list.length) return null;                       // §6d: not offered, never a blank sheet
  if (typeof document === 'undefined') throw new Error('renderTopFriendsCard needs a DOM canvas');

  try {                                                // the families are declared by the app's CSS
    await document.fonts.ready;
    await Promise.all(['D3', 'L1', 'L2', 'N1'].map((id) => document.fonts.load(fontFor(id))));
  } catch { /* fonts are best effort: the stacks fall back */ }

  const images = await Promise.all(list.slice(0, MAX_FRIENDS).map((f) => loadImg(f && f.photoSrc)));

  const out = document.createElement('canvas');
  out.width = CARD_W;
  out.height = CARD_H;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  paintTopFriends(g, { owner, theme, friends: list, url, images });
  return out;
}

/* Kept exported for the tests and for the next card: the arrow a layout may not cross. */
export const TOP_FRIENDS_LIMITS = Object.freeze({
  maxFriends: MAX_FRIENDS, maxCells: MAX_CELLS, photoH: PHOTO_H, captionY: CAPTION_Y,
  rankW: RANK_W, nameX: NAME_X, nameW: NAME_W, captionH: CAPTION_H,
  bottomBand: SAFE_BOT, contentEnd: CONTENT_END,
});
