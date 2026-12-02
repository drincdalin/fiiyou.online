import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CARD_W, CARD_H, SAFE_TOP, SAFE_BOT, MARGIN_X, COL_W, CONTENT_END,
  IMPRINT_TICK, IMPRINT_RULE, IMPRINT_HAIRLINE, IMPRINT_LINE, IMPRINT_BASELINE, IMPRINT_HANDLE_X, IMPRINT_URL_RIGHT,
  NEUTRAL, paletteFor,
} from '../../src/ui/shareCards/scaffold.js';
import {
  TOP_FRIENDS_EDITION, TOP_FRIENDS_GRID, TOP_FRIENDS_CELL, TOP_FRIENDS_COUNTER, TOP_FRIENDS_LIMITS,
  topFriendsLayout, paintTopFriends, renderTopFriendsCard, serialLabel,
} from '../../src/ui/shareCards/topFriends.js';

/* The TOP 8 card (docs/SHARE_CARDS.md §6d). The layout is pure, and the drawing takes a
   recording 2D context, so the whole card is checked here without a canvas and without a DOM:
   every box against the spec numbers, 0 to 8 friends, the ellipsis, the palette fallback, the
   empty state (not offered), and the one colour rule that makes the series a series. */

/* WCAG 2.2 relative luminance, written out here on purpose: the card must be judged by the
   standard, not by the module's own copy of the same maths. */
const luminance = (h) => {
  const n = parseInt(h.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const isHex = (s) => /^#[0-9a-f]{6}$/i.test(String(s));
const loneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/* A recording 2D context. Text width is chars x size x 0.55, where size comes from the font the
   card set — the same rough ratio a condensed display face and a mono label actually have. */
function makeCtx() {
  const state = { fillStyle: '#000000', font: '', textAlign: 'left', textBaseline: 'alphabetic', globalAlpha: 1, letterSpacing: '0px' };
  const stack = [];
  const ops = [];
  const sizeOf = () => parseFloat(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1]) || 16;
  const g = {
    ops, state,
    save() { stack.push({ ...state }); ops.push(['save']); },
    restore() { const prev = stack.pop(); if (prev) Object.assign(state, prev); ops.push(['restore']); },
    beginPath() { ops.push(['beginPath']); },
    moveTo(x, y) { ops.push(['moveTo', x, y]); },
    arc(x, y, r) { ops.push(['arc', x, y, r, state.globalAlpha, state.fillStyle]); },
    fill() { ops.push(['fill']); },
    rect(x, y, w, h) { ops.push(['rect', x, y, w, h]); },
    clip() { ops.push(['clip']); },
    translate(x, y) { ops.push(['translate', x, y]); },
    scale(x, y) { ops.push(['scale', x, y]); },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, state.fillStyle]); },
    fillText(t, x, y) { ops.push(['fillText', String(t), x, y, state.fillStyle, state.textAlign, state.font, state.globalAlpha]); },
    drawImage(img, x, y, w, h) { ops.push(['drawImage', img, x, y, w, h]); },
    measureText(s) {
      const size = sizeOf(), n = Array.from(String(s)).length;
      return { width: n * size * 0.55, actualBoundingBoxAscent: size * 0.72 };
    },
  };
  for (const k of Object.keys(state)) Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  return g;
}

/** Width of `s` in the recording context's own measure, for a recorded font string. */
const drawnWidth = (s, font) => {
  const size = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]) || 16;
  return Array.from(String(s)).length * size * 0.55;
};

const IMG = { width: 800, height: 600 };
const friendsOf = (n, name = (i) => `Friend number ${i + 1}`) =>
  Array.from({ length: n }, (_, i) => ({ name: name(i), username: `friend${i + 1}`, photoSrc: `p${i + 1}.jpg` }));

const THEMES = {
  mono: { card_color: '#111111', text_color: '#f2f2f2', accent_color: '#ffffff' },
  paper: { card_color: '#ffffff', text_color: '#1a1a1a', accent_color: '#b3121b' },
  sunset: { card_color: '#241a14', text_color: '#f7efe6', accent_color: '#ff7a3d' },
  terminal: { card_color: '#08120b', text_color: '#d7ffe4', accent_color: '#39ff88' },
  broken: { card_color: 'not-a-colour', text_color: '', accent_color: 'hotpink' },
};

