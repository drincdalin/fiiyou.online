/* ======================================================================
   ledger.js: the FULL PROFILE card, 1080 x 1920 (9:16, Stories), on the
   scaffold in ./scaffold.js. docs/SHARE_CARDS.md §6e.

   The card is a summary of one page, not a page: a face, a name, a bio and
   four ledger rows, and nothing else. The guarantee is arithmetic, not an
   algorithm — every slot has a fixed maximum height and the maxima sum to
   1260 inside the 1314 content band, so the card cannot grow whatever the
   person's page holds:

       190  edition ....... FULL PROFILE, and the serial
       262  portrait ...... 220 x 220, cover crop at the 42% anchor
       262  name .......... D2, one line, 96 -> 64, then ellipsis
       394  handle ........ L1
       442  stats ......... L2, friends and views
       530  about ......... T1, two lines (the box collapses when empty)
       722  slot1 .. slot4   4 x 144: L2 label + T2 content, two lines
      1394  friends ...... up to 8 x Ø56 discs
      1600  imprint ...... scaffold.drawImprint; the accent lives here only

   Rules that keep it from reading as a template:
     * the palette is the person's (paper, ink, accent), three keys only,
       and the accent appears in exactly one place: the Imprint (§4);
     * the labels are the person's own card titles and the rows are their
       cards in their order, so the ledger is the page's table of contents;
     * the card brings nothing of its own: no stickers (§10 decision 3 keeps
       them on the profile card), no icons, no wordmark, no second colour.

   Pure canvas: no React, no app imports except the scaffold. The layout and
   the drawing are separate so both can be tested in plain node —
   ledgerLayout() is numbers in, numbers out, and paintLedger() takes any 2D
   context, including a recording stub.
   ====================================================================== */

import {
  CARD_W, CARD_H, MARGIN_X, COL_W,
  TYPE_SCALE, fontFor, paletteFor, drawTexture, drawImprint, ellipsize, wrapLines,
} from './scaffold.js';

export const LEDGER_SIZE = Object.freeze({ w: CARD_W, h: CARD_H });

/** §6e: exactly four ledger slots. The card never gains a fifth, whatever the page holds. */
export const LEDGER_SLOTS = 4;

/* §6e ledger row internals: label 24 tall, content 32 down from the slot's top,
   112 tall (2 x 56 at T2). */
const ROW_LABEL_H = 24;
const ROW_CONTENT_DY = 32;
const ROW_CONTENT_H = 112;

/* The slot pitch: 144 + the 24px gap the §6e budget counts (4 x 144 + 3 x 24 = 648). */
const SLOT_H = 144;
const SLOT_PITCH = 168;
/* The about box and the one 48px gap under the portrait row it shares. */
const ABOUT_Y = 530;
const ABOUT_H = 144;
const STATS_GAP = 48;
/* The friends strip: Ø56 discs, 8px apart (the §6e table; its "408 wide" aside
   is 8 x 56 + 7 x 8 = 504 and does not change any box). */
const DISC = 56;
const DISC_GAP = 8;
const FRIENDS_GAP = 24;
/** §6a's crop anchor, reused here: 42% down keeps heads in a portrait selfie. */
const PORTRAIT_ANCHOR = 0.42;

/* ------------------------------------------------------------ the layout */

/**
 * Every rectangle of the card, measured before anything is drawn. Pure:
 * options in, numbers out, so §6e's budget is testable without a canvas.
 *
 * `hasAbout: false` is §6e's empty case: the box collapses to 0 and the
 * ledger (slots + friends strip) moves up by the box and its gap, 192px, so
 * the rows keep their 24px pitch instead of opening a hole in the middle.
 *
 * @returns {{ w, h, edition, portrait, name, handle, stats, about, slots, friends, contentTop, contentEnd, contentHeight }}
 */
export function ledgerLayout({ hasAbout = true } = {}) {
  const lift = hasAbout ? 0 : ABOUT_H + STATS_GAP;
  const about = { x: MARGIN_X, y: ABOUT_Y, w: COL_W, h: hasAbout ? ABOUT_H : 0 };
  const slots = Array.from({ length: LEDGER_SLOTS }, (_, i) => ({
    x: MARGIN_X, y: ABOUT_Y + ABOUT_H + STATS_GAP - lift + i * SLOT_PITCH, w: COL_W, h: SLOT_H,
  }));
  const friends = { x: MARGIN_X, y: slots[LEDGER_SLOTS - 1].y + SLOT_H + FRIENDS_GAP, w: COL_W, h: DISC };

  const contentTop = 190;
  const contentEnd = friends.y + friends.h;

  return {
    w: CARD_W, h: CARD_H,
    edition: { x: MARGIN_X, y: 190, w: COL_W, h: 40 },
    portrait: { x: MARGIN_X, y: 262, w: 220, h: 220 },
    name: { x: 344, y: 262, w: 640, h: 120 },
    handle: { x: 344, y: 394, w: 640, h: 40 },
    stats: { x: 344, y: 442, w: 640, h: 40 },
    about, slots, friends,
    contentTop, contentEnd, contentHeight: contentEnd - contentTop,
  };
}

