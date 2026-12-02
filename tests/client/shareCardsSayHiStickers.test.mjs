import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STICKER_MIN_W, STICKER_MAX_W, STICKER_NUDGE, STICKER_NUDGE_BIG,
  sheetStickers, sayHiStickerState, selectedSticker, stickerById, stickerHeight,
  selectSticker, moveSticker, setStickerPosition, nudgeSticker, resizeSticker,
  measureSticker, deleteSticker, resetStickers, nudgeFor, reduceStickerEdits,
} from '../../src/ui/shareCards/sayHiStickerEdits.js';
import { SAY_HI_CARD } from '../../src/ui/shareCards/sayHi.js';

/* The stickers on the say-hi card, arranged in the share sheet before the image
   is made. Pure functions only: no DOM, no canvas, no React. The sheet keeps
   the state these return and never writes it back to the profile, so every
   assertion here is about this share alone. */

const K = SAY_HI_CARD.w / 1000;   // page unit -> sheet px (1.08)

/* Two page stickers, as App.jsx sends them: x / y / w in 1/1000 of the page width. */
const PAGE = [
  { src: 'a.png', x: 100, y: 200, w: 200, rotation: 0 },
  { src: 'b.png', x: 500, y: 300, w: 100, rotation: -12 },
];
const state = () => sayHiStickerState(PAGE);

test('the page stickers land on the 1080 sheet, in order, at most five', () => {
  const items = sheetStickers(PAGE);
  assert.deepEqual(items.map((s) => s.id), [0, 1]);
  assert.deepEqual([items[0].x, items[0].y, items[0].w], [100 * K, 200 * K, 200 * K]);
  assert.deepEqual([items[1].x, items[1].y, items[1].w, items[1].rot], [500 * K, 300 * K, 100 * K, -12]);

  const many = Array.from({ length: 7 }, (_, i) => ({ src: `s${i}.png`, x: 0, y: 0, w: 50 }));
  many.splice(2, 0, { x: 1, y: 2, w: 3 });             // no picture: skipped, and does not use a slot
  assert.deepEqual(sheetStickers(many).map((s) => s.src), ['s0.png', 's1.png', 's2.png', 's3.png', 's4.png']);
  assert.deepEqual(sheetStickers(), []);
  assert.deepEqual(sheetStickers(null), []);
  assert.equal(sheetStickers([{ src: 'x', w: 0 }]).length, 0);
});

test('a new arrangement selects nothing and keeps the page order', () => {
  const s = state();
  assert.equal(s.selected, null);
  assert.equal(selectedSticker(s), null);
  assert.deepEqual(s.items.map((v) => v.src), ['a.png', 'b.png']);
});

test('select: a click selects one; another click replaces it; an unknown id clears it', () => {
  let s = state();
  s = selectSticker(s, 1);
  assert.equal(s.selected, 1);
  assert.equal(selectedSticker(s).src, 'b.png');
  s = selectSticker(s, 0);
  assert.equal(s.selected, 0);
  s = selectSticker(s, 9);
  assert.equal(s.selected, null);
  assert.equal(selectSticker(s, null).selected, null);
});

test('move: the sticker follows the pointer and its centre stays on the sheet', () => {
  let s = selectSticker(state(), 0);
  const start = stickerById(s, 0);
  s = moveSticker(s, 0, 40, -20);
  assert.deepEqual([stickerById(s, 0).x, stickerById(s, 0).y], [start.x + 40, start.y - 20]);
  // the untouched sticker has not moved
  assert.deepEqual([stickerById(s, 1).x, stickerById(s, 1).y], [PAGE[1].x * K, PAGE[1].y * K]);

  // dragged far past the left edge: the centre stays at 0, the picture may still overhang
  s = setStickerPosition(s, 0, -5000, -5000);
  const a = stickerById(s, 0);
  assert.ok(a.x >= -a.w / 2 && a.y >= -stickerHeight(a) / 2);
  // and past the right / bottom edge
  s = setStickerPosition(s, 0, 5000, 5000);
  const b = stickerById(s, 0);
  assert.ok(b.x <= SAY_HI_CARD.w - b.w / 2 && b.y <= SAY_HI_CARD.h - stickerHeight(b) / 2);
});

test('move: an unknown sticker is a no-op, not a throw', () => {
  const s = state();
  assert.equal(moveSticker(s, 9, 10, 10), s);
  assert.equal(setStickerPosition(s, 9, 1, 1), s);
  assert.equal(resizeSticker(s, 9, 100), s);
  assert.equal(deleteSticker(s, 9), s);
});

test('nudge: the arrow keys move by 1 px, with Shift by 10', () => {
  assert.deepEqual(nudgeFor('ArrowLeft'), [-STICKER_NUDGE, 0]);
  assert.deepEqual(nudgeFor('ArrowRight', true), [STICKER_NUDGE_BIG, 0]);
  assert.deepEqual(nudgeFor('ArrowUp'), [0, -STICKER_NUDGE]);
  assert.deepEqual(nudgeFor('ArrowDown', true), [0, STICKER_NUDGE_BIG]);
  assert.equal(nudgeFor('a'), null);
  assert.equal(nudgeFor('Enter'), null);

  const s0 = selectSticker(state(), 1);
  const s = nudgeSticker(s0, 1, ...nudgeFor('ArrowRight'));
  assert.equal(stickerById(s, 1).x, stickerById(s0, 1).x + STICKER_NUDGE);
});

