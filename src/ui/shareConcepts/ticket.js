/* ======================================================================
   ticket.js: the "Ticket" share card, 1080 x 1920 (9:16, Stories).

   One cream sheet on a deep ink field. The sheet is a tall rounded
   rectangle with a semicircle notch cut out of each side at the
   perforation, so the ink shows through and the stub reads as the part
   you tear off. Everything is printed in ink: a small-caps header row,
   a framed portrait, the name at display size, the handle in mono, the
   bio at a fixed line limit. Below the perforation: the track, the
   serial, a barcode built from that serial, and one printed terms line
   (the stub's small print: "non-transferable" left, the URL right) so
   the card carries no corner logo and no brand mark at all.

   Pure canvas: no React, no app imports. Type uses the two families the
   app already ships (Ubuntu Sans, Ubuntu Sans Mono) through the
   @font-face rules in styles.css, so nothing is downloaded here.

   Every texture is deterministic: the ink field's dots and the paper
   grain both come from a seeded PRNG, never from Math.random(), so the
   same card is byte-identical on every render and in every browser.

   ticketLayout(W, H) is pure maths, so the composition can be tested
   without a DOM (tests/client/shareConceptsTicket.test.mjs).
   ====================================================================== */

const DISPLAY = '"Ubuntu Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"Ubuntu Sans Mono", ui-monospace, "SF Mono", Menlo, monospace';

export const TICKET_SIZE = { w: 1080, h: 1920 };

/** Stories cover the top and bottom of the frame with their own UI; nothing printed stays outside this band. */
export const TICKET_SAFE = 190;

/* ---------- ink and paper ---------- */
const PAPER = '#f1e7d3';              // flat warm cream; no gradient anywhere on the sheet
const PAPER_SHADE = '#e6dac2';        // one step down, for the empty photo block
const PRINT = '#14110e';              // warm near-black ink for every mark on the paper
const VOID = '#0d0d0f';              // the field the ticket sits on
const ink = (a) => `rgba(20, 17, 14, ${a})`;
const field = (a) => `rgba(241, 231, 211, ${a})`;

/* ---------------------------------------------------------------- seeded */
/** Small, fast deterministic PRNG (mulberry32). Same seed, same texture, every render. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------------------------------------------------------- layout */
/**
 * Every rectangle of the ticket, measured before anything is drawn. Pure: W and H in, numbers out.
 * At 1080 x 1920 the sheet is 888 wide with 96 either side, 168 down from the top and 168 up from
 * the bottom, split by the perforation at y 1328 (1160 of body, 424 of stub).
 *
 * @returns {{ w, h, ticket, body, stub, perf, header, rule, photo, name, handle, bio, track, artist, serial, barcode, footerRule, footer }}
 */
export function ticketLayout(W = TICKET_SIZE.w, H = TICKET_SIZE.h) {
  const ux = W / TICKET_SIZE.w;                 // one design unit = 1px at 1080 wide
  const uy = H / TICKET_SIZE.h;
  const x = (v) => Math.round(v * ux);
  const y = (v) => Math.round(v * uy);

  const side = x(96);
  const top = y(168);
  const bottom = y(1752);
  const perfY = y(1328);
  const ticket = { x: side, y: top, w: W - side * 2, h: bottom - top, r: x(40) };

  const padX = x(72);
  const colX = ticket.x + padX;
  const colW = ticket.w - padX * 2;

  const body = { x: ticket.x, y: ticket.y, w: ticket.w, h: perfY - ticket.y };
  const stub = { x: ticket.x, y: perfY, w: ticket.w, h: bottom - perfY };
  const perf = { y: perfY, x0: ticket.x, x1: ticket.x + ticket.w, notch: x(28) };

  const photoBorder = x(4);
  const photoMatte = x(12);
  const photo = { x: colX, y: y(332), w: colW, h: y(580), border: photoBorder, matte: photoMatte };
  photo.image = {
    x: photo.x + photoBorder + photoMatte,
    y: photo.y + photoBorder + photoMatte,
    w: photo.w - (photoBorder + photoMatte) * 2,
    h: photo.h - (photoBorder + photoMatte) * 2,
  };

  return {
    w: W, h: H,
    ticket, body, stub, perf,
    header: { x: colX, y: y(224), w: colW, h: y(40) },
    rule: { x: colX, y: y(286), w: colW, h: x(2) },
    photo,
    name: { x: colX, y: y(958), w: colW, h: y(148) },
    handle: { x: colX, y: y(1118), w: colW, h: y(36) },
    bio: { x: colX, y: y(1184), w: colW, h: y(88), lines: 2, size: x(30), lineHeight: y(44) },
    track: { x: colX, y: y(1384), w: colW, h: y(56) },
    trackLabel: { x: colX, y: y(1348), w: colW, h: y(24) },
    artist: { x: colX, y: y(1444), w: colW, h: y(30) },
    serial: { x: colX, y: y(1512), w: x(320), h: y(32) },
    barcode: { x: colX + colW - x(240), y: y(1500), w: x(240), h: y(56) },
    footerRule: { x: colX, y: y(1596), w: colW, h: x(2) },
    footer: { x: colX, y: y(1616), w: colW, h: y(64) },
  };
}

