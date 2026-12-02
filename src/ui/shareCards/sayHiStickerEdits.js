/* ======================================================================
   sayHiStickerEdits.js: the person's stickers as they sit on the say-hi
   card in the share sheet, before the image is made.

   The card is drawn once, on a canvas, but the sheet lets the owner arrange
   the stickers on it first. This module is that arrangement, as pure
   functions: no canvas, no DOM, no React. The sheet keeps the returned
   state and draws from it; the tests call the functions directly.

   Coordinates are canvas pixels on the 1080 x 1920 sheet — the same space
   stickerPlacements() in sayHi.js draws in. A page sticker arrives as
   { src, x, y, w, rot } with x / y / w in 1/1000 of the page width (what
   App.jsx sends), so it is multiplied by 1080 / 1000 here, once.

   Nothing here deletes a sticker from the owner's profile: the state is a
   copy for this share only, and the sheet never writes it back.

   The rules, kept small enough to pin in a test:
     * a click selects one sticker; selecting another replaces the selection;
     * a drag moves it anywhere on the sheet: its centre stays on the sheet,
       the sticker itself may overhang an edge (stickers do);
     * the corner grip resizes it freely between 40 and 900 sheet pixels,
       with Shift held it keeps the shape it has at that moment;
     * Delete / Backspace removes one, and Reset puts the profile's layout back;
     * an arrow key nudges one by 1 px, with Shift by 10.
   ====================================================================== */

import { SAY_HI_CARD } from './sayHi.js';

/** The narrowest and widest a sticker may be dragged to, in canvas px (width and height alike). */
export const STICKER_MIN_W = 40;
export const STICKER_MAX_W = 900;

/** Arrow keys: one sheet pixel, ten with Shift. */
export const STICKER_NUDGE = 1;
export const STICKER_NUDGE_BIG = 10;

/** At most this many stickers are printed, so at most this many are editable. */
const MAX = 5;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The page's stickers, placed on the 1080 sheet. The same five the card
 * prints: ones without a picture are skipped, in the order given.
 * Pure.
 */
export function sheetStickers(stickers = []) {
  return (Array.isArray(stickers) ? stickers : [])
    .filter((s) => s && s.src && Number(s.w) > 0)
    .slice(0, MAX)
    .map((s, i) => ({
      id: i,
      src: s.src,
      x: (Number(s.x) || 0) * (SAY_HI_CARD.w / 1000),
      y: (Number(s.y) || 0) * (SAY_HI_CARD.w / 1000),
      w: (Number(s.w) || 0) * (SAY_HI_CARD.w / 1000),
      h: (Number(s.w) || 0) * (SAY_HI_CARD.w / 1000),   // square until the picture is measured
      rot: Number(s.rotation ?? s.rot ?? 0) || 0,
      ratio: 1,                      // height / width, for Shift-resize; measured from the picture
    }));
}

/** The editable state for a page's stickers: items, the selection, and whether this share's layout was changed. Pure. */
export const sayHiStickerState = (stickers = []) => ({ items: sheetStickers(stickers), selected: null, touched: false });

/** The sticker with this id, or null. */
export const stickerById = (state, id) => (state?.items || []).find((s) => s.id === id) || null;

/** The selected sticker, or null. */
export const selectedSticker = (state) => (state?.selected == null ? null : stickerById(state, state.selected));

/** Height on the sheet: the height the sticker has now, or its width times the measured ratio. */
export const stickerHeight = (sticker) => Math.max(1, Number(sticker?.h) > 0
  ? Number(sticker.h)
  : (sticker?.w || 0) * (sticker?.ratio || 1));

/* ------------------------------------------------------------- the rules -- */

/** Keep the sticker's centre on the sheet, so it can never be dragged out of reach. */
const contain = (x, y, w, h) => ({
  x: clamp(x, -w / 2, SAY_HI_CARD.w - w / 2),
  y: clamp(y, -h / 2, SAY_HI_CARD.h - h / 2),
});

const patch = (state, id, change) => ({
  ...state,
  touched: true,
  items: state.items.map((s) => (s.id === id ? { ...s, ...change } : s)),
});