/* ------------------------------------------------------------- geometry */

test('layout: the edition, grid and counter are the §6d boxes', () => {
  const L = topFriendsLayout(friendsOf(8));
  assert.deepEqual({ ...TOP_FRIENDS_EDITION }, { x: 96, y: 190, w: 888, h: 40 });
  assert.deepEqual({ ...TOP_FRIENDS_GRID }, { x: 96, y: 326, w: 888, h: 1008 });
  assert.deepEqual({ ...TOP_FRIENDS_CELL }, { w: 296, h: 336 });
  assert.deepEqual({ ...TOP_FRIENDS_COUNTER }, { x: 96, y: 1398, w: 888, h: 48 });

  assert.deepEqual(L.edition, { ...TOP_FRIENDS_EDITION });
  assert.deepEqual(L.grid, { ...TOP_FRIENDS_GRID });
  assert.equal(TOP_FRIENDS_CELL.w * 3, TOP_FRIENDS_GRID.w);        // 296 x 3 = 888: no leftover pixel
  assert.equal(TOP_FRIENDS_CELL.h * 3, TOP_FRIENDS_GRID.h);        // 336 x 3 = 1008
  assert.equal(TOP_FRIENDS_GRID.y + TOP_FRIENDS_GRID.h, 1334);     // the grid's last pixel
  assert.equal(TOP_FRIENDS_GRID.x + TOP_FRIENDS_GRID.w, MARGIN_X + COL_W);

  // Every box is inside the content band and off the 60px edge.
  for (const box of [L.edition, L.grid, L.counter]) {
    assert.ok(box.x >= MARGIN_X && box.x + box.w <= MARGIN_X + COL_W, 'leaves the column');
    assert.ok(box.y >= SAFE_TOP && box.y + box.h <= CONTENT_END, 'leaves the content band');
    assert.ok(box.x >= 60 && box.x + box.w <= CARD_W - 60, 'breaks the 60px edge rule');
    assert.ok(box.y + box.h <= SAFE_BOT, 'enters the bottom platform band');
  }
  assert.equal(L.w, CARD_W);
  assert.equal(L.h, CARD_H);
});

test('layout: 0 to 8 friends fill the sheet left to right, top to bottom, with no empty photo box', () => {
  const positions = [[96, 326], [392, 326], [688, 326], [96, 662], [392, 662], [688, 662], [96, 998], [392, 998], [688, 998]];

  for (let n = 0; n <= 8; n++) {
    const L = topFriendsLayout(friendsOf(n));
    assert.equal(L.count, n, `${n} friends`);
    assert.equal(L.total, n);
    assert.equal(L.more, 0);
    assert.equal(L.offered, n > 0);
    assert.equal(L.cells.length, n, `${n} friends drew ${L.cells.length} cells`);
    assert.equal(L.counter.right, '');

    L.cells.forEach((cell, i) => {
      assert.equal(cell.kind, 'friend');
      assert.equal(cell.number, i + 1);                       // ranked 01..08 in the person's own order
      assert.deepEqual([cell.x, cell.y], positions[i]);
      assert.deepEqual([cell.photo.x, cell.photo.y, cell.photo.w, cell.photo.h], [cell.x, cell.y, 296, 296]);
      assert.deepEqual([cell.rank.x, cell.rank.y, cell.rank.w, cell.rank.h], [cell.x, cell.y + 304, 40, 40]);
      assert.deepEqual([cell.name.x, cell.name.y, cell.name.w, cell.name.h], [cell.x + 44, cell.y + 304, 244, 40]);
      assert.ok(cell.photo && cell.rank && cell.name, 'a friend always has all three boxes');
    });

    // Nothing beyond the friends: the unfilled frames are bare paper, not placeholder boxes.
    assert.ok(L.cells.every((c) => c.kind === 'friend'));
    assert.equal(L.cells.filter((c) => c.photo).length, n);
  }
});

