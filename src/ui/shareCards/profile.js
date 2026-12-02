/* ======================================================================
   profile.js: the PROFILE card, one 1080 x 1920 sheet off the press.
   docs/SHARE_CARDS.md §6a.

   A calling card, not a poster: the person's own paper, ink and accent (from
   the scaffold's paletteFor), their face, their stickers, their name and
   handle. No bio while there is a photograph, no stats, no music, no locality,
   no page chrome, and no count anywhere on the sheet: a calling card does not
   brag.

   Two shapes, both measured at design time and never re-flowed (§6a):
     * with a photograph: edition 190, plate 326 x 848, name at 1222, handle;
     * without one:       edition 190, name from 326, bio from 810, handle.
   A long name follows the §3.5 ladder (152 -> 128 -> 112 -> 96, then two
   lines at 96) and a long handle is ellipsized at L1. Nothing is shrunk to fit.

   The rules this file keeps:
     * the accent is printed in the Imprint and nowhere else (§1.3, §4.3);
     * the plate is a cover crop anchored at 50% / 42%, and never enters the
       bottom band the folio owns (§6a, §7);
     * at most five of the person's own stickers, at 60%, in one cluster at the
       plate's bottom-left corner (beside the handle when there is no plate),
       clipped to 60,190,960,1314 (§7, §10.3);
     * one screen, no gradient, no shadow, no blur, no randomness (§5, §8).

   Only the scaffold is imported: the palette, the type scale, the Imprint and
   the two text fitters are the machine, and this file only places content.
   ====================================================================== */

import {
  CARD_W, CARD_H, SAFE_TOP, MARGIN_X, COL_W, CONTENT_END,
  TYPE_SCALE, fontFor, paletteFor, drawImprint, drawTexture, ellipsize, wrapLines,
} from './scaffold.js';

/* ------------------------------------------------------------- the sheet */

/* §6a, the two boxes the card is built around. Every number is the spec's. */
const PORTRAIT_WITH_PHOTO = Object.freeze({ x: MARGIN_X, y: 326, w: COL_W, h: 848 });   // 326 -> 1174
const NAME_WITH_PHOTO = Object.freeze({ x: MARGIN_X, y: 1222, w: COL_W, h: 216 });      // 2 lines reserved
const NAME_NO_PHOTO = Object.freeze({ x: MARGIN_X, y: 326, w: COL_W, h: 424 });         // up to 3 lines at 96
const BIO_NO_PHOTO = Object.freeze({ x: MARGIN_X, y: 810, w: COL_W, h: 576 });          // T1, 8 lines
const HANDLE = Object.freeze({ x: MARGIN_X, y: 1450, w: COL_W, h: 48 });
const EDITION = Object.freeze({ x: MARGIN_X, y: SAFE_TOP, w: COL_W, h: 40 });
const IMPRINT = Object.freeze({ x: MARGIN_X, y: 1600, w: COL_W, h: 112 });

/* The sticker cluster (§6a): the group's bottom-left corner, 40px inside the
   plate's bottom-left, or left of the handle line on the card with no plate. */
const STICKER_ORIGIN_PHOTO = Object.freeze({ x: 136, y: 1134 });
const STICKER_ORIGIN_NO_PHOTO = Object.freeze({ x: 96, y: 1402 });

/** §7: the only element allowed to look stuck on, clipped to the content band plus the 60px edge rule. */
export const STICKER_CLIP = Object.freeze({ x: 60, y: 190, w: 960, h: 1314 });
export const STICKER_MAX = 5;
export const STICKER_SCALE = 0.6;

/** The plate's crop anchor: horizontal 50%, vertical 42% from the top (§6a). */
export const PORTRAIT_ANCHOR = Object.freeze({ x: 0.5, y: 0.42 });

/* ------------------------------------------------------- the geometry ---- */

/**
 * Every box of the card, pure maths so it can be tested without a canvas
 * (the same shape as windowLayout in shareConcepts/window.js).
 *
 * `hasPhoto` picks one of the two layouts §6a defines. A page with no plate
 * sets wider — that is a different card, not the same card with a gap.
 * `header` and `edition` are the same box: §6.0's header is this card's
 * edition line.
 */
