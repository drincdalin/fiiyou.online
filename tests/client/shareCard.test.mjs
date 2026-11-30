import test from 'node:test';
import assert from 'node:assert/strict';
import { shareFrame, SHARE_FORMATS, wrap, ellipsize } from '../../src/ui/storyImage.js';

/** A stand-in for a canvas 2D context: every glyph is 10px wide, so widths are predictable without a DOM. */
const stub = { font: '', measureText: (s) => ({ width: String(s).length * 10 }) };

test('share formats: a story is 9:16 and keeps clear of the app UI, a feed card is 4:5 and edge to edge', () => {
  assert.deepEqual(shareFrame('story'), { w: 1080, h: 1920, top: 190, bottom: 1730 });
  assert.deepEqual(shareFrame('feed'), { w: 1080, h: 1350, top: 0, bottom: 1350 });
  assert.deepEqual(shareFrame(undefined), shareFrame('story'));   // no format = the old behaviour
  assert.deepEqual(shareFrame('nonsense'), shareFrame('story'));
  assert.equal(shareFrame('feed').w / shareFrame('feed').h, 4 / 5);
  assert.equal(shareFrame('story').w / shareFrame('story').h, 9 / 16);
});

test('every offered format resolves to its own frame', () => {
  assert.deepEqual(SHARE_FORMATS.map((f) => f.id), ['story', 'feed']);
  for (const f of SHARE_FORMATS) assert.ok(shareFrame(f.id).bottom <= shareFrame(f.id).h);
});

test('wrap: line breaks are kept, long words break, and the last line is ellipsized, never cut mid-glyph', () => {
  const lines = wrap(stub, 'hello world this is a long line of text', 100, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
  for (const l of lines) assert.ok(stub.measureText(l).width <= 100, `line too wide: ${l}`);

  const broken = wrap(stub, 'aaaaaaaaaaaaaaaaaaaaaaaa', 100, 3);
  for (const l of broken) assert.ok(stub.measureText(l).width <= 100);

  const paras = wrap(stub, 'one\n\ntwo', 100, 5);
  assert.deepEqual(paras, ['one', '', 'two']);
});

test('wrap: nothing is drawn for zero lines, and blank input gives no lines', () => {
  assert.deepEqual(wrap(stub, 'some text', 100, 0), []);
  assert.deepEqual(wrap(stub, '', 100, 3), []);
  assert.deepEqual(wrap(stub, '   ', 100, 3), []);
});

test('ellipsize: short text is untouched, long text fits and ends with the ellipsis', () => {
  assert.equal(ellipsize(stub, 'short', 100), 'short');
  const out = ellipsize(stub, 'a much longer piece of text', 100);
  assert.ok(out.endsWith('…'));
  assert.ok(stub.measureText(out).width <= 100, `still too wide: ${out}`);
});