/* -------------------------------------------------------------- the rows */

/** The section's content as plain lines; a bare string is one line. */
const asLines = (lines) => (Array.isArray(lines) ? lines : [lines])
  .filter((l) => l !== null && l !== undefined && String(l).trim())
  .map((l) => String(l).trim());

const asText = (lines) => asLines(lines).join(' ');

/**
 * The four rows, from the person's own visible cards in their order.
 *
 * §6e: "slots are filled by the existing RANK order … and the labels are
 * their card titles". A section whose `kind` is 'about' is the bio, which
 * §6e prints in its own box above the ledger — so it fills `about` and does
 * not take a slot. Everything else fills slots 1..4 in the order given, and
 * a fifth section is dropped: the card never grows.
 *
 * @param {Array<{title?: string, kind?: string, lines?: string|string[]}>} sections
 */
export function planLedger(sections = []) {
  const list = (Array.isArray(sections) ? sections : []).filter((s) => s && typeof s === 'object');
  const aboutAt = list.findIndex((s) => s.kind === 'about');
  const about = aboutAt >= 0 ? asText(list[aboutAt].lines) : '';

  const rows = list
    .filter((_, i) => i !== aboutAt)
    .slice(0, LEDGER_SLOTS)
    .map((s) => ({ label: String(s.title ?? '').trim(), lines: asLines(s.lines), kind: String(s.kind || '') }));

  /* The four slots are laid out whether or not there is anything to put in
     them; an empty row is bare paper, never a placeholder (§8.14). */
  while (rows.length < LEDGER_SLOTS) rows.push({ label: '', lines: [], kind: '' });
  return { about, rows };
}

/* -------------------------------------------------------------- the type */

const handleOf = (profile) => String(profile?.username || '').trim().replace(/^@/, '');

const countOf = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
};

const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(n));

/** "23 FRIENDS · 1.2K VIEWS"; one fact alone when the other is missing, '' when both are. */
export function statsLine(profile = {}) {
  const friends = countOf(profile?.friends ?? profile?.friends_count);
  const views = countOf(profile?.views ?? profile?.view_count);
  const parts = [];
  if (friends !== null) parts.push(`${compact(friends)} ${friends === 1 ? 'FRIEND' : 'FRIENDS'}`);
  if (views !== null) parts.push(`${compact(views)} ${views === 1 ? 'VIEW' : 'VIEWS'}`);
  return parts.join(' · ').toUpperCase();
}

/**
 * "NO. 0037": the caller's serial, zero-padded to four digits; without one, a
 * stable four-digit number from the handle, so the same person always prints
 * the same edition and two people never share one. No randomness.
 */
export function editionSerial(profile = {}) {
  const digits = String(profile?.serial ?? '').replace(/[^0-9]/g, '');
  if (digits) return `NO. ${digits.slice(-4).padStart(4, '0')}`;
  let h = 2166136261;
  for (const ch of String(handleOf(profile) || profile?.display_name || 'fiiyou')) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return `NO. ${String(h % 10000).padStart(4, '0')}`;
}

/** A scale id's face at a size the ladder chose (only the display register ever moves). */
const fontAt = (id, size = TYPE_SCALE[id].size) => fontFor(id).replace(/(\d+(?:\.\d+)?)px/, `${size}px`);

const track = (g, id, size = TYPE_SCALE[id].size) => {
  if ('letterSpacing' in g) g.letterSpacing = `${(TYPE_SCALE[id].tracking * size).toFixed(2)}px`;
};

/** Cap height, so type is centred on its capitals and never on the line box (§3.4.1). */
const capOf = (g, font) => {
  g.font = font;
  const measured = g.measureText('H').actualBoundingBoxAscent;
  const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]) || 30;
  return measured || px * 0.72;
};

/** A single line, cap-centred in its box. */
const put = (g, text, x, box, font, colour, align = 'left') => {
  const cap = capOf(g, font);
  g.fillStyle = colour;
  g.textAlign = align;
  g.fillText(text, x, box.y + box.h / 2 + cap / 2);
};