/* --------------------------------------------------------------- helpers */
const loadImg = (src) => new Promise((res) => {
  if (!src) return res(null);
  const i = new Image();
  i.crossOrigin = 'anonymous';
  i.onload = () => res(i);
  i.onerror = () => res(null);
  i.src = src;
});

/** The sheet's outline: rounded rectangle with a semicircle bitten out of each side at the perforation. */
function ticketPath(g, L) {
  const { x, y, w, h, r } = L.ticket;
  const py = L.perf.y, nr = L.perf.notch;
  const x1 = x + w, y1 = y + h;
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x1 - r, y); g.arcTo(x1, y, x1, y + r, r);
  g.lineTo(x1, py - nr);
  g.arc(x1, py, nr, -Math.PI / 2, Math.PI / 2, true);      // bites inward, to (x1 - nr, py)
  g.lineTo(x1, y1 - r); g.arcTo(x1, y1, x1 - r, y1, r);
  g.lineTo(x + r, y1); g.arcTo(x, y1, x, y1 - r, r);
  g.lineTo(x, py + nr);
  g.arc(x, py, nr, Math.PI / 2, -Math.PI / 2, true);       // bites inward, to (x + nr, py)
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

function drawCover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** Cap height of a font, from the glyph itself. Text is positioned on capitals, never on the line box. */
function capOf(g, font) {
  g.font = font;
  const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]) || 30;
  return g.measureText('H').actualBoundingBoxAscent || px * 0.72;
}

/** Width of `s` with `sp` px between glyphs (tracking is applied by hand, so it is exact everywhere). */
function spacedWidth(g, s, sp) {
  let w = 0;
  for (const ch of s) w += g.measureText(ch).width + sp;
  return w - (s.length ? sp : 0);
}

/** Letter-spaced text. Negative spacing tightens; alignment is measured, not guessed. */
function spaced(g, s, x, baseline, { sp = 0, align = 'left', color = PRINT } = {}) {
  if (!s) return;
  g.fillStyle = color;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  let left = x;
  if (sp === 0) { g.textAlign = align; g.fillText(s, x, baseline); return; }
  const w = spacedWidth(g, s, sp);
  if (align === 'center') left = x - w / 2;
  else if (align === 'right') left = x - w;
  for (const ch of s) { g.fillText(ch, left, baseline); left += g.measureText(ch).width + sp; }
}

/** `s` shortened with an ellipsis so its spaced width fits `maxW`. */
function spacedFit(g, s, maxW, sp) {
  s = String(s || '');
  if (spacedWidth(g, s, sp) <= maxW) return s;
  let l = s;
  while (l && spacedWidth(g, `${l}…`, sp) > maxW) l = l.slice(0, -1);
  return `${l.trimEnd()}…`;
}

/**
 * Display type set as small as the line allows, then tightened. Returns the size and the string
 * that fits, so a long name shrinks instead of breaking the grid.
 */
function fitLine(g, text, maxW, { weight = 800, size = 112, min = 64, track = -0.035, stack = DISPLAY } = {}) {
  let s = size;
  for (;;) {
    g.font = `${weight} ${s}px ${stack}`;
    if (spacedWidth(g, text, s * track) <= maxW || s <= min) break;
    s -= 2;
  }
  g.font = `${weight} ${s}px ${stack}`;
  return { size: s, text: spacedFit(g, text, maxW, s * track), spacing: s * track };
}