/** Select one sticker. An id that is no longer on the sheet clears the selection. */
export function selectSticker(state, id) {
  if (!state) return state;
  return { ...state, selected: stickerById(state, id) ? id : null };
}

/** Move one sticker by a delta, contained by the sheet. */
export function moveSticker(state, id, dx, dy) {
  const s = stickerById(state, id);
  if (!s) return state;
  const p = contain(s.x + (Number(dx) || 0), s.y + (Number(dy) || 0), s.w, stickerHeight(s));
  return patch(state, id, p);
}

/** Place one sticker at an exact spot, contained by the sheet. */
export function setStickerPosition(state, id, x, y) {
  const s = stickerById(state, id);
  if (!s) return state;
  const p = contain(Number(x) || 0, Number(y) || 0, s.w, stickerHeight(s));
  return patch(state, id, p);
}

/** Nudge one sticker by an arrow key (1 px, or 10 with Shift). */
export function nudgeSticker(state, id, dx, dy) {
  return moveSticker(state, id, dx, dy);
}

/**
 * Resize one sticker by its corner grip. Width and height move freely, each
 * kept between 40 and 900 px, with the top-left staying where it is. With
 * `keepRatio` (Shift) the height follows the width at the shape's current
 * ratio — the shape it has now, which starts as the picture's own.
 */
export function resizeSticker(state, id, w, h, { keepRatio = false } = {}) {
  const s = stickerById(state, id);
  if (!s) return state;
  const askedW = Number(w);
  const width = clamp(Number.isFinite(askedW) ? askedW : s.w, STICKER_MIN_W, STICKER_MAX_W);
  const askedH = Number(h);
  // Shift keeps the shape the sticker has right now (after a free resize, that shape, not the picture's)
  const ratio = (Number(s.h) > 0 && Number(s.w) > 0) ? Number(s.h) / Number(s.w) : (Number(s.ratio) || 1);
  const height = keepRatio || !Number.isFinite(askedH)
    ? clamp(width * ratio, STICKER_MIN_W, STICKER_MAX_W)
    : clamp(askedH, STICKER_MIN_W, STICKER_MAX_W);
  const p = contain(s.x, s.y, width, height);
  return patch(state, id, { ...p, w: width, h: height });
}

/** Record a sticker's measured aspect ratio and set its height from it, until the grip changes it. Pure. */
export function measureSticker(state, id, width, height) {
  const s = stickerById(state, id);
  if (!s || !(Number(width) > 0) || !(Number(height) > 0)) return state;
  const ratio = Number(height) / Number(width);
  const h = s.w * ratio;
  return { ...state, items: state.items.map((v) => (v.id === id ? { ...v, ratio, ...contain(v.x, v.y, v.w, h), h } : v)) };
}

/** Remove one sticker from this share. The profile is not touched; `touched` is. */
export function deleteSticker(state, id) {
  if (!state || !stickerById(state, id)) return state;
  return {
    items: state.items.filter((s) => s.id !== id),
    selected: state.selected === id ? null : state.selected,
    touched: true,
  };
}

/** Put the profile's layout back for this share: the items as the sheet received them, nothing selected. */
export function resetStickers(state, items = []) {
  const fresh = (Array.isArray(items) ? items : []).map((s) => ({ ...s }));
  return { items: fresh, selected: null, touched: false };
}

/** Which arrow keys move the selection, and by how much. */
export const nudgeFor = (key, shift = false) => {
  const step = shift ? STICKER_NUDGE_BIG : STICKER_NUDGE;
  return ({
    ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
  })[key] || null;
};

/** The reducer the sheet holds. Every action above is one case. Pure. */
export function reduceStickerEdits(state, action) {
  switch (action?.type) {
    case 'select': return selectSticker(state, action.id);
    case 'move': return moveSticker(state, action.id, action.dx, action.dy);
    case 'set': return setStickerPosition(state, action.id, action.x, action.y);
    case 'nudge': return nudgeSticker(state, action.id, action.dx, action.dy);
    case 'resize': return resizeSticker(state, action.id, action.w, action.h, { keepRatio: !!action.keepRatio });
    case 'measure': return measureSticker(state, action.id, action.width, action.height);
    case 'delete': return deleteSticker(state, action.id);
    case 'reset': return resetStickers(state, action.items);
    default: return state;
  }
}
