import test from 'node:test'; import assert from 'node:assert/strict';
import { DRAG_THRESHOLD, KEY_STEP, KEY_STEP_BIG, KEY_RESIZE, clientToPct, pctToClient, clampPct, movePct, resizeW, keyMove, keyResize, dragIntent } from '../../src/lib/stickerDrag.js';

// The phone page widths the app really has (390px is the customizer's preview frame).
const WIDTHS = [320, 360, 390, 414];
const PAGE = 360;

test('px <-> % of the page is the same fraction at 320, 360, 390 and 414px', () => {
  for (const w of WIDTHS) {
    assert.equal(clientToPct(w / 2, 0, w), 50, `${w}px: the middle is 50%`);
    assert.equal(clientToPct(0, 0, w), 0, `${w}px: the left edge is 0%`);
    assert.equal(clientToPct(w, 0, w), 100, `${w}px: the right edge is 100%`);
    assert.equal(pctToClient(50, 0, w), w / 2, `${w}px: 50% is the middle`);
  }
});

test('px <-> % measures from the page box, not from the window', () => {
  const left = 12, w = 336;                       // the frame's padding box, 12px in from the screen edge
  assert.equal(clientToPct(left, left, w), 0);
  assert.equal(clientToPct(left + w / 2, left, w), 50);
  assert.equal(pctToClient(50, left, w), left + w / 2);
});

test('% -> px -> % round-trips at every phone width', () => {
  for (const w of WIDTHS) {
    for (const p of [0, 12.5, 33.33, 50, 76, 100]) {
      assert.ok(Math.abs(clientToPct(pctToClient(p, 8, w), 8, w) - p) < 1e-9, `${p}% at ${w}px`);
    }
  }
});

test('a page with no size yet yields 0, never NaN', () => {
  assert.equal(clientToPct(10, 0, 0), 0);
  assert.equal(pctToClient(50, 0, -1), 0);
  assert.equal(pctToClient(NaN, 5, 100), 5);
});

test('clampPct keeps a value on the page', () => {
  assert.equal(clampPct(50), 50);
  assert.equal(clampPct(-20), 0);
  assert.equal(clampPct(140), 100);
  assert.equal(clampPct('x'), 0);
  assert.equal(clampPct(9, 4, 60), 9);
  assert.equal(clampPct(2, 4, 60), 4);
  assert.equal(clampPct(99, 4, 60), 60);
});

test('a drag moves the centre by the travel, as a share of the page, and keeps it on the page', () => {
  // 36px to the right on a 360px page = 10% of the page
  assert.deepEqual(movePct({ x: 50, y: 50 }, 36, 0, PAGE, PAGE), { x: 60, y: 50 });
  assert.deepEqual(movePct({ x: 50, y: 50 }, -36, 0, PAGE, PAGE), { x: 40, y: 50 });
  assert.deepEqual(movePct({ x: 50, y: 50 }, 0, 36, PAGE, PAGE), { x: 50, y: 60 });
  // the same finger travel is the same % on every phone width
  for (const w of WIDTHS) assert.equal(movePct({ x: 50, y: 50 }, w / 10, 0, w, w).x, 60);
  // the centre stops at the page edges: a sticker never leaves the page
  assert.deepEqual(movePct({ x: 98, y: 2 }, 500, -500, PAGE, PAGE), { x: 100, y: 0 });
  assert.deepEqual(movePct({ x: 10, y: 10 }, 1, 1, 300, 300), { x: 10.33, y: 10.33 });   // 2 decimals, like a saved value
  assert.ok(Number.isFinite(movePct({}, 5, 5, 0, 0).x), 'a page with no size is not NaN');
});