test('layout: every cell box is inside its cell, inside the grid, and clear of the bottom band', () => {
  for (let n = 1; n <= 40; n++) {
    const L = topFriendsLayout(friendsOf(n));
    assert.ok(L.cells.length <= TOP_FRIENDS_LIMITS.maxCells, `${n} friends produced ${L.cells.length} cells`);
    for (const cell of L.cells) {
      const across = (b) => b.x >= cell.x && b.x + b.w <= cell.x + cell.w;
      if (cell.photo) {
        assert.ok(across(cell.photo), 'photo leaves its cell across');
        assert.ok(cell.photo.y >= cell.y && cell.photo.y + cell.photo.h <= cell.y + cell.h, 'photo leaves its cell down');
      }
      // §6d declares the caption boxes 40 tall at cy+304, which is 8 more than a 336 cell: the box
      // overlaps the next row by 8px, and the type inside it is cap-centred, so the glyphs stay put.
      for (const b of [cell.rank, cell.name]) {
        if (!b) continue;
        assert.ok(across(b), 'a caption box leaves its cell');
        assert.ok(b.y >= cell.y + 296, 'a caption box sits on the plate');
        assert.ok(b.y + b.h <= cell.y + cell.h + 8, 'a caption box runs past the next row');
      }
      if (cell.mark) assert.ok(across(cell.mark) && cell.mark.y === cell.y, 'the +N mark leaves its cell');

      assert.ok(cell.x >= TOP_FRIENDS_GRID.x && cell.x + cell.w <= TOP_FRIENDS_GRID.x + TOP_FRIENDS_GRID.w, 'cell leaves the grid');
      assert.ok(cell.y >= TOP_FRIENDS_GRID.y && cell.y + cell.h <= TOP_FRIENDS_GRID.y + TOP_FRIENDS_GRID.h, 'cell leaves the grid');
      assert.ok(cell.y + cell.h <= SAFE_BOT, 'a cell enters the bottom band');
      assert.ok(cell.y >= SAFE_TOP, 'a cell enters the top band');

      if (cell.name && cell.rank) assert.ok(cell.name.x >= cell.rank.x + cell.rank.w, 'the name overlaps the rank');
      if (cell.name) assert.ok(cell.name.x + cell.name.w <= cell.x + cell.w, 'the name runs past the cell edge');
    }
  }
});

test('layout: more than eight friends puts +N in the ninth frame and +N MORE in the counter', () => {
  const L = topFriendsLayout(friendsOf(23));
  assert.equal(L.count, 8);
  assert.equal(L.total, 23);
  assert.equal(L.more, 15);
  assert.equal(L.cells.length, 9);

  const more = L.cells[8];
  assert.equal(more.kind, 'more');
  assert.equal(more.index, 8);
  assert.equal(more.more, 15);
  assert.deepEqual([more.x, more.y], [688, 998]);                 // the ninth frame, top-to-bottom
  assert.deepEqual([more.mark.x, more.mark.y, more.mark.w, more.mark.h], [696, 998, 280, 296]);   // 8px inside the frame
  assert.equal(more.photo, null);                                  // the +N holds no photo box
  assert.equal(more.rank, null);
  assert.equal(more.name, null);

  assert.equal(L.counter.left, '08 KEPT CLOSE');
  assert.equal(L.counter.right, '+15 MORE');

  // Nine is the ceiling whatever the list length.
  for (const n of [9, 10, 40, 400]) assert.equal(topFriendsLayout(friendsOf(n)).cells.length, 9);
});

test('layout: the counter counts what is kept, in the spec’s two-digit form', () => {
  assert.equal(topFriendsLayout(friendsOf(1)).counter.left, '01 KEPT CLOSE');
  assert.equal(topFriendsLayout(friendsOf(3)).counter.left, '03 KEPT CLOSE');
  assert.equal(topFriendsLayout(friendsOf(8)).counter.left, '08 KEPT CLOSE');
  assert.equal(topFriendsLayout(friendsOf(8)).counter.right, '');
  assert.equal(topFriendsLayout(friendsOf(9)).counter.right, '+1 MORE');
  assert.deepEqual([topFriendsLayout([]).counter.left, topFriendsLayout([]).counter.right], ['00 KEPT CLOSE', '']);
});