/** One line of a multi-line block: cap-centred in its own line box. */
const lineBase = (g, font, top, lh) => top + lh / 2 + capOf(g, font) / 2;

/**
 * The display ladder (§3.5 case 1, then §6e's 96 -> 64 for the name). Tries
 * each size in order and stops at the first that fits; if none does, the last
 * size is kept and the line ellipsized. Measured inside the condensed
 * transform: the room is the column divided by 0.86 (§3.4.3).
 */
function fitDisplay(g, id, text, maxW, sizes) {
  const room = maxW / (TYPE_SCALE[id].condense || 1);
  let size = sizes[sizes.length - 1];
  for (const s of sizes) {
    g.font = fontAt(id, s);
    track(g, id, s);
    if (g.measureText(text).width <= room) { size = s; break; }
  }
  g.font = fontAt(id, size);
  track(g, id, size);
  return { size, text: g.measureText(text).width <= room ? text : ellipsize(g, text, room) };
}

/* ------------------------------------------------------------- the plate */

/** Cover crop with the horizontal centre and the 42% vertical anchor (§6a). */
function drawCover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) * PORTRAIT_ANCHOR;
  g.drawImage(img, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
}

/* ---------------------------------------------------------------- the ink */

/**
 * Draws the whole sheet onto `g` and returns the layout it used.
 *
 * @param g                        a 2D context (or a recording stub)
 * @param profile                  { username, display_name, friends|friends_count, views, serial, topFriends }
 * @param palette                  paletteFor(theme); computed from the theme when omitted
 * @param sections                 the person's visible cards, in order: [{ title, kind, lines }]
 * @param url                      the Imprint's right-hand line; defaults to app.fiiyou.online/<handle>
 * @param avatar                   the loaded portrait image, or null
 * @param faces                    the loaded friend images, in order (at most 8 are drawn)
 */