test('resize: the grip moves width and height freely, keeps the top-left, clamps 40..900', () => {
  let s = measureSticker(state(), 0, 200, 100);        // ratio 0.5, height 100
  assert.equal(stickerById(s, 0).ratio, 0.5);
  assert.equal(stickerHeight(stickerById(s, 0)), stickerById(s, 0).w * 0.5);
  const before = stickerById(s, 0);

  // a free drag of the corner: both sides move, the shape does not have to stay the picture's
  s = resizeSticker(s, 0, 300, 220);
  const after = stickerById(s, 0);
  assert.deepEqual([after.w, after.h], [300, 220]);
  assert.equal(stickerHeight(after), 220);
  assert.deepEqual([after.x, after.y], [before.x, before.y]);

  // the ends of the range, on both sides
  assert.deepEqual([stickerById(resizeSticker(s, 0, 1, 1), 0).w, stickerById(resizeSticker(s, 0, 1, 1), 0).h],
    [STICKER_MIN_W, STICKER_MIN_W]);
  assert.deepEqual([stickerById(resizeSticker(s, 0, 5000, 5000), 0).w, stickerById(resizeSticker(s, 0, 5000, 5000), 0).h],
    [STICKER_MAX_W, STICKER_MAX_W]);
  assert.equal(stickerById(resizeSticker(s, 0, 0, 0), 0).w, STICKER_MIN_W);   // 0 is not a size

  // no height at all: the shape's own ratio decides (the picture's, until a free resize changes it)
  const measured = measureSticker(state(), 0, 200, 100);
  assert.equal(stickerById(resizeSticker(measured, 0, 200), 0).h, 100);
  assert.ok(Math.abs(stickerById(resizeSticker(s, 0, 150), 0).h - 110) < 1e-9);
});

test('resize with Shift keeps the shape the sticker has at that moment', () => {
  let s = measureSticker(state(), 0, 200, 100);        // ratio 0.5
  s = resizeSticker(s, 0, 400, 400, { keepRatio: true });
  const kept = stickerById(s, 0);
  assert.deepEqual([kept.w, kept.h], [400, 200]);      // width leads, height follows the 0.5 ratio
  // the same with a shape the grip made itself: free-resize to 2:1, then Shift
  s = resizeSticker(s, 0, 200, 400);                   // now 1:2? width 200, height 400
  s = resizeSticker(s, 0, 300, 10, { keepRatio: true });
  assert.deepEqual([stickerById(s, 0).w, stickerById(s, 0).h], [300, 600]);
});

test('measure: a broken picture size is ignored, never divide-by-zero', () => {
  const s = state();
  assert.equal(measureSticker(s, 0, 0, 100), s);
  assert.equal(measureSticker(s, 0, 100, 0), s);
  assert.equal(stickerById(s, 0).ratio, 1);
});

test('delete: removes one from this share, clears its selection, and leaves the rest', () => {
  let s = selectSticker(state(), 0);
  s = deleteSticker(s, 0);
  assert.deepEqual(s.items.map((v) => v.src), ['b.png']);
  assert.equal(s.selected, null);
  assert.equal(deleteSticker(s, 0), s);                 // already gone: the same state, not a throw
  // deleting the unselected one keeps the selection
  const t = deleteSticker(selectSticker(state(), 1), 0);
  assert.equal(t.selected, 1);
  assert.equal(selectedSticker(t).src, 'b.png');
});

test('the state is never mutated in place', () => {
  const s = state();
  const snapshot = JSON.stringify(s);
  selectSticker(s, 0);
  moveSticker(s, 0, 10, 10);
  resizeSticker(s, 0, 200, 200);
  deleteSticker(s, 0);
  resetStickers(s, []);
  assert.equal(JSON.stringify(s), snapshot);
});

test('Reset puts the profile’s layout back for this share, and nothing is touched before an edit', () => {
  const initial = state();
  assert.equal(initial.touched, false);
  const moved = moveSticker(selectSticker(initial, 0), 0, 120, 80);
  assert.equal(moved.touched, true);
  assert.notDeepEqual(stickerById(moved, 0), stickerById(initial, 0));

  const back = resetStickers(moved, initial.items);
  assert.deepEqual(back.items.map((s) => [s.src, s.x, s.y, s.w, s.h]), initial.items.map((s) => [s.src, s.x, s.y, s.w, s.h]));
  assert.equal(back.selected, null);
  assert.equal(back.touched, false);

  // measuring a picture is not an edit: Reset stays available only after a real change
  assert.equal(measureSticker(state(), 0, 200, 100).touched, false);
  // a deletion can be undone by Reset: the layout it restores is the sheet's own copy
  const deleted = deleteSticker(moved, 0);
  assert.equal(deleted.touched, true);
  assert.deepEqual(resetStickers(deleted, initial.items).items.map((s) => s.src), ['a.png', 'b.png']);
});

test('the reducer maps every action, and ignores anything else', () => {
  let s = reduceStickerEdits(state(), { type: 'select', id: 1 });
  assert.equal(s.selected, 1);
  s = reduceStickerEdits(s, { type: 'nudge', id: 1, dx: 2, dy: 0 });
  assert.equal(stickerById(s, 1).x, PAGE[1].x * K + 2);
  s = reduceStickerEdits(s, { type: 'measure', id: 1, width: 100, height: 200 });
  assert.equal(stickerById(s, 1).ratio, 2);
  s = reduceStickerEdits(s, { type: 'resize', id: 1, w: 100 });
  assert.equal(stickerHeight(stickerById(s, 1)), 200);
  s = reduceStickerEdits(s, { type: 'delete', id: 1 });
  assert.deepEqual(s.items.map((v) => v.src), ['a.png']);
  assert.equal(reduceStickerEdits(s, { type: 'nope' }), s);
  assert.equal(reduceStickerEdits(s, {}), s);
});