/* --------------------------------------------------------------- drawing */

test('plates: every friend photo is a 296 cover crop in its frame, clipped, with no ring', () => {
  const g = makeCtx();
  const L = paintTopFriends(g, { owner: { username: 'dalin' }, theme: THEMES.mono, friends: friendsOf(8), images: Array(8).fill(IMG) });

  const draws = g.ops.filter((o) => o[0] === 'drawImage');
  assert.equal(draws.length, 8);
  draws.forEach((d, i) => {
    const photo = L.cells[i].photo;
    assert.ok(d[2] <= photo.x, 'the plate does not reach its cell’s left edge');
    assert.ok(d[4] >= 296 && d[5] >= 296, 'a cover crop is never smaller than its frame');
    assert.ok(d[2] + d[4] >= photo.x + photo.w, 'the crop does not cover the frame');
  });
  // Each plate is clipped to its own frame: no bleed outside the cell, so no ring is needed.
  const clips = g.ops.filter((o) => o[0] === 'rect');
  assert.equal(clips.length, 8);
  clips.forEach((r, i) => assert.deepEqual(r.slice(1, 5), [L.cells[i].photo.x, L.cells[i].photo.y, 296, 296]));

  // A friend without a plate prints bare paper: no invented placeholder, no initial.
  const bare = makeCtx();
  paintTopFriends(bare, { theme: THEMES.mono, friends: friendsOf(3), images: [null, null, null] });
  assert.equal(bare.ops.filter((o) => o[0] === 'drawImage').length, 0);
});

test('names: uppercase L2 in the ink, ellipsized inside 244, never cut mid-glyph', () => {
  const long = 'Bartholomew Featherstone-Willoughby';
  const g = makeCtx();
  const L = paintTopFriends(g, {
    owner: { username: 'dalin' },
    theme: THEMES.mono,
    friends: [{ name: long }, ...friendsOf(7, (i) => `Zoë 🎧🎧🎧🎧🎧🎧 #${i}`)] ,
    images: Array(8).fill(IMG),
  });

  // The names are the only L2 lines set flush left: the serial and the URL are right-aligned, the
  // rank and the counter are N1 and L1.
  const nameOps = g.ops.filter((o) => o[0] === 'fillText' && /500 24px/.test(o[6]) && o[5] === 'left');
  assert.equal(nameOps.length, 8);

  for (const op of nameOps) {
    const [, text, , , colour, align, font] = op;
    assert.equal(align, 'left');
    assert.equal(colour, paletteFor(THEMES.mono).ink);
    assert.match(font, /500 24px/);
    assert.equal(text, text.toUpperCase(), 'the name is set in caps');
    assert.ok(drawnWidth(text, font) <= 244, `${text} is ${drawnWidth(text, font)} wide inside 244`);
    assert.ok(!loneSurrogate.test(text), `split a character: ${text}`);
    assert.ok(op[3] <= TOP_FRIENDS_GRID.y + TOP_FRIENDS_GRID.h, 'a name baseline runs past the grid');
  }

  const first = nameOps.find((op) => op[1].startsWith('BARTHOLOMEW'));
  assert.ok(first, 'the long name was not drawn');
  assert.ok(first[1].endsWith('…'), `${first[1]} is not ellipsized`);
  assert.ok(first[1].startsWith('BARTHOLOMEW'), 'the whole name was dropped instead of shortened');

  // Every cell's name box is 244 wide, and the drawn text fits it for one friend and for eight.
  for (const n of [1, 4, 8]) {
    const h = makeCtx();
    paintTopFriends(h, { theme: THEMES.mono, friends: friendsOf(n, () => long), images: Array(n).fill(IMG) });
    for (const op of h.ops.filter((o) => o[0] === 'fillText')) {
      if (!op[1].startsWith('BARTHOLOMEW')) continue;
      assert.ok(drawnWidth(op[1], op[6]) <= 244);
    }
  }
});

