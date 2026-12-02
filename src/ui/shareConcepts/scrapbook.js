/* ======================================================================
   scrapbook.js: one 1080 x 1920 (9:16) share card, built like a page torn
   out of a scrapbook, not like a template.

   The page is warm paper (#f1ead8) with a deterministic, seeded grain. A
   taped Polaroid sits just off square (-2.5deg): a real white border, a
   wider bottom strip, the photo inside, two torn tape strips and an
   italic caption. Under it: the name at 120px, the handle in mono, the bio
   in three fixed lines, and a small now-playing line.

   The URL is not a wordmark bolted onto a footer: it is a label-maker
   strip taped under the now-playing line, part of the page. It is the only
   thing that names the app.

   Everything important sits inside the story safe area (190px top and
   bottom). The layout is pure maths (scrapbookLayout) so it can be tested
   without a DOM; the drawing needs a canvas, so renderScrapbook runs in
   the browser.

   No imports: this file is self-contained on purpose.
   ====================================================================== */

const W = 1080, H = 1920;
const BASE_H = 1920;
const PAPER = '#f1ead8';
const INK = '#2a251d';
const INK_SOFT = '#4a4336';
const INK_QUIET = '#6b5d47';
const ACCENT = '#b3121b';
const WHITE = '#fffdf6';
const SANS = '"Ubuntu Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"Ubuntu Sans Mono", ui-monospace, Menlo, Consolas, monospace';

export const SCRAPBOOK_SIZE = { w: W, h: H };
/** Stories cover the first and last ~190px with their own UI. Nothing of ours goes there. */
export const SCRAPBOOK_SAFE = 190;
export const SCRAPBOOK_ROTATION = -2.5;

const BASE = 1080;                       // the layout is drawn at this width and scaled from it
const MARGIN = 96;
const BORDER = 44;                       // the white border on three sides of the Polaroid
const STRIP = 168;                       // ... and the wider strip at the bottom
const TAPE_W = 190, TAPE_H = 52;
const FOOTER_ROTATION = -1.2;           // the label is stuck on very slightly askew

const r2 = (v) => Math.round(v * 100) / 100;

/**
 * Every block of the card, as named rectangles, for a W x H canvas.
 * Pure: no DOM, no fonts, no measurements. The polaroid rect is its
 * axis-aligned footprint AFTER the -2.5deg rotation, so collision checks
 * against it are honest. `frame`, `photo` and `caption` are in the
 * unrotated Polaroid's own coordinate space (that is how they are drawn).
 */