export function profileLayout({ hasPhoto = true } = {}) {
  const edition = { ...EDITION };
  return {
    paper: { x: 0, y: 0, w: CARD_W, h: CARD_H },
    screen: { x: 0, y: 0, w: CARD_W, h: CARD_H },
    header: { ...edition },
    edition,
    portrait: hasPhoto ? { ...PORTRAIT_WITH_PHOTO } : null,
    name: hasPhoto ? { ...NAME_WITH_PHOTO } : { ...NAME_NO_PHOTO },
    bio: hasPhoto ? null : { ...BIO_NO_PHOTO },
    handle: { ...HANDLE },
    imprint: { ...IMPRINT },
    content: { x: MARGIN_X, y: SAFE_TOP, w: COL_W, h: CONTENT_END - SAFE_TOP },   // 190 -> 1504
    stickerClip: { ...STICKER_CLIP },
    stickerOrigin: { ...(hasPhoto ? STICKER_ORIGIN_PHOTO : STICKER_ORIGIN_NO_PHOTO) },
  };
}

/* ------------------------------------------------- the type ladder (§3.5) */

const FACE = fontFor('D1').replace(/^\d+\s+\d+px\s+/, '');
const MONO_FACE = fontFor('L1').replace(/^\d+\s+\d+px\s+/, '');

/** The display register: Ubuntu Sans 800 at any size, condensed at draw time. */
export const displayFont = (size) => `${TYPE_SCALE.D1.weight} ${size}px ${FACE}`;

export const DISPLAY_CONDENSE = TYPE_SCALE.D1.condense;
export const DISPLAY_TRACKING = TYPE_SCALE.D1.tracking;

/* §3.5 step 1: 152 -> 128 -> 112 -> 96 in steps of 16, one line each.
   Line boxes are the D1 ratio (140/152 = 0.92). */
const LADDER = Object.freeze([
  Object.freeze({ size: 152, lh: 140 }),
  Object.freeze({ size: 128, lh: 118 }),
  Object.freeze({ size: 112, lh: 103 }),
  Object.freeze({ size: 96, lh: 88 }),
]);

/* §3.5 step 2: at 96 the name wraps at lh 104, inside the reserved 216. */
const TWO_LINE = Object.freeze({ size: 96, lh: 104 });

/**
 * The §3.5 case-1 ladder: the largest one-line size that fits, else two lines
 * at 96, else 96 with the last line ellipsized. Measured inside the condense
 * transform (§3.4.3), so the room is COL_W / 0.86 and the ellipsis is measured
 * the same way. Returns the size, the line box, the lines and the font they are
 * set in, so the caller measures and draws with exactly the same type.
 *
 * `g` is anything with `font` and `measureText` — a real 2D context or a stub.
 */
export function fitDisplay(g, text, maxW, maxLines = TYPE_SCALE.D1.maxLines) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  const room = maxW / DISPLAY_CONDENSE;
  const first = LADDER[0];
  if (!s) return { ...first, lines: [], font: displayFont(first.size), condense: DISPLAY_CONDENSE };

  for (const step of LADDER) {
    g.font = displayFont(step.size);
    if (g.measureText(s).width <= room) {
      return { ...step, lines: [s], font: g.font, condense: DISPLAY_CONDENSE };
    }
  }

  g.font = displayFont(TWO_LINE.size);
  const lines = wrapLines(g, s, room, Math.max(1, maxLines));
  return { ...TWO_LINE, lines, font: g.font, condense: DISPLAY_CONDENSE };
}

/* ------------------------------------------------------------- the marks */

const setTracking = (g, id) => {
  const t = TYPE_SCALE[id];
  if ('letterSpacing' in g) g.letterSpacing = `${(t.tracking * t.size).toFixed(2)}px`;
};

/** Cap height of the current font, so a line is centred on its capitals, never on its line box (§3.4.1). */
function capOf(g, size) {
  const m = g.measureText('H');
  const cap = m && m.actualBoundingBoxAscent;
  return Number.isFinite(cap) && cap > 0 ? cap : size * 0.72;
}

/** One display line, condensed about its own left edge (§3.4.3), drawn on a baseline. */
function drawDisplayLine(g, line, x, baseline, size) {
  g.save();
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.translate(x, baseline);
  g.scale(DISPLAY_CONDENSE, 1);
  if ('letterSpacing' in g) g.letterSpacing = `${(DISPLAY_TRACKING * size).toFixed(2)}px`;
  g.fillText(line, 0, 0);
  g.restore();
}