test('ranks: 01-08 in N1 INK2, on paper in the caption gutter', () => {
  const g = makeCtx();
  const p = paletteFor(THEMES.sunset);
  const L = paintTopFriends(g, { owner: { username: 'dalin' }, theme: THEMES.sunset, friends: friendsOf(8), images: Array(8).fill(IMG) });

  const ranks = g.ops.filter((o) => o[0] === 'fillText' && /^0[1-8]$/.test(o[1]));
  assert.equal(ranks.length, 8);
  ranks.forEach((op, i) => {
    const box = L.cells[i].rank;
    assert.equal(op[2], box.x);                                         // flush on the cell's left edge
    assert.ok(op[3] > box.y && op[3] <= box.y + box.h, `rank ${op[1]} baseline ${op[3]} leaves its box`);
    assert.ok(op[3] <= L.cells[i].y + L.cells[i].h - 8, `rank ${op[1]} crosses into the next row`);
    assert.equal(op[4], p.label);                                       // INK2
    assert.match(op[6], /32px/);
    assert.match(op[6], /Ubuntu Sans Mono/);

    // The name sits on the rank's baseline: one caption line, two registers.
    const name = g.ops.find((o) => o[0] === 'fillText' && o[2] === L.cells[i].name.x && o[3] === op[3]);
    assert.ok(name, 'the name is missing from the caption line');
    assert.equal(name[3], op[3]);
  });
  // The rank never sits on the photograph: its box starts 8px below the plate's bottom edge.
  for (const cell of L.cells) assert.ok(cell.rank.y >= cell.photo.y + cell.photo.h);
});

test('edition: TOP 8 in INK2 on the left, the sheet number in INK3 on the right', () => {
  const g = makeCtx();
  const p = paletteFor(THEMES.paper);
  paintTopFriends(g, { owner: { username: 'dalin', serial: 37 }, theme: THEMES.paper, friends: friendsOf(8), images: Array(8).fill(IMG) });

  const texts = g.ops.filter((o) => o[0] === 'fillText');
  const type = texts.find((o) => o[1] === 'TOP 8');
  assert.ok(type, 'the card type is missing');
  assert.equal(type[2], 96);
  assert.equal(type[5], 'left');
  assert.equal(type[4], p.label);
  assert.ok(type[3] > 190 && type[3] < 190 + 40 + 20, 'the edition line leaves its 40px row');

  const serial = texts.find((o) => o[1] === 'NO. 0037');
  assert.ok(serial, 'the sheet number is missing');
  assert.equal(serial[2], 984);
  assert.equal(serial[5], 'right');
  assert.equal(serial[4], p.mute);
  assert.ok(Math.abs(serial[3] - 221) <= 6, `serial baseline ${serial[3]} is off the edition row`);

  assert.equal(serialLabel({ serial: 37 }), 'NO. 0037');
  assert.equal(serialLabel({ serial: '0012' }), 'NO. 0012');
  // Without a serial the handle prints a stable number of its own, never a shared placeholder.
  const mine = serialLabel({ username: 'dalin' });
  assert.match(mine, /^NO\. \d{4}$/);
  assert.equal(serialLabel({ username: 'dalin' }), mine);
  assert.notEqual(serialLabel({ username: 'someone-else' }), mine);
  assert.match(serialLabel({}), /^NO\. \d{4}$/);
});

test('counter: what was kept on the left, what was not on the right', () => {
  const g = makeCtx();
  const p = paletteFor(THEMES.mono);
  paintTopFriends(g, { owner: { username: 'dalin' }, theme: THEMES.mono, friends: friendsOf(23), images: Array(8).fill(IMG) });

  const kept = g.ops.find((o) => o[0] === 'fillText' && o[1] === '08 KEPT CLOSE');
  const more = g.ops.find((o) => o[0] === 'fillText' && o[1] === '+15 MORE');
  assert.ok(kept && more, 'the counter is missing');
  assert.deepEqual([kept[2], kept[5], kept[4]], [96, 'left', p.mute]);
  assert.deepEqual([more[2], more[5], more[4]], [984, 'right', p.mute]);
  assert.ok(kept[3] > 1398 && kept[3] <= 1398 + 48, 'the counter baseline leaves its 48px row');
  assert.ok(kept[3] < SAFE_BOT && kept[3] < CONTENT_END);

  // With eight or fewer there is nothing more to count, and no "+0 MORE" is printed.
  const eight = makeCtx();
  paintTopFriends(eight, { theme: THEMES.mono, friends: friendsOf(8), images: Array(8).fill(IMG) });
  assert.ok(!eight.ops.some((o) => o[0] === 'fillText' && /MORE/.test(o[1])));
});

