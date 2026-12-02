import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CARD_W, CARD_H, SAFE_TOP, SAFE_BOT, MARGIN_X, COL_W, CONTENT_END,
  TYPE_SCALE, paletteFor,
} from '../../src/ui/shareCards/scaffold.js';
import {
  LEDGER_SLOTS, ledgerLayout, planLedger, paintLedger, statsLine, editionSerial,
} from '../../src/ui/shareCards/ledger.js';

/* The FULL PROFILE ledger (docs/SHARE_CARDS.md §6e): one sheet, four slots, and
   the arithmetic that stops it ever growing. No canvas and no DOM: the layout is
   pure, and paintLedger() takes a recording 2D context, so every claim below is
   checked against the operations it actually emitted.

   The stub measurer is the one the brief fixes: a glyph is chars * size * 0.55. */

const ROW_TOP = 722;          // §6e slot1
const FRIENDS_Y = 1394;       // §6e friends strip
const IMPRINT_TICK = { x: 96, y: 1600, w: 6, h: 30 };
const IMPRINT_RULE = { x: 96, y: 1630, w: 888, h: 6 };
const IMPRINT_HAIRLINE = { x: 96, y: 1640, w: 888, h: 2 };
const IMPRINT_BASELINE = 1704;

/* A recording 2D context that follows translate/scale, so a fillText inside the
   condensed display transform is recorded where it is actually painted. */
function makeCtx() {
  const state = {
    fillStyle: '#000000', font: '500 10px sans-serif', textAlign: 'left',
    textBaseline: 'alphabetic', globalAlpha: 1, letterSpacing: '0px',
  };
  const ops = [];
  const stack = [];
  const t = { x: 0, y: 0, sx: 1, sy: 1 };
  let last = null;

  const sizeOf = () => parseFloat(/(\d+(?:\.\d+)?)px/.exec(state.font)?.[1]) || 10;
  const widthOf = (s) => Array.from(String(s)).length * sizeOf() * 0.55;

  const g = {
    ops, state,
    save() { stack.push({ ...t }); ops.push(['save']); },
    restore() { const p = stack.pop(); if (p) Object.assign(t, p); ops.push(['restore']); },
    translate(x, y) { t.x += x; t.y += y; },
    scale(sx, sy) { t.sx *= sx; t.sy *= sy; },
    beginPath() { last = null; ops.push(['beginPath']); },
    moveTo() {},
    arc(x, y, r) { last = { x: x - r, y: y - r, w: r * 2, h: r * 2 }; ops.push(['arc', x, y, r, state.globalAlpha, state.fillStyle]); },
    rect(x, y, w, h) { last = { x, y, w, h }; ops.push(['rect', x, y, w, h]); },
    clip() { ops.push(['clip', last]); },
    fill() { ops.push(['fill']); },
    fillRect(x, y, w, h) { ops.push(['fillRect', x, y, w, h, state.fillStyle]); },
    drawImage(img, x, y, w, h) { ops.push(['drawImage', x, y, w, h]); },
    fillText(s, x, y) {
      ops.push(['fillText', String(s), x + t.x, y + t.y, state.fillStyle, state.textAlign, sizeOf(), widthOf(s) * t.sx]);
    },
    measureText(s) { return { width: widthOf(s) }; },
  };
  for (const k of Object.keys(state)) Object.defineProperty(g, k, { get: () => state[k], set: (v) => { state[k] = v; } });
  return g;
}

const THEMES = {
  mono: { card_color: '#111111', text_color: '#f2f2f2', accent_color: '#ffffff' },
  paper: { card_color: '#ffffff', text_color: '#1a1a1a', accent_color: '#b3121b' },
  sunset: { card_color: '#241a14', text_color: '#f7efe6', accent_color: '#ff7a3d' },
  terminal: { card_color: '#08120b', text_color: '#d7ffe4', accent_color: '#39ff88' },
  hostile: { card_color: '#7f7f7f', text_color: '#808080', accent_color: '#7e7e7e' },
};

const PROFILE = { username: 'dalin', display_name: 'Dalin Suresh', friends: 23, views: 1200 };
const AVATAR = { width: 600, height: 600 };
const FRIEND = { width: 600, height: 600 };

const section = (title, kind, lines) => ({ title, kind, lines });