export function paintLedger(g, { profile = {}, palette, sections = [], url = '', avatar = null, faces = [] } = {}) {
  const p = palette || paletteFor({});
  const { about, rows } = planLedger(sections);
  const L = ledgerLayout({ hasAbout: !!about });
  const handle = handleOf(profile);
  const urlText = String(url || '').trim() || (handle ? `app.fiiyou.online/${handle}` : '');

  g.save();
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';

  /* ---- the sheet: opaque paper and the one 12px screen (§5) ---- */
  g.fillStyle = p.paper;
  g.fillRect(0, 0, CARD_W, CARD_H);
  drawTexture(g, { ink: p.ink });

  /* ---- the portrait: drawn over the screen, so the screen stops at its edge,
     and inside the safe area (nothing here bleeds into any band) ---- */
  if (avatar) {
    const { x, y, w, h } = L.portrait;
    g.save();
    g.beginPath(); g.rect(x, y, w, h); g.clip();
    drawCover(g, avatar, x, y, w, h);
    g.restore();
  }

  /* ---- the edition line: L1 left, L2 right, one shared baseline ---- */
  {
    const box = L.edition;
    const font = fontFor('L1');
    const base = box.y + box.h / 2 + capOf(g, font) / 2;
    const half = COL_W / 2;                  // each end is fitted to its own half, so the two cannot meet
    g.font = font; track(g, 'L1'); g.fillStyle = p.label;
    g.fillText(ellipsize(g, 'FULL PROFILE', half), MARGIN_X, base);
    g.font = fontFor('L2'); track(g, 'L2'); g.fillStyle = p.mute;
    g.textAlign = 'right';
    g.fillText(ellipsize(g, editionSerial(profile), half), MARGIN_X + COL_W, base);
    g.textAlign = 'left';
  }

  /* ---- the name: D2, one line, 96 -> 64, ellipsized at 64 and never clipped ---- */
  {
    const raw = String(profile?.display_name || profile?.name || (handle ? `@${handle}` : '')).trim();
    if (raw) {
      const fit = fitDisplay(g, 'D2', raw, L.name.w, [96, 80, 64]);
      const cap = capOf(g, fontAt('D2', fit.size));
      const base = L.name.y + L.name.h / 2 + cap / 2;
      g.save();
      g.translate(L.name.x, base);
      g.scale(TYPE_SCALE.D2.condense, 1);
      g.fillStyle = p.ink;
      g.fillText(fit.text, 0, 0);
      g.restore();
    }
  }

  /* ---- the handle and the counters ---- */
  if (handle) {
    g.font = fontFor('L1'); track(g, 'L1');
    put(g, ellipsize(g, `@${handle}`, L.handle.w), L.handle.x, L.handle, fontFor('L1'), p.label);
  }
  {
    const stats = statsLine(profile);
    if (stats) {
      g.font = fontFor('L2'); track(g, 'L2');
      put(g, ellipsize(g, stats, L.stats.w), L.stats.x, L.stats, fontFor('L2'), p.mute);
    }
  }

  /* ---- the about: T1, exactly two lines ---- */
  if (about) {
    g.font = fontFor('T1');
    const lh = TYPE_SCALE.T1.lh;
    wrapLines(g, about, L.about.w, 2).forEach((line, i) => {
      if (!line) return;
      g.fillStyle = p.ink;
      g.textAlign = 'left';
      g.fillText(line, L.about.x, lineBase(g, fontFor('T1'), L.about.y + i * lh, lh));
    });
  }

  /* ---- the ledger: four rows, L2 label and T2 content, each row's own box ---- */
  rows.forEach((row, i) => {
    const box = L.slots[i];
    if (!box || (!row.label && !row.lines.length)) return;   // an empty slot is bare paper

    if (row.label) {
      const labelBox = { x: box.x, y: box.y, w: box.w, h: ROW_LABEL_H };
      g.font = fontFor('L2'); track(g, 'L2');
      put(g, ellipsize(g, row.label.toUpperCase(), labelBox.w), labelBox.x, labelBox, fontFor('L2'), p.label);
    }

    if (row.lines.length) {
      const top = box.y + ROW_CONTENT_DY;
      const lh = TYPE_SCALE.T2.lh;
      /* The content is at most two lines and each is fitted to the column; a
         section with more than two says so with an ellipsis on the second. */
      const shown = row.lines.slice(0, 2);
      if (row.lines.length > 2) shown[shown.length - 1] = `${shown[shown.length - 1]} …`;
      g.font = fontFor('T2');
      shown.forEach((text, j) => {
        if (j * lh >= ROW_CONTENT_H) return;
        const line = ellipsize(g, text, box.w);
        if (!line) return;
        g.fillStyle = p.ink;
        g.textAlign = 'left';
        g.fillText(line, box.x, lineBase(g, fontFor('T2'), top + j * lh, lh));
      });
    }
  });

  /* ---- the friends strip: the faces they keep closest, nothing invented ---- */
  const strip = L.friends;
  (Array.isArray(faces) ? faces : []).slice(0, 8).forEach((img, i) => {
    if (!img) return;
    const x = strip.x + i * (DISC + DISC_GAP);
    g.save();
    g.beginPath(); g.arc(x + DISC / 2, strip.y + DISC / 2, DISC / 2, 0, Math.PI * 2); g.clip();
    drawCover(g, img, x, strip.y, DISC, DISC);
    g.restore();
  });

  /* ---- the Imprint: the only accent on the sheet ---- */
  drawImprint(g, { handle: handle ? `@${handle}` : '', url: urlText, accent: p.accent, ink: p });

  g.restore();
  return L;
}

/* ------------------------------------------------------------- the canvas */

const loadImg = (src) => new Promise((res) => {
  if (!src) return res(null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = src;
});

/** Fonts are best effort, here as everywhere else: the card prints either way. */
async function loadFonts() {
  try {
    if (typeof document === 'undefined' || !document.fonts) return;
    await document.fonts.ready;
    await Promise.all(['D2', 'T1', 'T2', 'L1', 'L2'].map((id) => document.fonts.load(fontFor(id))));
  } catch { /* best effort */ }
}

/**
 * The card itself: a 1080 x 1920 canvas, ready to draw on screen or export.
 *
 * `music` is accepted for the shared card API and deliberately not drawn:
 * §6e hides anything without a slot, and a track is the track card's (§6c).
 *
 * @param profile    { username, display_name, friends, views, serial, topFriends }
 * @param theme      the person's theme; only card_color / text_color / accent_color are read (§4.1)
 * @param avatarSrc  the portrait
 * @param music      ignored on this card
 * @param sections   the person's visible cards, in order: [{ title, kind, lines }]
 * @param url        the Imprint's right-hand line
 */
export async function renderLedgerCard({ profile, theme, avatarSrc, music = null, sections = [], url = '' } = {}) {
  const palette = paletteFor(theme);
  await loadFonts();

  const friends = (Array.isArray(profile?.topFriends) ? profile.topFriends : []).slice(0, 8);
  const [avatar, faces] = await Promise.all([
    loadImg(avatarSrc),
    Promise.all(friends.map((f) => loadImg(f?.src || f?.avatarSrc || null))),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = CARD_W; canvas.height = CARD_H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  paintLedger(g, { profile, palette, sections, url, avatar, faces });
  return canvas;
}