test('imprint: the §2 geometry, drawn from the scaffold, at the spec position', () => {
  const g = makeCtx();
  const p = paletteFor(THEMES.terminal);
  paintTopFriends(g, { owner: { username: 'dalin', serial: 37 }, theme: THEMES.terminal, friends: friendsOf(8), url: 'https://app.fiiyou.online/dalin', images: Array(8).fill(IMG) });

  const rects = g.ops.filter((o) => o[0] === 'fillRect');
  const marks = rects.filter((r) => r[1] === IMPRINT_TICK.x || r[1] === IMPRINT_RULE.x || r[1] === IMPRINT_HAIRLINE.x);
  const imprint = marks.map((r) => r.slice(1, 5));
  assert.deepEqual(imprint, [
    [IMPRINT_TICK.x, IMPRINT_TICK.y, IMPRINT_TICK.w, IMPRINT_TICK.h],
    [IMPRINT_RULE.x, IMPRINT_RULE.y, IMPRINT_RULE.w, IMPRINT_RULE.h],
    [IMPRINT_HAIRLINE.x, IMPRINT_HAIRLINE.y, IMPRINT_HAIRLINE.w, IMPRINT_HAIRLINE.h],
  ]);
  assert.deepEqual(imprint[1], [96, 1630, 888, 6]);
  assert.deepEqual(imprint[2], [96, 1640, 888, 2]);
  assert.equal(marks[0][5], p.accent);
  assert.equal(marks[1][5], p.accent);
  assert.equal(marks[2][5], p.label);

  const handle = g.ops.find((o) => o[0] === 'fillText' && o[1] === '@dalin');
  const url = g.ops.find((o) => o[0] === 'fillText' && o[1] === 'app.fiiyou.online/dalin');
  assert.ok(handle && url, 'the Imprint text is missing');
  assert.deepEqual([handle[2], handle[3], handle[5], handle[4]], [IMPRINT_HANDLE_X, IMPRINT_BASELINE, 'left', p.label]);
  assert.deepEqual([url[2], url[3], url[5], url[4]], [IMPRINT_URL_RIGHT, IMPRINT_BASELINE, 'right', p.mute]);
  assert.equal(IMPRINT_LINE.y + IMPRINT_LINE.h, 1712);

  // The Imprint is byte-identical on every card: the scaffold owns those numbers, not this file.
  const bare = makeCtx();
  paintTopFriends(bare, { theme: THEMES.paper, friends: friendsOf(1), images: [IMG] });
  const again = bare.ops.filter((o) => o[0] === 'fillRect').filter((r) => r[2] >= IMPRINT_TICK.y && r[4] > 0);
  assert.deepEqual(again.slice(-3).map((r) => r.slice(1, 5)), imprint);
});

/* ---------------------------------------------------------------- colour */

test('colour: the accent appears in exactly one place — the Imprint', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    const p = paletteFor(theme);
    const g = makeCtx();
    paintTopFriends(g, { owner: { username: 'dalin' }, theme, friends: friendsOf(23), images: Array(8).fill(IMG) });

    const colourOf = (o) => (o[0] === 'fillRect' ? o[5] : o[4]);
    const accentOps = g.ops.filter((o) => (o[0] === 'fillRect' || o[0] === 'fillText') && colourOf(o) === p.accent);
    const markRects = accentOps.filter((o) => o[0] === 'fillRect');
    for (const op of markRects) {
      const [, x, y, w, h] = op;
      const isTick = x === 96 && y === 1600 && w === 6 && h === 30;
      const isRule = x === 96 && y === 1630 && w === 888 && h === 6;
      assert.ok(isTick || isRule, `${name}: the accent is printed outside the Imprint at ${x},${y}`);
    }
    assert.equal(markRects.length, 2, `${name}: the Imprint is not in the accent`);
    if (![p.ink, p.label, p.mute].includes(p.accent)) {
      assert.ok(!accentOps.some((o) => o[0] === 'fillText'), `${name}: the accent is used as type`);
    }
  }
});

