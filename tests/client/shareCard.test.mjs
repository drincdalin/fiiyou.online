import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shareFrame, SHARE_FORMATS, wrap, ellipsize,
  cardGeometry, cardPalette, CARD_SIZE, CARD_BORDER, CARD_FOOTER_SAFE, CARD_TYPE, CARD_NEUTRAL,
} from '../../src/ui/storyImage.js';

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

/* ---- share cards: 9:16 stories only for now (the 4:5 pose is not built yet) ---- */

const CASES = [
  { titleLines: 1, bodyLines: 0, hasNote: false },
  { titleLines: 1, bodyLines: 1, hasNote: true },
  { titleLines: 1, bodyLines: 3, hasNote: true },
  { titleLines: 2, bodyLines: 3, hasNote: true },
  { titleLines: 2, bodyLines: 3, hasNote: false },
  { titleLines: 9, bodyLines: 9, hasNote: true },   // clamps to 2 title lines / 3 body lines
];

test('share card: one 1080x1920 story, whatever it holds', () => {
  assert.deepEqual(CARD_SIZE, { w: 1080, h: 1920 });
  for (const c of CASES) {
    const geo = cardGeometry(c);
    assert.equal(geo.w, 1080);
    assert.equal(geo.h, 1920);
  }
  const capped = cardGeometry({ titleLines: 9, bodyLines: 9 });
  assert.equal(capped.title.lines, 2);
  assert.equal(capped.body.lines, 3);
});

test('share card: footer stays at least 48px off the bottom edge and above nothing else', () => {
  for (const c of CASES) {
    const geo = cardGeometry(c);
    const footerBottom = geo.footer.y + geo.footer.height;
    assert.ok(footerBottom <= geo.h - CARD_FOOTER_SAFE, `footer too close to the edge: ${footerBottom}`);
    assert.ok(geo.h - footerBottom >= 48);
    assert.deepEqual({ x: geo.footer.margin }, { x: 64 });           // same side margin as the text

    // the title label, the body and the note all finish above the footer
    const labelBottom = geo.label.y + geo.label.h;
    assert.ok(labelBottom <= geo.footer.y);
    if (geo.body.lines) {
      const bodyBottom = geo.body.y + geo.body.lines * geo.body.lineHeight;
      assert.ok(bodyBottom <= (geo.note ? geo.note.y : geo.footer.y), 'body runs into the footer');
    }
    if (geo.note) assert.ok(geo.note.y + geo.note.height <= geo.footer.y, 'note runs into the footer');
  }
});

test('share card: the hero is full-bleed and cropped between a square and 4:5', () => {
  for (const c of CASES) {
    const geo = cardGeometry(c);
    assert.equal(geo.hero.x, 0);
    assert.equal(geo.hero.y, 0);
    assert.equal(geo.hero.w, geo.w);
    assert.ok(geo.hero.h >= geo.w, `hero shorter than a square: ${geo.hero.h}`);
    assert.ok(geo.hero.h <= Math.round((geo.w * 5) / 4), `hero taller than 4:5: ${geo.hero.h}`);

    // one bold 12px rule between the photo and the label
    assert.equal(geo.border.y, geo.hero.h);
    assert.equal(geo.border.h, CARD_BORDER);
    assert.equal(geo.border.w, geo.w);
    assert.ok(geo.label.y >= geo.border.y + geo.border.h);
  }
});

test('share card: the type scale is fixed, and the canvas centre is the text centre', () => {
  assert.deepEqual(CARD_TYPE, { title: 96, sub: 56, body: 34, small: 26, note: 22, brand: 34, url: 26 });
  for (const c of CASES) {
    const geo = cardGeometry(c);
    assert.equal(geo.title.size, 96);
    assert.equal(geo.body.size, 34);
    assert.equal(geo.label.maxWidth, geo.w - 2 * geo.margin);
    assert.equal(geo.body.maxWidth, geo.w - 2 * geo.margin);
    if (geo.note) assert.equal(geo.note.size, 22);
  }
});

/* ---- palette: one flat block, ink that always reads on it ---- */

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('card palette: the accent is the block and the ink on it always passes 4.5:1', () => {
  for (const accent of ['#b3121b', '#ffffff', '#000000', '#7f7f7f', '#ff00ff', '#00ff00', '#1d9bf0', '#767676']) {
    const pal = cardPalette({ accent_color: accent });
    assert.match(pal.bg, /^#[0-9a-f]{6}$/i);
    assert.match(pal.ink, /^#[0-9a-f]{6}$/i);
    assert.ok(ratio(pal.bg, pal.ink) >= 4.5, `${accent}: ${ratio(pal.bg, pal.ink).toFixed(2)}:1`);
  }
  // a theme with no usable accent falls back to the neutral pair (near black / cream)
  assert.deepEqual(cardPalette(null), CARD_NEUTRAL);
  assert.deepEqual(cardPalette({ accent_color: 'hotpink' }), CARD_NEUTRAL);
  // the accent keeps its hue for a normal theme colour
  assert.equal(cardPalette({ accent_color: '#b3121b' }).bg, '#b3121b');
});