/** Word-wrapped text, at most `maxLines` lines, the last one ellipsized. g.font must already be set. */
function wrapLines(g, text, maxW, maxLines) {
  const out = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const line = cur ? `${cur} ${word}` : word;
      if (g.measureText(line).width <= maxW) { cur = line; continue; }
      if (cur) out.push(cur);
      cur = word;
      while (g.measureText(cur).width > maxW && cur.length > 1) {
        let i = cur.length;
        while (i > 1 && g.measureText(cur.slice(0, i)).width > maxW) i--;
        out.push(cur.slice(0, i));
        cur = cur.slice(i);
      }
    }
    if (cur) out.push(cur);
  }
  if (out.length > maxLines) {
    out.length = maxLines;
    let last = out[maxLines - 1];
    while (last && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    out[maxLines - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

/* ------------------------------------------------------------ the marks */

/** "No. 0001": the given serial, zero-padded to four digits. */
export function serialLabel(serial) {
  const digits = String(serial ?? '').replace(/[^0-9]/g, '');
  const n = digits ? digits.slice(-4).padStart(4, '0') : '0001';
  return `No. ${n}`;
}

/** Barcode bars for a serial: widths from a hash of the string, so the same serial always prints the same code. */
function barcodeBars(serial, width) {
  const s = serialLabel(serial);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  const rnd = seeded(h);
  const bars = [];
  let x = 0;
  while (x < width) {
    const w = [2, 2, 3, 4, 6][Math.floor(rnd() * 5)];
    const gap = [2, 3, 3, 4][Math.floor(rnd() * 4)];
    bars.push({ x, w: Math.min(w, width - x) });
    x += w + gap;
  }
  return bars;
}

/** The ink field: near black, with a deterministic dot texture. Not a gradient, and never random at draw time. */
function drawField(g, W, H) {
  g.fillStyle = VOID;
  g.fillRect(0, 0, W, H);
  const rnd = seeded(0x7f1e3d);
  const step = 24, r0 = 1.5;
  g.fillStyle = field(0.085);
  for (let gy = step / 2; gy < H; gy += step) {
    for (let gx = step / 2; gx < W; gx += step) {
      const v = rnd();
      if (v < 0.18) continue;                              // a few gaps keep it from reading as a grid
      g.beginPath();
      g.arc(gx + (rnd() - 0.5) * 1.4, gy + (rnd() - 0.5) * 1.4, r0 * (0.82 + v * 0.3), 0, Math.PI * 2);
      g.fill();
    }
  }
}

/** Paper grain: sparse specks of ink inside the sheet, faint enough to read as fibre rather than noise. */
function drawGrain(g, L) {
  const rnd = seeded(0x2c9a51);
  const { x, y, w, h } = L.ticket;
  for (let i = 0; i < 2600; i++) {
    const px = x + rnd() * w, py = y + rnd() * h, a = 0.022 + rnd() * 0.04;
    g.fillStyle = ink(a);
    g.fillRect(px, py, 1 + Math.round(rnd()), 1 + Math.round(rnd() * 0.6));
  }
}

/* ------------------------------------------------------------------ draw */

/**
 * Draws the Ticket card and resolves to its canvas (1080 x 1920).
 * @param {string} name       display name, set large in the display face
 * @param {string} handle     username, printed in mono with an @
 * @param {string} bio        up to two lines, then an ellipsis
 * @param {string} track      track title (condensed display line)
 * @param {string} artist     artist, under the title in mono
 * @param {string} photoSrc   image URL; a plain block is printed when it is missing
 * @param {string} footerUrl  shown at the right of the footer, in mono
 * @param {string|number} serial  the ticket number, printed as "No. 0001"
 */
export async function renderTicket({
  name = '', handle = '', bio = '', track = '', artist = '',
  photoSrc = null, footerUrl = '', serial = 1,
} = {}) {
  if (typeof document === 'undefined') throw new Error('renderTicket needs a DOM canvas');
  const W = TICKET_SIZE.w, H = TICKET_SIZE.h;
  const L = ticketLayout(W, H);

  try {                                                 // the families are declared by the app's CSS
    await document.fonts.ready;
    await Promise.all([500, 700, 800].map((wt) => document.fonts.load(`${wt} 100px ${DISPLAY}`))
      .concat([400, 500, 700].map((wt) => document.fonts.load(`${wt} 100px ${MONO}`))));
  } catch { /* fonts are best effort: the stacks fall back */ }

  const photo = await loadImg(photoSrc);

  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  /* ---- the field ---- */
  drawField(g, W, H);

  /* ---- the sheet: one shadow, on the fill of the outline, so the notches are part of it ---- */
  g.save();
  g.shadowColor = 'rgba(0, 0, 0, 0.9)';
  g.shadowBlur = 72;
  g.shadowOffsetY = 30;
  g.fillStyle = PAPER;
  ticketPath(g, L);
  g.fill();
  g.restore();

  /* ---- everything below is printed on the paper ---- */
  g.save();
  ticketPath(g, L);
  g.clip();

  drawGrain(g, L);

  /* header row: "fiiyou live" left, "admit one" right, one rule under both */
  {
    const font = `700 ${Math.round(22 * (W / 1080))}px ${DISPLAY}`;
    g.font = font;
    const cap = capOf(g, font);
    const baseline = L.header.y + Math.round((L.header.h + cap) / 2);
    spaced(g, spacedFit(g, 'FIIYOU LIVE', L.header.w / 2 - 24, 5.5), L.header.x, baseline, { sp: 5.5, color: ink(0.88) });
    spaced(g, spacedFit(g, 'ADMIT ONE', L.header.w / 2 - 24, 5.5), L.header.x + L.header.w, baseline, { sp: 5.5, align: 'right', color: ink(0.88) });
    g.fillStyle = ink(0.9);
    g.fillRect(L.rule.x, L.rule.y, L.rule.w, L.rule.h);
  }

  /* the portrait: a 4px ink frame, a cream matte, then the photo inside the frame */
  {
    const p = L.photo;
    if (photo) {
      g.save();
      g.beginPath(); g.rect(p.image.x, p.image.y, p.image.w, p.image.h); g.clip();
      drawCover(g, photo, p.image.x, p.image.y, p.image.w, p.image.h);
      g.restore();
    } else {
      g.fillStyle = PAPER_SHADE;
      g.fillRect(p.image.x, p.image.y, p.image.w, p.image.h);
      const initial = String(name || '').trim().charAt(0).toUpperCase() || '?';
      const bigFont = `800 ${Math.round(p.image.h * 0.46)}px ${DISPLAY}`;
      const cap = capOf(g, bigFont);
      spaced(g, initial, p.image.x + p.image.w / 2, p.image.y + p.image.h / 2 + cap / 2, {
        align: 'center', color: ink(0.14),
      });
    }
    g.lineJoin = 'miter';
    g.strokeStyle = PRINT;
    g.lineWidth = p.border;
    g.strokeRect(p.x + p.border / 2, p.y + p.border / 2, p.w - p.border, p.h - p.border);
  }

  /* the name: display size, shrunk to the column, tightened */
  {
    const box = L.name;
    const display = String(name || '').trim() || 'Your name';
    const fit = fitLine(g, display, box.w, { weight: 800, size: 112, min: 74, track: -0.035 });
    const baseline = box.y + box.h - Math.round(26 * (H / 1920));
    spaced(g, fit.text, box.x, baseline, { sp: fit.spacing, color: PRINT });
  }

  /* the handle: mono, small, quiet; sits under the cap of the name */
  if (handle) {
    const box = L.handle;
    const font = `500 ${Math.round(26 * (W / 1080))}px ${MONO}`;
    g.font = font;
    const cap = capOf(g, font);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    const at = String(handle).trim().replace(/^@+/, '');
    spaced(g, spacedFit(g, `@${at}`, box.w, 0.6), box.x, baseline, { sp: 0.6, color: ink(0.62) });
  }

  /* the bio: body face, a fixed two lines, ellipsized */
  if (bio) {
    const box = L.bio;
    const font = `500 ${box.size}px ${DISPLAY}`;
    g.font = font;
    const lines = wrapLines(g, bio, box.w, box.lines);
    const cap = capOf(g, font);
    lines.forEach((line, i) => {
      const top = box.y + i * box.lineHeight;
      spaced(g, line, box.x, top + Math.round((box.lineHeight + cap) / 2), { color: ink(0.76) });
    });
  }

  /* ---- the perforation: dashes between the two notches ---- */
  {
    const { perf } = L;
    const x0 = perf.x0 + perf.notch + Math.round(10 * (W / 1080));
    const x1 = perf.x1 - perf.notch - Math.round(10 * (W / 1080));
    g.save();
    g.strokeStyle = ink(0.34);
    g.lineWidth = Math.max(2, Math.round(2 * (W / 1080)));
    g.setLineDash([Math.round(9 * (W / 1080)), Math.round(9 * (W / 1080))]);
    g.beginPath();
    g.moveTo(x0, perf.y);
    g.lineTo(x1, perf.y);
    g.stroke();
    g.restore();
  }

  /* the stub: a micro label, then the track and the artist */
  {
    const box = L.trackLabel;
    const font = `500 ${Math.round(16 * (W / 1080))}px ${MONO}`;
    g.font = font;
    const cap = capOf(g, font);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    spaced(g, 'NOW PLAYING', box.x, baseline, { sp: 4, color: ink(0.45) });
  }
  {
    const box = L.track;
    const title = String(track || '').trim() || 'Untitled';
    const fit = fitLine(g, title, box.w, { weight: 800, size: 44, min: 26, track: -0.012 });
    const cap = capOf(g, `800 ${fit.size}px ${DISPLAY}`);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    g.save();                                            // a display line, condensed to 94%
    g.translate(box.x, baseline);
    g.scale(0.94, 1);
    spaced(g, fit.text, 0, 0, { sp: fit.spacing / 0.94, color: PRINT });
    g.restore();
  }
  if (artist) {
    const box = L.artist;
    const font = `500 ${Math.round(22 * (W / 1080))}px ${MONO}`;
    g.font = font;
    const cap = capOf(g, font);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    spaced(g, spacedFit(g, String(artist).toUpperCase(), box.w, 3), box.x, baseline, { sp: 3, color: ink(0.6) });
  }

  /* the serial, and the barcode it prints */
  {
    const box = L.serial;
    const font = `500 ${Math.round(26 * (W / 1080))}px ${MONO}`;
    g.font = font;
    const cap = capOf(g, font);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    const label = serialLabel(serial);
    spaced(g, 'No.', box.x, baseline, { sp: 0.5, color: ink(0.5) });
    const gap = spacedWidth(g, 'No.', 0.5) + Math.round(12 * (W / 1080));
    spaced(g, label.slice(4), box.x + gap, baseline, { sp: 1.2, color: PRINT });
  }
  {
    const box = L.barcode;
    const bars = barcodeBars(serial, box.w);
    const guard = Math.round(6 * (H / 1920));
    g.fillStyle = ink(0.92);
    bars.forEach((bar, i) => {
      const tall = i === 0 || i === bars.length - 1;
      const top = box.y + (tall ? 0 : guard * 0.5);
      const bottom = box.y + box.h - (tall ? 0 : guard * 0.5);
      g.fillRect(box.x + bar.x, top, Math.max(1, bar.w), bottom - top);
    });
  }

  /* the footer: one printed terms line, dotted rule above. No logo, no mark, no wordmark in a corner. */
  {
    g.save();
    g.strokeStyle = ink(0.24);
    g.lineWidth = Math.max(1, Math.round(2 * (W / 1080)));
    g.setLineDash([Math.round(2 * (W / 1080)), Math.round(5 * (W / 1080))]);
    g.beginPath();
    g.moveTo(L.footerRule.x, L.footerRule.y + L.footerRule.h / 2);
    g.lineTo(L.footerRule.x + L.footerRule.w, L.footerRule.y + L.footerRule.h / 2);
    g.stroke();
    g.restore();

    const box = L.footer;
    const termFont = `500 ${Math.round(16 * (W / 1080))}px ${MONO}`;
    const urlFont = `500 ${Math.round(20 * (W / 1080))}px ${MONO}`;
    const cap = capOf(g, urlFont);
    const baseline = box.y + Math.round((box.h + cap) / 2);
    const url = String(footerUrl || '').trim();
    g.font = termFont;
    const term = spacedFit(g, 'NON-TRANSFERABLE', box.w * 0.42, 2.4);
    spaced(g, term, box.x, baseline, { sp: 2.4, color: ink(0.45) });
    if (url) {
      g.font = urlFont;
      spaced(g, spacedFit(g, url, box.w * 0.52, 0.6), box.x + box.w, baseline, {
        sp: 0.6, align: 'right', color: ink(0.82),
      });
    }
  }

  g.restore();
  return out;
}