test('colour: a broken theme falls back to §4.1’s defaults and still prints a legible sheet', () => {
  for (const theme of [THEMES.broken, {}, { card_color: '#7f7f7f', text_color: '#808080', accent_color: '#7e7e7e' }]) {
    const p = paletteFor(theme);
    assert.ok(isHex(p.paper) && isHex(p.ink) && isHex(p.accent));
    assert.ok(contrast(p.ink, p.paper) >= 4.5, `${p.ink} on ${p.paper}`);
    assert.ok(contrast(p.accent, p.paper) >= 3);

    const g = makeCtx();
    paintTopFriends(g, { theme, friends: friendsOf(8), images: Array(8) });
    const sheet = g.ops.find((o) => o[0] === 'fillRect');
    assert.deepEqual(sheet.slice(1, 5), [0, 0, 1080, 1920]);
    assert.equal(sheet[5], p.paper);                       // the paper is the theme's, or the fallback's

    const palette = new Set(Object.values(p));
    for (const op of g.ops) {
      if (op[0] === 'fillText') assert.ok(palette.has(op[4]), `literal text colour: ${op[4]}`);
      if (op[0] === 'fillRect' && op[2] !== 0) assert.ok(palette.has(op[5]), `literal fill colour: ${op[5]}`);
    }
    // The fallback pair is the neutral pair the codebase already names, never an invention.
    assert.ok(contrast(NEUTRAL.paper, NEUTRAL.ink) >= 16);
  }
  assert.deepEqual(paletteFor(THEMES.broken), paletteFor({}));
});

test('colour: no alpha text, no gradient, no shadow in the drawing', () => {
  const g = makeCtx();
  paintTopFriends(g, { theme: THEMES.sunset, friends: friendsOf(23), images: Array(8).fill(IMG) });
  for (const op of g.ops.filter((o) => o[0] === 'fillText')) assert.equal(op[7], 1, `alpha text: ${op[1]}`);
  // The screen is the only thing that draws at anything other than full alpha, and it is not text.
  const alphas = new Set(g.ops.filter((o) => o[0] === 'arc').map((o) => o[4]));
  assert.deepEqual([...alphas], [0.045]);
});

/* ------------------------------------------------------------- empty state */

test('empty: fewer than one friend is not offered — no sheet, no empty frames', async () => {
  for (const friends of [[], undefined, null, 'nope']) {
    const L = topFriendsLayout(friends);
    assert.equal(L.offered, false);
    assert.equal(L.count, 0);
    assert.deepEqual(L.cells, []);                          // no placeholder photo box anywhere
    assert.equal(L.counter.right, '');

    const g = makeCtx();
    paintTopFriends(g, { theme: THEMES.mono, friends });
    assert.equal(g.ops.length, 0, 'an unoffered card drew something');

    assert.equal(await renderTopFriendsCard({ friends }), null);   // §6d: the card is not offered
  }
});

/* -------------------------------------------------------------- the source */

test('source: no gradient, blur, shadow, randomness or second face in the card module', () => {
  const src = readFileSync(new URL('../../src/ui/shareCards/topFriends.js', import.meta.url), 'utf8');
  for (const banned of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'shadowBlur', 'ctx.filter', 'Math.random', 'rgba(', 'rotate(']) {
    assert.ok(!src.includes(banned), `topFriends.js contains ${banned}`);
  }
  const imports = [...src.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(imports, ['./scaffold.js'], 'the card may import nothing but the scaffold');
  assert.ok(!/from\s+'react/.test(src));
  assert.ok(!src.includes("'#"), 'a colour literal crept into the card: the palette comes from the scaffold');
});