export function scrapbookLayout(W = 1080, H = 1920) {
  const sx = W / BASE, sy = H / BASE_H;
  const s = Math.min(sx, sy);
  const R = (x, y, w, h) => ({ x: r2(x * sx), y: r2(y * sy), w: r2(w * sx), h: r2(h * sy) });

  const frame = R(180, 208, 720, 844);
  const photo = R(180 + BORDER, 208 + BORDER, 720 - BORDER * 2, 844 - BORDER - STRIP);
  const caption = R(180 + BORDER, 208 + 844 - STRIP + 18, 720 - BORDER * 2, STRIP - 36);

  const rad = (Math.abs(SCRAPBOOK_ROTATION) * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  const cx = frame.x + frame.w / 2, cy = frame.y + frame.h / 2;
  const bw = frame.w * cos + frame.h * sin;
  const bh = frame.w * sin + frame.h * cos;
  const polaroid = { x: r2(cx - bw / 2), y: r2(cy - bh / 2), w: r2(bw), h: r2(bh), rotation: SCRAPBOOK_ROTATION };

  const name = { ...R(MARGIN, 1156, W - MARGIN * 2, 128), size: r2(120 * s) };
  const handle = { ...R(MARGIN, 1302, W - MARGIN * 2, 46), size: r2(34 * s) };
  const bio = { ...R(MARGIN, 1382, W - MARGIN * 2, 168), size: r2(40 * s), lineHeight: r2(56 * s), maxLines: 3 };
  const nowPlaying = { ...R(MARGIN, 1584, W - MARGIN * 2, 56), size: r2(34 * s) };
  /* The label strip is the footer. It is the width of the text band, but the
     tape itself is only as wide as its text; the rect is the room it may use. */
  const footer = { ...R(MARGIN, 1662, W - MARGIN * 2, 52), size: r2(26 * s), rotation: FOOTER_ROTATION };

  return {
    w: W, h: H, margin: r2(MARGIN * s), safe: r2(SCRAPBOOK_SAFE * sy),
    rotation: SCRAPBOOK_ROTATION,
    polaroid, frame, photo, caption,
    name, handle, bio, nowPlaying, footer,
    captionSize: r2(36 * s),
  };
}

/* ------------------------------------------------------------ small maths */

const n2 = (v) => Math.round(v * 100) / 100;

/** Deterministic PRNG (mulberry32). The paper and the tape use fixed seeds, so the card is identical every render. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function ellipsize(g, text, maxW) {
  const s = String(text || '');
  if (g.measureText(s).width <= maxW) return s;
  let out = s;
  while (out && g.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
  return `${out.trimEnd()}…`;
}

function wrapText(g, text, maxW, maxLines) {
  if (!(maxLines > 0)) return [];
  const out = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (g.measureText(w).width > maxW && w.length > 1) {
        let i = w.length;
        while (i > 1 && g.measureText(w.slice(0, i)).width > maxW) i--;
        if (line) { out.push(line); line = ''; }
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      const next = line ? `${line} ${w}` : w;
      if (g.measureText(next).width <= maxW) line = next;
      else { if (line) out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  if (out.length > maxLines) {
    out.length = maxLines;
    let last = out[maxLines - 1];
    while (last && g.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    out[maxLines - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

/** Shrinks a single line until it fits, then ellipsizes. Returns the size actually used. */
function fitLine(g, text, maxW, weight, size, minSize, family, style = '') {
  let px = Math.round(size);
  const font = () => `${style ? `${style} ` : ''}${weight} ${px}px ${family}`;
  g.font = font();
  while (px > minSize && g.measureText(text).width > maxW) { px -= 2; g.font = font(); }
  return { text: ellipsize(g, text, maxW), size: px, font: font() };
}

function trackedWidth(g, text, spacing) {
  const chars = [...String(text || '')];
  if (!chars.length) return 0;
  let w = 0;
  for (const ch of chars) w += g.measureText(ch).width;
  return w + spacing * (chars.length - 1);
}

function tracked(g, text, x, baseline, spacing) {
  let cx = x;
  for (const ch of [...String(text || '')]) {
    g.fillText(ch, cx, baseline);
    cx += g.measureText(ch).width + spacing;
  }
  return cx - spacing - x;
}

/* ------------------------------------------------------------- painting */

function drawPaper(g, w, h) {
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  const rnd = seeded(0x5eed5);
  const step = 6;
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (rnd() > 0.42) continue;
      const px = x + rnd() * step - 0.5;
      const py = y + rnd() * step - 0.5;
      const a = 0.018 + rnd() * 0.045;
      g.fillStyle = rnd() < 0.68 ? `rgba(96,80,52,${n2(a)})` : `rgba(255,252,240,${n2(a * 1.7)})`;
      const size = rnd() < 0.88 ? 1 : 2;
      g.fillRect(px, py, size, size);
    }
  }
  /* a few fibres, long and faint, so the paper is not just evenly speckled */
  g.lineWidth = 0.7;
  for (let i = 0; i < 80; i++) {
    const x = rnd() * w, y = rnd() * h, len = 4 + rnd() * 9, a = 0.02 + rnd() * 0.035;
    g.strokeStyle = `rgba(96,78,48,${n2(a)})`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + len, y + (rnd() - 0.5) * 3);
    g.stroke();
  }
}

function drawCover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

function grain(g, x, y, w, h, seed, count) {
  const rnd = seeded(seed);
  for (let i = 0; i < count; i++) {
    const a = 0.025 + rnd() * 0.05;
    g.fillStyle = rnd() < 0.55 ? `rgba(28,20,8,${n2(a)})` : `rgba(255,248,232,${n2(a * 1.15)})`;
    g.fillRect(x + rnd() * w, y + rnd() * h, 1, 1);
  }
}

/** Torn ends: an 8-notch edge on both short sides. Same seed per tape, so it never flickers. */
function tapePath(g, w, h, rnd) {
  const hw = w / 2, hh = h / 2, n = 8;
  g.beginPath();
  g.moveTo(-hw + 1, -hh);
  g.lineTo(hw - 1, -hh);
  for (let i = 1; i <= n; i++) g.lineTo(hw + (rnd() * 4 - (i % 2 ? 1 : 3)), -hh + (h * i) / n);
  g.lineTo(-hw + 1, hh);
  for (let i = n - 1; i >= 0; i--) g.lineTo(-hw + (rnd() * 4 - (i % 2 ? 1 : 3)), -hh + (h * i) / n);
  g.closePath();
}

