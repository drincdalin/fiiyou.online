// stickerDrag.js: the pure geometry and gesture rules behind dragging a sticker on a phone profile.
//
// The coordinate model lives in src/ui/stickerAnchor.js: a sticker's x is in UNITS of the ANCHOR's
// own rendered width (1 unit = 1/1000 of it), so the same stored value means the same fraction of
// the card on a 320px phone, a 360px phone and a 414px phone, and inside every phone preset.
// Everything a drag needs is therefore measured against the anchor's own getBoundingClientRect —
// never the window width and never the size of the phone frame — and this module converts between
// that box and the units, both ways.
//
// Nothing here touches the DOM: the caller passes the numbers in, so the rules can be tested at the
// exact widths a phone really has (tests/client/stickerDrag.test.mjs).

export const UNITS = 1000;          // keep in sync with stickerAnchor.js: 1 unit = 1/1000 of the anchor
export const DRAG_THRESHOLD = 8;    // px a pointer must travel before it is a drag; less than that is a tap
const KEEP = 0.25;                  // share of a sticker that must stay over its anchor (styles.css, v21)

/** Screen px -> units from the anchor's padding-box left.
 *  anchorWidth = the px width the units are measured against: a card's own width, and for the
 *  sidebar anchors the avatar's width — exactly like anchorUnit() in stickerAnchor.js. */
export function clientXToUnits(clientX, anchorLeft, anchorWidth) {
  if (!Number.isFinite(clientX) || !Number.isFinite(anchorLeft) || !(anchorWidth > 0)) return 0;
  return ((clientX - anchorLeft) * UNITS) / anchorWidth;
}

/** The inverse of clientXToUnits: where a sticker's left edge lands on screen for a unit value. */
export function unitsToClientX(units, anchorLeft, anchorWidth) {
  if (!Number.isFinite(anchorLeft) || !(anchorWidth > 0)) return 0;
  return Number.isFinite(units) ? anchorLeft + (units * anchorWidth) / UNITS : anchorLeft;
}

/** Clamp a sticker's left edge (in units) so it cannot be dragged off the screen by accident: at
 *  least a quarter of the sticker stays over the anchor's padding box (minU..maxU in its units,
 *  normally 0 and the anchor's width) on each side — the same rule the CSS clamp in styles.css v21
 *  already holds it to, so the saved value always matches what was on screen.
 *  `from` = where the sticker is now: a sticker hanging further out than that (saved that way, which
 *  is allowed) keeps its place and can only be pushed back in, never teleported inside on the first
 *  pixel of a drag. Returns a whole unit: x is saved as an integer. */
export function clampUnits(units, stickerWUnits, minU = 0, maxU = UNITS, from = null) {
  const w = Math.max(0, Number(stickerWUnits) || 0), keep = w * KEEP;
  const lo0 = Math.min(minU, maxU) - keep;          // it may hang over the left edge by a quarter ...
  const hi0 = Math.max(minU, maxU) - (w - keep);    // ... and over the right edge by the same
  const lo = Number.isFinite(from) ? Math.min(lo0, from) : lo0;
  const hi = Number.isFinite(from) ? Math.max(hi0, from) : hi0;
  const u = Number.isFinite(units) ? units : lo;
  return Math.round(Math.max(lo, Math.min(hi, u))); // CSS clamp() order, in case lo > hi (sticker wider than anchor)
}

/** What the pointer has become after travelling (dx, dy) px from where it went down:
 *  - 'tap':    under the threshold — not a move yet, so a finger that stops here never moves anything;
 *  - 'drag':   past the threshold and mostly horizontal — the sticker takes the pointer;
 *  - 'scroll': past the threshold but mostly vertical — leave it to the browser, so the page scrolls.
 *  allowVertical = a mouse (there is no page to pan): any direction past the threshold drags. */
export function dragIntent(dx, dy, { threshold = DRAG_THRESHOLD, allowVertical = false } = {}) {
  const x = Number(dx) || 0, y = Number(dy) || 0;
  if (Math.hypot(x, y) < threshold) return 'tap';
  return allowVertical || Math.abs(x) >= Math.abs(y) ? 'drag' : 'scroll';
}