/** A mono line (L1 or L2) on a baseline, left or right aligned, with its tracking. */
function putLabel(g, id, text, x, baseline, colour, align = 'left') {
  const value = String(text ?? '');
  if (!value) return;
  g.font = fontFor(id);
  setTracking(g, id);
  g.fillStyle = colour;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(value, x, baseline);
}

/* The edition line's date and number (§2, §6.0). A printed sheet carries the
   day it was pulled and a number; both are stable for a given day and person,
   so the same card renders byte for byte the same file (§9.4). */
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "31 OCT 2026". */
export function editionDate(date = new Date()) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/* The profile model has no serial yet, so a person without one gets a stable
   number of their own rather than a shared placeholder: same handle, same
   number, on every card of their set. An explicit profile.serial always wins. */
export function editionNumber(profile = {}, slug = '') {
  const given = String(profile?.serial ?? profile?.no ?? '').replace(/[^0-9]/g, '');
  let n;
  if (given) {
    n = Number(given.slice(-4));
  } else {
    let h = 2166136261;                                     // FNV-1a, as ticket.js uses for its barcode
    for (const ch of `${slug || profile?.username || ''}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    n = (h % 9999) + 1;
  }
  return String(n).padStart(4, '0');
}

/** "NO. 0037 · 31 OCT 2026" — the right side of the edition line. */
export function editionLine(profile = {}, slug = '', date = new Date()) {
  return `NO. ${editionNumber(profile, slug)} · ${editionDate(date)}`;
}

/* ---------------------------------------------------------- the stickers */

const clamp = (v, lo, hi) => (hi < lo ? lo : Math.min(hi, Math.max(lo, v)));

/* One page unit is 1/1000 of the page width, the model storyImage.js already
   uses for stickers. Printed at 60% (§10 decision 3) on the 1080 sheet. */
const STICKER_UNIT = (CARD_W / 1000) * STICKER_SCALE;

/**
 * Where the sticker cluster prints, without a canvas.
 *
 * The person's own stickers, in their own z order, at most five — the top of
 * the pile, not the bottom, so nothing they placed last disappears. The set
 * keeps its arrangement on the page (each sticker's own offset, scaled to 60%)
 * and the group's bottom-left corner lands on `origin`; nothing is placed by
 * the press, and the cluster is clamped into 60,190,960,1314 so a sticker is
 * never lost off the sheet. Rotation and z are carried through unchanged.
 *
 * Returns [{ index, x, y, w, h, rotation, z }] in draw order; `index` is the
 * sticker's position in the array passed in, so its image can be matched.
 */
export function stickerBoxes(stickers = [], origin = STICKER_ORIGIN_PHOTO) {
  const all = (Array.isArray(stickers) ? stickers : [])
    .map((s, index) => ({ s, index }))
    .filter(({ s }) => s && (s.src || s.img) && Number(s.w) > 0 && Number(s.h) > 0);
  if (!all.length) return [];

  all.sort((a, b) => (Number(a.s.z) || 0) - (Number(b.s.z) || 0));   // stable: page order breaks ties
  const kept = all.slice(-STICKER_MAX);

  const xs = kept.map(({ s }) => Number(s.x) || 0);
  const ys = kept.map(({ s }) => Number(s.y) || 0);
  const ws = kept.map(({ s }) => Number(s.w));
  const hs = kept.map(({ s }) => Number(s.h));
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys.map((y, i) => y + hs[i]));
  const minY = Math.min(...ys);

  // A cluster wider than the band it may overrun gives way as one piece, so the
  // arrangement survives and no single sticker is squashed out of proportion.
  const spreadW = Math.max(...xs.map((x, i) => x + ws[i])) - minX;
  const spreadH = maxY - minY;
  const u = STICKER_UNIT * Math.min(
    1,
    spreadW > 0 ? STICKER_CLIP.w / spreadW : 1,
    spreadH > 0 ? STICKER_CLIP.h / spreadH : 1,
  );

  return kept.map(({ s, index }, i) => {
    const w = ws[i] * u;
    const h = hs[i] * u;
    const x = clamp(origin.x + (xs[i] - minX) * u, STICKER_CLIP.x, STICKER_CLIP.x + STICKER_CLIP.w - w);
    const y = clamp(origin.y - (maxY - (ys[i] + hs[i])) * u - h, STICKER_CLIP.y, STICKER_CLIP.y + STICKER_CLIP.h - h);
    return { index, x, y, w, h, rotation: Number(s.rotation) || 0, z: Number(s.z) || 0 };
  });
}

/* ------------------------------------------------------------ the plate */

const loadImage = (src) => new Promise((res) => {
  if (!src) return res(null);
  if (typeof src === 'object') return res(src.width ? src : null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = src;
});

/** Cover crop anchored on a point of the image (0..1), default 50% / 42%. */
function drawCover(g, img, box, ax = PORTRAIT_ANCHOR.x, ay = PORTRAIT_ANCHOR.y) {
  const k = Math.max(box.w / img.width, box.h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  const dx = box.x - (dw - box.w) * ax;
  const dy = box.y - (dh - box.h) * ay;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  g.drawImage(img, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
  g.restore();
}

/** Contain-fit, so a sticker keeps its own proportions inside its box. */
function drawContain(g, img, x, y, w, h) {
  const k = Math.min(w / img.width, h / img.height);
  const dw = img.width * k;
  const dh = img.height * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

async function loadFonts() {
  try {
    if (!document.fonts) return;
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load(`${TYPE_SCALE.D1.weight} 152px ${FACE}`),
      document.fonts.load(`${TYPE_SCALE.T1.weight} 48px ${FACE}`),
      document.fonts.load(`${TYPE_SCALE.L1.weight} 28px ${MONO_FACE}`),
      document.fonts.load(`${TYPE_SCALE.L2.weight} 24px ${MONO_FACE}`),
    ]);
  } catch { /* fonts are best effort, here as everywhere else */ }
}

/* ---------------------------------------------------------------- main -- */

/* Where the name's lines sit inside their reserved box depends on the job the
   name is doing (§6a):

     * with a plate the name is a caption block hung under it, so its foot is
       fixed: the last line's descender allowance ends on the box, a one-line
       and a two-line name share a baseline, and the handle under it never moves;
     * with no plate the name opens the page, so it starts at the top of its box,
       which is exactly where the plate starts in the other layout. */
function nameBaseline(box, fit, i, n, cap, hangFromFoot) {
  if (!hangFromFoot) return box.y + i * fit.lh + (fit.lh + cap) / 2;
  return box.y + box.h - 0.22 * fit.size - (n - 1 - i) * fit.lh;
}

/**
 * Draws the PROFILE card and returns a 1080 x 1920 canvas. Async because the
 * portrait and the stickers have to load before they can be printed.
 *
 * @param profile   { username, display_name, bio, serial? } — the card shows the
 *                  name, the handle and (without a photograph) the bio. A focal
 *                  point, when the model grows one, is read from
 *                  `profile.avatar_focal` ({ x, y } in 0..1).
 * @param theme     the person's theme; only card_color / text_color / accent_color
 *                  reach the sheet (§4.1), through the scaffold's paletteFor.
 * @param avatarSrc the portrait. Missing or broken -> the no-photo card (§6a),
 *                  never a grey box.
 * @param music     accepted for API parity with renderStory; §6a prints no music.
 * @param stickers  [{ src | img, x, y, w, h, rotation, z }] in page units
 *                  (1/1000 of the page width) — at most five are printed.
 * @param friends   accepted; §6a prints no counts.
 * @param visitors  accepted; §6a prints no counts.
 * @param slug      the handle in the Imprint and the URL's path.
 */
export async function renderProfileCard({
  profile = {}, theme = {}, avatarSrc = null, music = null, stickers = [],
  friends = [], visitors = [], slug = profile.username,
} = {}) {
  await loadFonts();

  const raw = Array.isArray(stickers) ? stickers : [];
  const [photo, ...stickerImgs] = await Promise.all([
    loadImage(avatarSrc),
    ...raw.map((s) => loadImage(s && (s.src || s.img))),
  ]);

  const p = paletteFor(theme);
  const hasPhoto = !!(photo && photo.width > 0 && photo.height > 0);
  const L = profileLayout({ hasPhoto });

  const username = String(profile.username || slug || '').trim();
  const uriSlug = String(slug || username || '').trim();
  const handle = username ? `@${username}` : '';
  const url = uriSlug ? `app.fiiyou.online/${uriSlug}` : '';
  const name = String(profile.display_name || profile.username || '').trim();
  const bio = hasPhoto ? '' : String(profile.bio || '').trim();

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  /* ---- the sheet: one opaque paper, one screen. The plate prints over the
     screen, which is how the screen stops at a plate's edge (§5). ---- */
  g.fillStyle = p.paper;
  g.fillRect(0, 0, CARD_W, CARD_H);
  drawTexture(g, { kind: 'screen', ink: p.ink });

  if (hasPhoto) {
    const focal = profile.avatar_focal;
    const ax = Number.isFinite(focal?.x) ? Math.min(1, Math.max(0, focal.x)) : PORTRAIT_ANCHOR.x;
    const ay = Number.isFinite(focal?.y) ? Math.min(1, Math.max(0, focal.y)) : PORTRAIT_ANCHOR.y;
    drawCover(g, photo, L.portrait, ax, ay);
  }

  /* ---- the edition line: PROFILE on the margin, the number and the date on the right ---- */
  g.font = fontFor('L1');
  const editionBaseline = Math.round(L.edition.y + (L.edition.h + capOf(g, TYPE_SCALE.L1.size)) / 2);
  putLabel(g, 'L1', 'PROFILE', L.edition.x, editionBaseline, p.label, 'left');
  g.font = fontFor('L2');
  setTracking(g, 'L2');                                  // measured with its tracking, so it cannot overrun
  const stamp = ellipsize(g, editionLine(profile, slug), L.edition.w);
  putLabel(g, 'L2', stamp, L.edition.x + L.edition.w, editionBaseline, p.mute, 'right');

  /* ---- the name: the §3.5 ladder, never clipped by the box ---- */
  g.fillStyle = p.ink;
  const fit = fitDisplay(g, name, L.name.w, hasPhoto ? 2 : 3);
  g.font = fit.font;
  const cap = capOf(g, fit.size);
  fit.lines.forEach((line, i) => {
    drawDisplayLine(g, line, L.name.x, Math.round(nameBaseline(L.name, fit, i, fit.lines.length, cap, hasPhoto)), fit.size);
  });

  /* ---- the bio: only on the card with no plate, and never a placeholder for one ---- */
  if (L.bio && bio) {
    const t = TYPE_SCALE.T1;
    g.font = fontFor('T1');
    setTracking(g, 'T1');
    const lines = wrapLines(g, bio, L.bio.w, 8);
    const lineCap = capOf(g, t.size);
    lines.forEach((line, i) => {
      if (!line) return;
      g.fillStyle = p.ink;
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      g.fillText(line, L.bio.x, Math.round(L.bio.y + i * t.lh + (t.lh + lineCap) / 2));
    });
  }

  /* ---- the handle, on the margin, above the Imprint ---- */
  {
    g.font = fontFor('L1');
    setTracking(g, 'L1');
    const label = handle ? ellipsize(g, handle, L.handle.w) : '';
    const baseline = Math.round(L.handle.y + (L.handle.h + capOf(g, TYPE_SCALE.L1.size)) / 2);
    putLabel(g, 'L1', label, L.handle.x, baseline, p.label, 'left');
  }

  /* ---- the person's own stickers, one cluster over the plate's bottom-left corner ---- */
  const cluster = stickerBoxes(raw, L.stickerOrigin);
  if (cluster.length) {
    const clip = L.stickerClip;
    g.save();
    g.beginPath();
    g.rect(clip.x, clip.y, clip.w, clip.h);
    g.clip();
    for (const box of cluster) {
      const img = stickerImgs[box.index];
      if (!img) continue;
      g.save();
      g.translate(box.x + box.w / 2, box.y + box.h / 2);
      g.rotate((box.rotation * Math.PI) / 180);
      drawContain(g, img, -box.w / 2, -box.h / 2, box.w, box.h);
      g.restore();
    }
    g.restore();
  }

  /* ---- the Imprint, and the only place the accent is printed (§4.3) ---- */
  drawImprint(g, { handle, url, accent: p.accent, ink: p });

  return canvas;
}