function drawTape(g, cx, cy, w, h, deg, seed) {
  const rnd = seeded(seed);
  g.save();
  g.translate(cx, cy);
  g.rotate((deg * Math.PI) / 180);
  g.save();
  g.shadowColor = 'rgba(58,44,22,0.20)';
  g.shadowBlur = 9;
  g.shadowOffsetY = 3;
  g.fillStyle = 'rgba(252,246,229,0.62)';
  tapePath(g, w, h, rnd);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(-w / 2 + 3, -h / 2 + 1.5);
  g.lineTo(w / 2 - 3, -h / 2 + 1.5);
  g.stroke();
  g.fillStyle = 'rgba(120,100,64,0.06)';
  g.fillRect(-w / 2 + 4, h / 2 - 7, w - 8, 4);
  g.restore();
}

/** A white die-cut outline behind a transparent sticker, without ctx.filter (Safari does not have it). */
function drawSticker(g, img, w, h) {
  const pad = 6;
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w + pad * 2));
  c.height = Math.max(1, Math.ceil(h + pad * 2));
  const sg = c.getContext('2d');
  sg.imageSmoothingQuality = 'high';
  sg.drawImage(img, pad, pad, w, h);
  sg.globalCompositeOperation = 'source-in';
  sg.fillStyle = '#fffdf6';
  sg.fillRect(0, 0, c.width, c.height);

  const r = 4;
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]];
  for (const [dx, dy] of dirs) g.drawImage(c, -w / 2 + dx * r, -h / 2 + dy * r, c.width, c.height);
  g.drawImage(img, -w / 2, -h / 2, w, h);
}

