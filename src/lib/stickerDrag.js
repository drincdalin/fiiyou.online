// stickerDrag.js: the pure geometry and gesture rules behind dragging and resizing a sticker on a
// phone profile.
//
// A phone sticker is free: x and y are its centre as a percentage of the phone page width and
// height, and w is its width as a percentage of the page width. Nothing here touches the DOM: the
// caller passes the page's on-screen box in, so the rules can be tested at the exact widths a
// phone really has (tests/client/stickerDrag.test.mjs).
import { STICKER_W_MIN, STICKER_W_MAX } from './phoneLayout.js';

export const DRAG_THRESHOLD = 8;   // px a pointer must travel before it is a drag; less than that is a tap
export const KEY_STEP = 1;         // arrow keys move the centre this many % of the page
export const KEY_STEP_BIG = 5;     // shift + arrow
export const KEY_RESIZE = 5;       // + and - change the width this many % of the page

/** Screen px -> percentage of a box that starts at `start` and is `size` px wide/tall. */
export function clientToPct(client, start, size) {
  if (!Number.isFinite(client) || !Number.isFinite(start) || !(size > 0)) return 0;
  return ((client - start) * 100) / size;
}

/** The inverse of clientToPct: where a percentage lands on screen. */
export function pctToClient(pct, start, size) {
  if (!Number.isFinite(start) || !(size > 0)) return 0;
  return Number.isFinite(pct) ? start + (pct * size) / 100 : start;
}

/** Keep a percentage inside [lo, hi] (the page by default); a non-number falls back to lo. */
export function clampPct(v, lo = 0, hi = 100) {
  const n = Number(v);
  if (!Number.isFinite(n)) return lo;
  return Math.min(hi, Math.max(lo, n));
}

/** Two decimals, the precision cleanPhoneLayout keeps: what is drawn is what is saved. */
const dp2 = (n) => Math.round(n * 100) / 100;

/** A screen-pixel travel as a percentage of a page axis (0 when the page has no size yet). */
const travelPct = (px, size) => (size > 0 ? (Number(px) || 0) * 100 / size : 0);

/** Where a sticker's centre goes after a drag: start = { x, y } in %, the travel in screen px.
 *  The centre is kept on the page (0..100 on both axes); returns { x, y } in %. */
export function movePct(start, dxPx, dyPx, pageW, pageH) {
  const x = Number.isFinite(start?.x) ? start.x : 50, y = Number.isFinite(start?.y) ? start.y : 50;
  return {
    x: dp2(clampPct(x + travelPct(dxPx, pageW))),
    y: dp2(clampPct(y + travelPct(dyPx, pageH))),
  };
}

/** Where a sticker's width goes after dragging its corner grip. w = the width now, in %.
 *  Normally the width follows the pointer horizontally; with Shift it follows the distance from the
 *  sticker's centre instead (dist / startDist), so the sticker grows evenly, keeping its shape.
 *  Clamped to STICKER_W_MIN..STICKER_W_MAX. */
export function resizeW(w, dxPx, { dist = 0, startDist = 0, pageW = 0, shift = false } = {}) {
  const from = Number.isFinite(w) ? w : STICKER_W_MIN;
  const next = shift && startDist > 0 && dist > 0 ? from * (dist / startDist) : from + travelPct(dxPx, pageW);
  return dp2(clampPct(next, STICKER_W_MIN, STICKER_W_MAX));
}

/** Arrow keys: the centre moves KEY_STEP % of the page (KEY_STEP_BIG % with Shift).
 *  Returns { x, y }, or null when the key is not an arrow. */
export function keyMove(start, key, big = false) {
  const step = big ? KEY_STEP_BIG : KEY_STEP;
  const dx = key === 'ArrowRight' ? step : key === 'ArrowLeft' ? -step : 0;
  const dy = key === 'ArrowDown' ? step : key === 'ArrowUp' ? -step : 0;
  if (!dx && !dy) return null;
  const x = Number.isFinite(start?.x) ? start.x : 50, y = Number.isFinite(start?.y) ? start.y : 50;
  return { x: dp2(clampPct(x + dx)), y: dp2(clampPct(y + dy)) };
}

/** + / - keys: the width changes KEY_RESIZE % of the page. dir = 1 grows, -1 shrinks. */
export function keyResize(w, dir) {
  const from = Number.isFinite(w) ? w : STICKER_W_MIN;
  return dp2(clampPct(from + KEY_RESIZE * (dir < 0 ? -1 : 1), STICKER_W_MIN, STICKER_W_MAX));
}

/** What the pointer has become after travelling (dx, dy) px from where it went down:
 *  - 'tap':    under the threshold — not a move yet, so a finger that stops here never moves anything;
 *  - 'drag':   past the threshold — the sticker takes the pointer (on a phone both axes move it);
 *  - 'scroll': only when `allowVertical` is false and the travel is mostly vertical, so a list can
 *              still scroll instead of dragging the sticker.
 *  allowVertical = true for a mouse and for a phone page, where the gesture belongs to the sticker. */
export function dragIntent(dx, dy, { threshold = DRAG_THRESHOLD, allowVertical = false } = {}) {
  const x = Number(dx) || 0, y = Number(dy) || 0;
  if (Math.hypot(x, y) < threshold) return 'tap';
  return allowVertical || Math.abs(x) >= Math.abs(y) ? 'drag' : 'scroll';
}