const SECTIONS = [
  section('Guestbook', 'guestbook', ['“Still think about that night at the pier.”', '— maya']),
  section('Links', 'links', ['dalin.dev', 'instagram.com/dalin']),
  section('Top friends', 'top_friends', ['Maya, Anu and Ravi']),
  section('Interests', 'interests', ['cyanotype', 'field recordings']),
  section('Photos', 'gallery', ['12 photos']),
  section('About me', 'about', ['Designer in Kochi, printing things by hand since 2019.']),
];

const draw = (opts = {}) => {
  const g = makeCtx();
  const layout = paintLedger(g, { profile: PROFILE, sections: SECTIONS, palette: paletteFor(THEMES.terminal), avatar: AVATAR, faces: [FRIEND, FRIEND], ...opts });
  return { g, layout, ops: g.ops };
};

const texts = (ops) => ops.filter((o) => o[0] === 'fillText');
const rects = (ops) => ops.filter((o) => o[0] === 'fillRect');
const sheetRect = (ops) => ops.find((o) => o[0] === 'fillRect' && o[4] === CARD_H);
/** The colour an op was drawn in: fillRect carries it at 5, fillText at 4. */
const colourOf = (op) => (op[0] === 'fillRect' ? op[5] : op[4]);
/** Every filled rect except the sheet itself. */
const marks = (ops) => rects(ops).filter((o) => o !== sheetRect(ops));
const boxOf = (b) => `${b.x},${b.y},${b.w},${b.h}`;

/* ------------------------------------------------------------- the layout */

test('layout: the §6e box table, to the pixel', () => {
  const L = ledgerLayout();
  assert.deepEqual([L.w, L.h], [CARD_W, CARD_H]);
  const table = {
    edition: [96, 190, 888, 40],
    portrait: [96, 262, 220, 220],
    name: [344, 262, 640, 120],
    handle: [344, 394, 640, 40],
    stats: [344, 442, 640, 40],
    about: [96, 530, 888, 144],
    friends: [96, 1394, 888, 56],
  };
  for (const [name, [x, y, w, h]] of Object.entries(table)) {
    assert.equal(boxOf(L[name]), `${x},${y},${w},${h}`, name);
  }
  assert.deepEqual(L.slots.map(boxOf), ['96,722,888,144', '96,890,888,144', '96,1058,888,144', '96,1226,888,144']);
});

test('layout: exactly four slots, and the budget sums to 1260 inside the 1314 band', () => {
  const L = ledgerLayout();
  assert.equal(LEDGER_SLOTS, 4);
  assert.equal(L.slots.length, 4);
  assert.equal(L.contentTop, SAFE_TOP);
  assert.equal(L.contentEnd, 1450);
  assert.equal(L.contentHeight, 1260);                       // §6e's own sum
  assert.ok(L.contentHeight <= CONTENT_END - SAFE_TOP);      // 1260 <= 1314
  assert.equal(L.contentEnd, FRIENDS_Y + L.friends.h);

  // The spec's arithmetic, recomputed from the boxes rather than copied from it.
  const sum = 40 + 32 + 220 + 48 + 144 + 48 + (4 * 144 + 3 * 24) + 24 + 56;
  assert.equal(sum, 1260);
  for (let i = 1; i < L.slots.length; i++) assert.equal(L.slots[i].y - L.slots[i - 1].y, 168);   // 144 + 24
});

test('layout: no about collapses the box and moves the ledger up 192, never below the band', () => {
  const L = ledgerLayout({ hasAbout: false });
  assert.equal(L.about.h, 0);
  assert.deepEqual(L.slots.map((s) => s.y), [530, 698, 866, 1034]);
  assert.equal(L.friends.y, 1202);
  assert.equal(L.contentEnd, 1258);
  assert.equal(L.contentHeight, 1068);                       // 1260 - (144 + 48)
  assert.ok(L.contentEnd <= CONTENT_END);
  for (const slot of L.slots) assert.equal(slot.h, 144);      // the four slots still exist, at full height
});

test('layout: every box is on the margin, inside the band and 60px off the edge', () => {
  for (const hasAbout of [true, false]) {
    const L = ledgerLayout({ hasAbout });
    const boxes = [L.edition, L.portrait, L.name, L.handle, L.stats, L.about, ...L.slots, L.friends];
    for (const b of boxes) {
      assert.ok(b.x >= 60 && b.x + b.w <= CARD_W - 60, `edge rule: ${boxOf(b)}`);
      assert.ok(b.x >= MARGIN_X - 0 && b.x + b.w <= MARGIN_X + COL_W, `column: ${boxOf(b)}`);
      assert.ok(b.y >= 0 && b.y + b.h <= CONTENT_END, `content band: ${boxOf(b)}`);
    }
    // No two type boxes overlap, in either state.
    const type = [L.edition, L.name, L.handle, L.stats, L.about, ...L.slots, L.friends].filter((b) => b.h > 0);
    for (let i = 0; i < type.length; i++) {
      for (let j = i + 1; j < type.length; j++) {
        const a = type[i], b = type[j];
        const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        assert.ok(!hit, `type boxes overlap: ${boxOf(a)} / ${boxOf(b)}`);
      }
    }
  }
});