function loadImage(src) {
  return new Promise((res) => {
    if (!src) return res(null);
    if (typeof src === 'object') return res(src.width ? src : null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
  });
}

const footerTextOf = (url, handle) => {
  const raw = String(url || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (raw) return raw;
  const h = String(handle || '').trim().replace(/^@/, '');
  return h ? `app.fiiyou.online/${h}` : 'app.fiiyou.online';
};

/**
 * Draws the card and returns the 1080 x 1920 canvas.
 *
 * @param name      display name, 120px (shrinks to 84px for very long names)
 * @param handle    @handle, mono, 34px
 * @param bio       body, 40px, at most 3 lines, ellipsized
 * @param track     now playing title
 * @param artist    now playing artist
 * @param photoSrc  portrait URL / Image / ImageBitmap; null draws a paper placeholder
 * @param stickers  [{ src | img, x, y, w, h, rotation, z, unit }]; x/y/w/h are
 *                  canvas pixels, or profile units (1/1000 of 1000px) when unit === 'u'
 * @param footerUrl the URL on the label strip, e.g. 'app.fiiyou.online/dalin'
 * @param caption   the italic line in the Polaroid strip (default 'me, lately.')
 */
export async function renderScrapbook({
  name = '', handle = '', bio = '', track = '', artist = '',
  photoSrc = null, stickers = [], footerUrl = '', caption = 'me, lately.',
} = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  try {
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load(`800 120px ${SANS}`),
      document.fonts.load(`italic 500 36px ${SANS}`),
      document.fonts.load(`400 40px ${SANS}`),
      document.fonts.load(`600 34px ${SANS}`),
      document.fonts.load(`600 26px ${MONO}`),
      document.fonts.load(`600 22px ${MONO}`),
    ]);
  } catch { /* fonts are best effort; the stack falls back cleanly */ }

  const L = scrapbookLayout(W, H);
  const [photo, ...stickerImgs] = await Promise.all([
    loadImage(photoSrc),
    ...stickers.map((s) => loadImage(s && (s.img || s.src))),
  ]);

  drawPaper(g, W, H);

  /* ---- the Polaroid, in its own rotated frame ---- */
  const f = L.frame;
  const halfW = f.w / 2, halfH = f.h / 2;
  g.save();
  g.translate(f.x + halfW, f.y + halfH);
  g.rotate((SCRAPBOOK_ROTATION * Math.PI) / 180);

  g.save();
  g.shadowColor = 'rgba(61,45,20,0.30)';
  g.shadowBlur = 44;
  g.shadowOffsetY = 20;
  g.fillStyle = WHITE;
  roundRect(g, -halfW, -halfH, f.w, f.h, 3);
  g.fill();
  g.restore();

  const px = -halfW + BORDER, py = -halfH + BORDER;
  const pw = f.w - BORDER * 2, ph = f.h - BORDER - STRIP;

  g.save();
  g.beginPath();
  g.rect(px, py, pw, ph);
  g.clip();
  if (photo) {
    drawCover(g, photo, px, py, pw, ph);
    g.fillStyle = 'rgba(241,234,216,0.09)';          // one warm wash, nothing fancy
    g.fillRect(px, py, pw, ph);
  } else {
    g.fillStyle = '#d9ccb2';
    g.fillRect(px, py, pw, ph);
    g.font = `600 ${Math.round(pw * 0.041)}px ${MONO}`;
    g.fillStyle = 'rgba(74,61,39,0.42)';
    const emptyLabel = 'NO PHOTO YET';
    const emptyTrack = pw * 0.008;
    const emptyW = trackedWidth(g, emptyLabel, emptyTrack);
    tracked(g, emptyLabel, px + (pw - emptyW) / 2, py + ph / 2 + pw * 0.014, emptyTrack);
  }
  grain(g, px, py, pw, ph, 0xc0ffee, 1500);
  g.restore();
  g.strokeStyle = 'rgba(52,40,20,0.14)';
  g.lineWidth = 1;
  g.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);

  /* the caption is set like a pencil note, with a small hand-drawn rule under it */
  const capBaseline = -halfH + f.h - STRIP + STRIP / 2 + L.captionSize * 0.35;
  g.font = `italic 500 ${L.captionSize}px ${SANS}`;
  g.fillStyle = '#40392c';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (caption) {
    const cap = ellipsize(g, caption, pw - 8);
    g.fillText(cap, px, capBaseline);
    const cw = Math.min(g.measureText(cap).width, pw - 8);
    const uy = capBaseline + 12;
    g.strokeStyle = 'rgba(110,94,66,0.42)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(px, uy);
    g.quadraticCurveTo(px + cw * 0.35, uy - 2.2, px + cw * 0.72, uy + 0.6);
    g.quadraticCurveTo(px + cw * 0.88, uy + 1.8, px + cw, uy - 0.8);
    g.stroke();
  }

  const tapeScale = f.w / 720;
  drawTape(g, -halfW + 30 * tapeScale, -halfH + 4 * tapeScale, TAPE_W * tapeScale, TAPE_H * tapeScale, -38, 11);
  drawTape(g, halfW - 30 * tapeScale, -halfH + 4 * tapeScale, TAPE_W * tapeScale, TAPE_H * tapeScale, 38, 29);
  g.restore();

  /* ---- name / handle / bio ---- */
  const nameText = String(name || '').trim() || 'Your name';
  const nf = fitLine(g, nameText, L.name.w, 800, L.name.size, 84, SANS);
  g.font = nf.font;
  g.fillStyle = INK;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.fillText(nf.text, L.name.x, L.name.y + L.name.h / 2 + nf.size * 0.36);

  const handleText = String(handle || '').trim();
  if (handleText) {
    const hf = fitLine(g, handleText.startsWith('@') ? handleText : `@${handleText}`, L.handle.w, 500, L.handle.size, 26, MONO);
    g.font = hf.font;
    g.fillStyle = INK_QUIET;
    g.fillText(hf.text, L.handle.x, L.handle.y + L.handle.h / 2 + hf.size * 0.36);
  }

  const bioText = String(bio || '').trim();
  if (bioText) {
    g.font = `400 ${L.bio.size}px ${SANS}`;
    g.fillStyle = INK_SOFT;
    const lines = wrapText(g, bioText, L.bio.w, L.bio.maxLines);
    /* the three-line box is fixed, so a two-line bio is centred in it rather
       than leaving all the slack above the now-playing line */
    const groupH = lines.length * L.bio.lineHeight;
    const top = L.bio.y + (L.bio.h - groupH) / 2;
    lines.forEach((line, i) => {
      if (line) g.fillText(line, L.bio.x, top + L.bio.size * 1.05 + i * L.bio.lineHeight);
    });
  }

  /* ---- now playing, with a three-bar mark in the accent ---- */
  const nowBase = L.nowPlaying.y + L.nowPlaying.h / 2 + L.nowPlaying.size * 0.36;
  const barX = L.nowPlaying.x;
  const bars = [0.52, 0.92, 0.64, 1];
  bars.forEach((k, i) => {
    g.fillStyle = ACCENT;
    const bh = Math.round(L.nowPlaying.size * 0.72 * k);
    g.fillRect(barX + i * 8, nowBase - bh, 5, bh);
  });
  g.font = `600 ${L.nowPlaying.size * 0.65}px ${MONO}`;
  g.fillStyle = '#8b7a5c';
  const labelW = tracked(g, 'NOW PLAYING', barX + 44, nowBase, 3);
  const trackX = barX + 44 + labelW + 28;
  const trackMax = L.nowPlaying.x + L.nowPlaying.w - trackX;

  const trackName = String(track || '').trim();
  const artistName = String(artist || '').trim();
  if (trackName) {
    /* The artist is the first thing to go: a dangling em dash is worse than a
       track title that simply runs to the ellipsis. */
    g.font = `600 ${L.nowPlaying.size}px ${SANS}`;
    let line = artistName ? `${trackName} — ${artistName}` : trackName;
    if (g.measureText(line).width > trackMax) line = trackName;
    const tf = fitLine(g, line, trackMax, 600, L.nowPlaying.size, 24, SANS);
    g.font = tf.font;
    g.fillStyle = INK;
    g.fillText(tf.text, trackX, nowBase);
  } else {
    g.font = `italic 400 ${L.nowPlaying.size * 0.85}px ${SANS}`;
    g.fillStyle = '#8b7a5c';
    g.fillText('Nothing on repeat', trackX, nowBase);
  }

  /* ---- the footer is a label-maker strip, taped onto the page ---- */
  {
    const text = footerTextOf(footerUrl, handle);
    let size = L.footer.size;
    const spacing = 2;
    const maxText = L.footer.w - 56;
    const fontAt = (sz) => `600 ${sz}px ${MONO}`;
    g.font = fontAt(size);
    while (size > 18 && trackedWidth(g, text, spacing) > maxText) {
      size -= 1;
      g.font = fontAt(size);
    }
    let label = text;
    while (label && trackedWidth(g, label, spacing) > maxText) label = label.slice(0, -1);
    if (label !== text) label = `${label.trimEnd()}…`;
    const tw = trackedWidth(g, label, spacing);
    const stripW = Math.min(L.footer.w, Math.round(tw + 56));
    const stripH = L.footer.h;

    g.save();
    g.translate(L.footer.x, L.footer.y + L.footer.h / 2);
    g.rotate((FOOTER_ROTATION * Math.PI) / 180);
    g.save();
    g.shadowColor = 'rgba(52,38,16,0.28)';
    g.shadowBlur = 10;
    g.shadowOffsetY = 3;
    g.fillStyle = '#332e26';
    roundRect(g, 0, -stripH / 2, stripW, stripH, 2);
    g.fill();
    g.restore();
    g.strokeStyle = 'rgba(255,250,238,0.13)';
    g.lineWidth = 1;
    roundRect(g, 0.5, -stripH / 2 + 0.5, stripW - 1, stripH - 1, 2);
    g.stroke();

    const base = size * 0.36;
    g.font = fontAt(size);
    g.fillStyle = 'rgba(255,255,255,0.16)';
    tracked(g, label, 28, base + 1, spacing);
    g.fillStyle = '#f2ebd9';
    tracked(g, label, 28, base, spacing);
    g.restore();
  }

  /* ---- stickers keep their profile position, on top, with a white die-cut edge ---- */
  stickers
    .map((s, i) => ({ s, im: stickerImgs[i] }))
    .filter(({ s, im }) => s && im)
    .sort((a, b) => ((a.s.z || 0) - (b.s.z || 0)))
    .forEach(({ s, im }) => {
      const k = s.unit === 'u' ? W / 1000 : 1;
      const sw = Number(s.w) * k, sh = Number(s.h) * k;
      if (!(sw > 0 && sh > 0)) return;
      const cx = Number(s.x) * k + sw / 2;
      const cy = Number(s.y) * k + sh / 2;
      if (cx < -sw || cx > W + sw || cy < -sh || cy > H + sh) return;
      g.save();
      g.translate(cx, cy);
      g.rotate(((Number(s.rotation) || 0) * Math.PI) / 180);
      drawSticker(g, im, sw, sh);
      g.restore();
    });

  return canvas;
}
