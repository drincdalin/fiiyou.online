import test from 'node:test'; import assert from 'node:assert/strict';
import { UNITS, DRAG_THRESHOLD, clientXToUnits, unitsToClientX, clampUnits, dragIntent } from '../../src/lib/stickerDrag.js';

// A card anchor at each phone width the app supports: 1 unit = width / 1000 px.
const WIDTHS = [320, 360, 414];

test('unit mapping is the same fraction of the anchor at 320, 360 and 414px', () => {
  for (const w of WIDTHS) {
    assert.equal(clientXToUnits(w / 2, 0, w), 500, `${w}px: the middle is 500 units`);
    assert.equal(clientXToUnits(0, 0, w), 0, `${w}px: the left edge is 0 units`);
    assert.equal(clientXToUnits(w, 0, w), UNITS, `${w}px: the right edge is 1000 units`);
    assert.equal(clientXToUnits(w / 4, 0, w), 250, `${w}px: a quarter across is 250 units`);
    // the same finger position is the same unit value on every width (the whole point of units)
    assert.ok(Math.abs(clientXToUnits(w * 0.3, 0, w) - 300) < 1e-9);
  }
});

test('unit mapping measures from the anchor, not from the window', () => {
  // the card starts 24px from the viewport edge on a 360px phone: the padding box is what x counts from
  const left = 24, w = 312;
  assert.equal(clientXToUnits(left, left, w), 0);
  assert.equal(clientXToUnits(left + w / 2, left, w), 500);
  assert.equal(unitsToClientX(500, left, w), left + w / 2);
});

test('units -> px -> units round-trips at every phone width (and outside the anchor)', () => {
  for (const w of WIDTHS) {
    for (const u of [-250, -50, 0, 137, 500, 1000, 1200]) {
      const px = unitsToClientX(u, 24, w);
      assert.ok(Math.abs(clientXToUnits(px, 24, w) - u) < 1e-9, `${u} units at ${w}px`);
    }
  }
});

test('clamping stops the sticker at both edges, keeping a quarter of it on the anchor', () => {
  // a 200-unit sticker on a full-width (1000-unit) anchor: the CSS clamp is -25%..(100% - 75%) = -50..850
  assert.equal(clampUnits(-5000, 200, 0, 1000), -50, 'dragged far left: stops with 50 units showing');
  assert.equal(clampUnits(5000, 200, 0, 1000), 850, 'dragged far right: stops with 50 units showing');
  assert.equal(clampUnits(-50, 200, 0, 1000), -50);
  assert.equal(clampUnits(850, 200, 0, 1000), 850);
  assert.equal(clampUnits(300, 200, 0, 1000), 300, 'inside the range it is untouched');
  assert.equal(clampUnits(300.4, 200, 0, 1000), 300, 'x is saved as a whole unit');
  // a sticker as wide as its anchor: it may hang a quarter out on either side, no further
  assert.equal(clampUnits(-900, 1000, 0, 1000), -250);
  assert.equal(clampUnits(900, 1000, 0, 1000), 250);
  // a narrow sidebar anchor (the avatar, ~96px = 1000 units) with a 40-unit sticker: -10..970
  assert.equal(clampUnits(-10, 40, 0, 1000), -10);
  assert.equal(clampUnits(5000, 40, 0, 1000), 970);
  // minU > maxU (nonsense range) still yields a usable value instead of NaN
  assert.equal(clampUnits(50, 40, 100, 0), 50);
  assert.ok(Number.isFinite(clampUnits(NaN, 40, 0, 1000)));
});

test('a sticker saved outside the range keeps its place; a drag never teleports it', () => {
  // pinned to the avatar with x = 2000 units (hanging far out to the right, which the model allows)
  assert.equal(clampUnits(2000, 200, 0, 1000, 2000), 2000, 'grabbed and not yet moved: still where it was');
  assert.equal(clampUnits(2010, 200, 0, 1000, 2000), 2000, 'it cannot be pushed further out');
  assert.equal(clampUnits(0, 200, 0, 1000, 2000), 0, 'and dragged all the way back in');
  // saved further left than the clamp allows
  assert.equal(clampUnits(-800, 200, 0, 1000, -800), -800);
  assert.equal(clampUnits(-900, 200, 0, 1000, -800), -800);
  assert.equal(clampUnits(400, 200, 0, 1000, -800), 400);
  // a normal sticker inside the range is clamped exactly as before
  assert.equal(clampUnits(5000, 200, 0, 1000, 300), 850);
  assert.equal(clampUnits(-5000, 200, 0, 1000, 300), -50);
});

test('tap and drag are separated by an 8px threshold', () => {
  assert.equal(DRAG_THRESHOLD, 8);
  assert.equal(dragIntent(0, 0), 'tap');
  assert.equal(dragIntent(4, -3), 'tap');            // 5px of travel
  assert.equal(dragIntent(7.9, 0), 'tap');
  assert.equal(dragIntent(8, 0), 'drag');            // the threshold itself commits
  assert.equal(dragIntent(-9, 4), 'drag');           // mostly horizontal
  assert.equal(dragIntent(-8, -8), 'drag');          // dead even: horizontal wins, so it never steals a scroll
  assert.equal(dragIntent(2, 2, { threshold: 2 }), 'drag');
});

test('a mostly vertical touch is a page scroll, never a sticker drag', () => {
  assert.equal(dragIntent(1, 12), 'scroll');
  assert.equal(dragIntent(0, 40), 'scroll');
  assert.equal(dragIntent(-6, 20), 'scroll');
  assert.equal(dragIntent(0, 12, { allowVertical: true }), 'drag');   // a mouse, with no page to pan
});

test('a tap never reports a move: every sub-threshold gesture is a tap, in any direction', () => {
  for (const [dx, dy] of [[0, 0], [1, 1], [3, -4], [-5, 3], [7.99, 0], [0, -7.99], [-5, -5]]) {
    assert.equal(dragIntent(dx, dy), 'tap', `(${dx}, ${dy})`);
    assert.equal(dragIntent(dx, dy, { allowVertical: true }), 'tap', `(${dx}, ${dy}) with a mouse`);
  }
});