/* --------------------------------------------------------------- the rows */

test('plan: four rows whatever the page holds; the fifth section is dropped', () => {
  for (const n of [0, 2, 4, 9]) {
    const plan = planLedger(SECTIONS.slice(0, n));
    assert.equal(plan.rows.length, 4, `${n} sections`);
  }
  assert.deepEqual(planLedger(SECTIONS.slice(0, 2)).rows.map((r) => r.label), ['Guestbook', 'Links', '', '']);
  assert.deepEqual(planLedger(SECTIONS).rows.map((r) => r.label), ['Guestbook', 'Links', 'Top friends', 'Interests']);
  assert.deepEqual(planLedger(SECTIONS).rows[0].lines, ['“Still think about that night at the pier.”', '— maya']);

  const nine = Array.from({ length: 9 }, (_, i) => section(`Card ${i + 1}`, 'text', [`line ${i + 1}`]));
  assert.deepEqual(planLedger([section('Links', 'links', ['a.dev', 'b.dev', 'c.dev'])]).rows[0].lines, ['a.dev', 'b.dev', 'c.dev']);
  assert.deepEqual(planLedger(nine).rows.map((r) => r.label), ['Card 1', 'Card 2', 'Card 3', 'Card 4']);
  assert.equal(planLedger([]).rows.length, 4);
  assert.equal(planLedger(undefined).rows.length, 4);
});

test('plan: the about card fills the bio box and does not take a slot', () => {
  const plan = planLedger(SECTIONS);
  assert.equal(plan.about, 'Designer in Kochi, printing things by hand since 2019.');
  assert.ok(!plan.rows.some((r) => r.kind === 'about'));
  assert.equal(plan.rows.length, 4);                         // still four, not three

  const noAbout = planLedger(SECTIONS.filter((s) => s.kind !== 'about'));
  assert.equal(noAbout.about, '');
  assert.equal(ledgerLayout({ hasAbout: !!noAbout.about }).about.h, 0);
});

/* ------------------------------------------------------------- the paint */

test('paint: four slots are laid out with 0, 2, 4 or 9 sections, and never more', () => {
  const labels = (n) => planLedger(SECTIONS.slice(0, n)).rows.filter((r) => r.label).map((r) => r.label.toUpperCase());
  for (const n of [0, 2, 4, 9]) {
    const sections = SECTIONS.slice(0, n);
    const { g, layout } = draw({ sections });
    const L = ledgerLayout({ hasAbout: !!planLedger(sections).about });
    const rowsDrawn = texts(g.ops).filter(([, , , y]) => y >= L.slots[0].y && y < L.friends.y);

    assert.equal(layout.slots.length, 4);
    const expected = n === 0 ? [] : n === 2 ? ['GUESTBOOK', 'LINKS'] : ['GUESTBOOK', 'LINKS', 'TOP FRIENDS', 'INTERESTS'];
    assert.deepEqual(rowsDrawn.map((o) => o[1]).filter((s) => /^[A-Z ]+$/.test(s)), expected, `${n} sections`);

    // Every drawn row sits inside its own slot box.
    for (const op of rowsDrawn) {
      const slot = L.slots.find((s) => op[3] >= s.y && op[3] < s.y + s.h);
      assert.ok(slot, `row outside every slot: ${op[1]} at ${op[3]}`);
    }
    assert.equal(ledgerLayout().slots.length, 4);
  }
  // Nine sections print four labels, not nine.
  const { g } = draw({ sections: Array.from({ length: 9 }, (_, i) => section(`Card ${i + 1}`, 'text', [`line ${i + 1}`])) });
  const cardTexts = texts(g.ops).map((o) => o[1]).filter((s) => /^CARD \d$/.test(s));
  assert.equal(cardTexts.length, 4);
  assert.ok(!texts(g.ops).some((o) => o[1] === 'CARD 5'));
});