test('the corner grip resizes the width, clamped to 4%..60% of the page', () => {
  // 36px right on a 360px page = +10%
  assert.equal(resizeW(15, 36, { pageW: PAGE }), 25);
  assert.equal(resizeW(15, -36, { pageW: PAGE }), 5);
  assert.equal(resizeW(50, 500, { pageW: PAGE }), 60, 'stops at 60% however far it is dragged');
  assert.equal(resizeW(5, -500, { pageW: PAGE }), 4, 'stops at 4%');
  assert.equal(resizeW(15, 0, { pageW: PAGE }), 15, 'a grip that is pressed but not moved changes nothing');
});

test('Shift-resize scales with the distance from the centre, so the shape grows evenly', () => {
  // twice as far from the centre = twice the width
  assert.equal(resizeW(15, 0, { startDist: 40, dist: 80, pageW: PAGE, shift: true }), 30);
  assert.equal(resizeW(20, 0, { startDist: 50, dist: 25, pageW: PAGE, shift: true }), 10);
  assert.equal(resizeW(15, 0, { startDist: 0, dist: 80, pageW: PAGE, shift: true }), 15, 'no start distance: no resize, not NaN');
  assert.equal(resizeW(50, 0, { startDist: 10, dist: 100, pageW: PAGE, shift: true }), 60, 'still clamped');
});

test('arrow keys move 1% of the page, Shift 5%', () => {
  assert.equal(KEY_STEP, 1);
  assert.equal(KEY_STEP_BIG, 5);
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowRight'), { x: 51, y: 50 });
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowLeft'), { x: 49, y: 50 });
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowDown'), { x: 50, y: 51 });
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowUp'), { x: 50, y: 49 });
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowRight', true), { x: 55, y: 50 });
  assert.deepEqual(keyMove({ x: 50, y: 50 }, 'ArrowUp', true), { x: 50, y: 45 });
  assert.deepEqual(keyMove({ x: 99, y: 1 }, 'ArrowRight'), { x: 100, y: 1 }, 'stops at the page edge');
  assert.deepEqual(keyMove({ x: 2, y: 99 }, 'ArrowDown', true), { x: 2, y: 100 });
  assert.equal(keyMove({ x: 50, y: 50 }, 'Enter'), null, 'every other key is left to the page');
});

test('+ and - resize 5% of the page, clamped', () => {
  assert.equal(KEY_RESIZE, 5);
  assert.equal(keyResize(15, 1), 20);
  assert.equal(keyResize(15, -1), 10);
  assert.equal(keyResize(58, 1), 60);
  assert.equal(keyResize(6, -1), 4);
  assert.equal(keyResize(60, 1), 60);
  assert.equal(keyResize(4, -1), 4);
});

test('tap and drag are separated by an 8px threshold', () => {
  assert.equal(DRAG_THRESHOLD, 8);
  assert.equal(dragIntent(0, 0), 'tap');
  assert.equal(dragIntent(4, -3), 'tap');            // 5px of travel
  assert.equal(dragIntent(7.9, 0), 'tap');
  assert.equal(dragIntent(8, 0), 'drag');            // the threshold itself commits
  assert.equal(dragIntent(-9, 4), 'drag');           // mostly horizontal
  assert.equal(dragIntent(2, 2, { threshold: 2 }), 'drag');
});

test('on a phone a mostly vertical touch moves the sticker; with allowVertical false it is a page scroll', () => {
  assert.equal(dragIntent(1, 12), 'scroll');
  assert.equal(dragIntent(0, 40), 'scroll');
  assert.equal(dragIntent(1, 12, { allowVertical: true }), 'drag');   // the phone page: both axes move the sticker
  assert.equal(dragIntent(0, 40, { allowVertical: true }), 'drag');
});

test('a tap never reports a move: every sub-threshold gesture is a tap, in any direction', () => {
  for (const [dx, dy] of [[0, 0], [1, 1], [3, -4], [-5, 3], [7.99, 0], [0, -7.99], [-5, -5]]) {
    assert.equal(dragIntent(dx, dy), 'tap', `(${dx}, ${dy})`);
    assert.equal(dragIntent(dx, dy, { allowVertical: true }), 'tap', `(${dx}, ${dy}) with allowVertical`);
  }
});