test('paint: long lines ellipsize and never leave the column', () => {
  const long = {
    ...PROFILE,
    display_name: 'Dalin Suresh Krishnan Nair of the Kochi Print Club',
  };
  const sections = [
    section('A card title that is far too long to print in a ledger row, honestly', 'text', ['x'.repeat(200)]),
    section('Guestbook', 'guestbook', ['“'.concat('a very long message '.repeat(20), '”'), '— maya']),
    section('Links', 'links', ['https://example.com/'.concat('a'.repeat(120))]),
    section('Interests', 'interests', ['one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen']),
  ];
  const { g, layout } = draw({ profile: long, sections });
  const L = ledgerLayout({ hasAbout: false });
  assert.equal(layout.contentHeight, 1068);

  for (const op of texts(g.ops)) {
    const [, text, x, y, , align, size, w] = op;
    if (align === 'right') {
      assert.ok(x <= MARGIN_X + COL_W && x - w >= MARGIN_X, `right-aligned line leaves the column: ${text}`);
    } else {
      assert.ok(x >= MARGIN_X && x + w <= MARGIN_X + COL_W + 0.01, `line leaves the column: ${text} (${x}+${w})`);
    }
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(text), `split surrogate: ${text}`);
    assert.ok(size >= 24, `type below the spec's smallest size: ${size}`);
  }

  // The name shrank on the ladder and is ellipsized at 64, still inside its box.
  const name = texts(g.ops).find((o) => o[6] === 64 && o[4] && o[1].startsWith('Dalin'));
  assert.ok(name, 'the name was dropped');
  assert.ok(name[7] <= L.name.w, `the name overflows its box: ${name[7]} > ${L.name.w}`);
  assert.ok(name[6] === 64, `the name should sit at the ladder's floor: ${name[6]}px`);
  assert.ok(name[1].endsWith('…'));

  // Each slot's last content line is ellipsized, never clipped.
  const rowText = (i) => texts(g.ops).filter((o) => o[3] >= L.slots[i].y && o[3] < L.slots[i].y + L.slots[i].h);
  for (let i = 0; i < 4; i++) {
    const body = rowText(i).filter((o) => /[a-z]/.test(o[1]) && !o[1].endsWith('“'));
    for (const line of body) assert.ok(line[7] <= L.slots[i].w, `slot ${i + 1} line too wide: ${line[1]}`);
    if (i === 0) assert.ok(body[body.length - 1][1].endsWith('…'), 'the truncated row does not end in an ellipsis');
  }
});

test('paint: the Imprint is at §2, and the accent is nowhere else', () => {
  const p = paletteFor(THEMES.terminal);
  assert.notEqual(p.accent, p.label);                        // this theme keeps its own accent
  const { ops } = draw({ palette: p });

  const drawn = marks(ops);
  assert.deepEqual(drawn.slice(-3).map((r) => r.slice(1, 5)), [
    [IMPRINT_TICK.x, IMPRINT_TICK.y, IMPRINT_TICK.w, IMPRINT_TICK.h],
    [IMPRINT_RULE.x, IMPRINT_RULE.y, IMPRINT_RULE.w, IMPRINT_RULE.h],
    [IMPRINT_HAIRLINE.x, IMPRINT_HAIRLINE.y, IMPRINT_HAIRLINE.w, IMPRINT_HAIRLINE.h],
  ]);
  assert.equal(drawn[drawn.length - 3][5], p.accent);
  assert.equal(drawn[drawn.length - 2][5], p.accent);
  assert.equal(drawn[drawn.length - 1][5], p.label);

  // Exactly two operations on the sheet carry the accent: the tick and the rule.
  const accented = ops.filter((o) => (o[0] === 'fillRect' || o[0] === 'fillText') && colourOf(o) === p.accent);
  assert.equal(accented.length, 2, `the accent is used ${accented.length} times`);
  assert.deepEqual(accented.map((o) => o.slice(1, 5)), [[96, 1600, 6, 30], [96, 1630, 888, 6]]);

  const imprint = texts(ops).filter((o) => o[3] === IMPRINT_BASELINE);
  assert.deepEqual(imprint.map((o) => [o[1], o[2], o[5]]), [
    ['@dalin', 96, 'left'],
    ['app.fiiyou.online/dalin', 984, 'right'],
  ]);

  // Every colour on the sheet is one of the palette's five.
  const allowed = new Set(Object.values(p));
  for (const op of ops) {
    if (op[0] === 'fillRect' || op[0] === 'fillText') assert.ok(allowed.has(colourOf(op)), `literal colour on the sheet: ${colourOf(op)}`);
  }
});

test('palette: the defaults, and a dropped accent prints the mark in INK2', () => {
  const dflt = paletteFor({});
  const first = draw({ palette: dflt });
  assert.equal(sheetRect(first.ops)[5], dflt.paper);         // §4.1: #111111 paper
  assert.equal(dflt.paper, '#111111');
  assert.equal(dflt.ink, '#f2f2f2');

  // §4.4 stage 2: no usable accent -> paletteFor collapses it onto the label and
  // the Imprint's mark is drawn in INK2, with no second colour anywhere.
  const dropped = { ...paletteFor(THEMES.mono), accent: paletteFor(THEMES.mono).label };
  const { ops } = draw({ palette: dropped });
  const drawn = marks(ops);
  assert.equal(drawn[drawn.length - 3][5], dropped.label);
  assert.equal(drawn[drawn.length - 2][5], dropped.label);
  const allowed = new Set(Object.values(dropped));
  for (const op of ops) if (op[0] === 'fillRect' || op[0] === 'fillText') assert.ok(allowed.has(colourOf(op)), `stray colour: ${colourOf(op)}`);

  // A hostile theme still prints: the palette hands back readable inks.
  const hostile = paletteFor(THEMES.hostile);
  const h = draw({ palette: hostile });
  assert.equal(sheetRect(h.ops)[5], hostile.paper);
  for (const op of texts(h.ops)) assert.ok(op[1].length > 0);
});

test('paint: nothing printed enters a platform band or the 60px edge', () => {
  for (const theme of [THEMES.mono, THEMES.paper, THEMES.hostile]) {
    const { ops, layout } = draw({ palette: paletteFor(theme) });
    for (const op of texts(ops)) {
      const [, text, x, y, , , size] = op;
      assert.ok(y >= SAFE_TOP, `type in the top band: ${text}`);
      assert.ok(y + size * 0.22 <= SAFE_BOT, `type in the bottom band: ${text}`);
      assert.ok(y <= IMPRINT_BASELINE, `type below the Imprint: ${text}`);
    }
    for (const op of rects(ops)) {
      if (op[5] === sheetRect(ops)[5] && op[4] === CARD_H) continue;   // the sheet itself
      assert.ok(op[2] >= SAFE_TOP && op[2] + op[4] <= 1712, `a mark in a band: ${op.slice(1, 5)}`);
    }
    // The photo and the discs are clipped to boxes inside the safe area: the
    // portrait never bleeds (the photo may, on the cards that have a plate).
    for (const op of ops.filter((o) => o[0] === 'clip' && o[1])) {
      const b = op[1];
      assert.ok(b.x >= 60 && b.x + b.w <= CARD_W - 60, `a plate breaks the edge rule: ${boxOf(b)}`);
      assert.ok(b.y >= SAFE_TOP && b.y + b.h <= SAFE_BOT, `a plate enters a platform band: ${boxOf(b)}`);
    }
    assert.ok(layout.contentEnd < 1600);                     // the clear gutter above the Imprint stays empty
  }
});

test('stats and serial: one line each, and the same person always prints the same card', () => {
  assert.equal(statsLine({ friends: 23, views: 1200 }), '23 FRIENDS · 1.2K VIEWS');
  assert.equal(statsLine({ friends: 1 }), '1 FRIEND');
  assert.equal(statsLine({}), '');
  assert.equal(statsLine(undefined), '');

  assert.equal(editionSerial({ serial: 37 }), 'NO. 0037');
  assert.match(editionSerial({ username: 'dalin' }), /^NO\. \d{4}$/);
  assert.equal(editionSerial({ username: 'dalin' }), editionSerial({ username: 'dalin' }));
  assert.notEqual(editionSerial({ username: 'dalin' }), editionSerial({ username: 'maya' }));
});

test('banned list: no gradient, blur, shadow, randomness or alpha text in the card', () => {
  const src = readFileSync(new URL('../../src/ui/shareCards/ledger.js', import.meta.url), 'utf8');
  for (const banned of ['createLinearGradient', 'createRadialGradient', 'createConicGradient', 'shadowBlur', 'ctx.filter', 'Math.random', 'rgba(']) {
    assert.ok(!src.includes(banned), `ledger.js contains ${banned}`);
  }
  assert.ok(!src.includes("from '../"), 'the card imports nothing but the scaffold');
  assert.ok(TYPE_SCALE.T2.size >= 24 && TYPE_SCALE.L2.size >= 24, 'the smallest type on the card stays legible at 360px');
});
