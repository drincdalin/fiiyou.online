/* ======================================================================
   window.js: "Window", one 1080 x 1920 (9:16) share card.

   The card is a desktop, not a poster: a flat teal screen, a folder in the
   top-left corner labelled with the handle, and one window holding the
   profile. The window is the whole picture — a 2px outset bevel, a blue title
   bar with the name in white and three vector system buttons, the photo in a
   sunken well, the track in a raised media strip, the bio in a sunken white
   text well, and a browser-style status line along the bottom of the frame
   that carries the address.

   There is no separate brand footer and no logo: the footer IS the window's
   status line, the way a browser puts the address at the bottom of its own
   chrome. "Done" sits in the left pane, the URL is right-aligned in the pane
   beside it, and the whole line stays inside the story safe area.

   The rules that keep it from looking like a costume:
     * two pixels, everywhere. Every bevel, groove, divider and icon stroke is
       drawn on the pixel grid at an even width, so nothing is half-lit.
     * no gradients and no blur inside the card: the only shading is the
       bevel, and the desktop behind it is one solid colour.
     * one column. Photo, player and bio share the same left edge, the same
       right edge and the same 24px gutter, and the title bar and status line
       share the frame's inner width.
     * text is centred on its capitals (actualBoundingBoxAscent), never on the
       line box, and the bio is ellipsized at a fixed four lines rather than
       shrunk to fit.

   Only the two faces the app already ships are used: Ubuntu Sans for the
   body, Ubuntu Sans Mono for the desktop label. No font file is loaded here.
   ====================================================================== */

export const WINDOW_SIZE = { w: 1080, h: 1920 };

/* ---- geometry: the 9:16 design, in whole pixels at 1080 wide ------------ */
const DESIGN_W = 1080;
const MARGIN = 40;              // desktop margin on either side of the window
const ICON_Y = 190, ICON_W = 88, ICON_H = 72;
const WINDOW_Y = 320;           // below the desktop icon, inside the safe area
const BOTTOM_MARGIN = 200;      // the window's last edge sits this far off the canvas bottom
const TITLE_H = 96;
const PAD = 24;                 // body padding, and the gutter between blocks
const PLAYER_H = 176;
const BIO_H = 240;              // 4px of bevel + 4 lines at 48px + 22px padding
const STATUS_H = 84;
const STATUS_CELL = 200;        // the "Done" pane; everything right of it is the address pane
const MIN_PHOTO_H = 160;        // only reached on a canvas shorter than 9:16

/* ---- palette ------------------------------------------------------------ */
const TEAL = '#008080';         // the desktop
const FACE = '#c0c0c0';         // window body, buttons, status line
const TITLE_BLUE = '#000080';   // title bar, the played part of the track
const INK = '#121212';          // text drawn on the face
const SOFT = '#3a3a3a';         // secondary text on the face
const BEVEL_LIGHT = '#ffffff';
const BEVEL_DARK = '#000000';
const BEVEL_MID = '#6b6b6b';

const SANS = '"Ubuntu Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = '"Ubuntu Sans Mono", ui-monospace, Menlo, Consolas, monospace';

/* ======================================================================
   windowLayout: every block of the card, measured before anything is drawn.

   Pure maths, no canvas and no DOM, so it is tested directly. Anchors are
   chosen bottom-up: the window's last edge keeps 200px to the canvas bottom,
   the status line sits inside the frame above it, and the photo takes
   whatever is left between the title bar and the status line. The photo is
   the one block that gives way on a shorter canvas; every other block keeps
   its designed size, so nothing is ever squeezed.

   The `footer` rectangle is the address pane of the status line — the footer
   lives inside the window now, not under it.
   ====================================================================== */
export function windowLayout(W = WINDOW_SIZE.w, H = WINDOW_SIZE.h) {
  const k = W / DESIGN_W;
  const px = (v) => Math.round(v * k);

  const x = px(MARGIN), w = W - x * 2;
  const bevelT = px(2);
  const titleH = px(TITLE_H), pad = px(PAD), playerH = px(PLAYER_H), bioH = px(BIO_H);
  const statusH = px(STATUS_H);
  const winY = px(WINDOW_Y);
  const bodyY = winY + bevelT + titleH;

  const bodyRoom = (H - px(BOTTOM_MARGIN) - bevelT - statusH) - bodyY;
  const photoH = Math.max(px(MIN_PHOTO_H), bodyRoom - (pad * 4 + playerH + bioH));

  const bodyH = pad * 4 + photoH + playerH + bioH;
  const winH = bevelT * 2 + titleH + bodyH + statusH;

  const body = { x: x + bevelT, y: bodyY, w: w - bevelT * 2, h: bodyH };
  const column = (y, h) => ({ x: body.x + pad, y, w: body.w - pad * 2, h });

  const photo = column(body.y + pad, photoH);
  const player = column(photo.y + photo.h + pad, playerH);
  const bio = column(player.y + player.h + pad, bioH);

  const status = { x: x + bevelT, y: body.y + bodyH, w: w - bevelT * 2, h: statusH };
  const cell = px(STATUS_CELL);

  return {
    w: W, h: H,
    desktop: { x: 0, y: 0, w: W, h: H },
    window: { x, y: winY, w, h: winH },
    titleBar: { x: x + bevelT, y: winY + bevelT, w: w - bevelT * 2, h: titleH },
    body,
    photo, player, bio,
    status,
    footer: { x: status.x + cell + 2, y: status.y + 2, w: status.w - cell - 4, h: status.h - 4 },
    icon: { x, y: px(ICON_Y), w: px(ICON_W), h: px(ICON_H) },
  };
}

/* ------------------------------------------------------------- primitives */

const loadImg = (src) => new Promise((res) => {
  if (!src) return res(null);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => res(img);
  img.onerror = () => res(null);
  img.src = src;
});

async function loadFonts() {
  try {
    if (!document.fonts) return;
    await document.fonts.ready;
    await Promise.all([
      document.fonts.load(`700 40px ${SANS}`),
      document.fonts.load(`500 34px ${SANS}`),
      document.fonts.load(`600 26px ${MONO}`),
    ]);
  } catch { /* fonts are best effort, here as everywhere else */ }
}

/** One 1px edge ring: light along the top and left, dark along the bottom and right. */
function edges(g, x, y, w, h, light, dark) {
  g.fillStyle = light;
  g.fillRect(x, y, w, 1); g.fillRect(x, y + 1, 1, h - 1);
  g.fillStyle = dark;
  g.fillRect(x, y + h - 1, w, 1); g.fillRect(x + w - 1, y, 1, h - 1);
}

/** The 2px bevel: raised (white/black outside, white/grey inside) or sunken (the reverse). */
function bevel(g, x, y, w, h, raised = true) {
  if (w < 4 || h < 4) return;
  edges(g, x, y, w, h, raised ? BEVEL_LIGHT : BEVEL_MID, raised ? BEVEL_DARK : BEVEL_LIGHT);
  edges(g, x + 1, y + 1, w - 2, h - 2, raised ? BEVEL_LIGHT : BEVEL_DARK, raised ? BEVEL_MID : BEVEL_LIGHT);
}

function drawCover(g, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  g.drawImage(img, Math.round(x + (w - dw) / 2), Math.round(y + (h - dh) / 2), Math.round(dw), Math.round(dh));
}

/** The placeholder is the old transparency checker, not a grey box: it reads as "no image" instantly. */
function checker(g, x, y, w, h, cell = 12) {
  g.fillStyle = '#a2a2a2';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#b0b0b0';
  for (let row = 0, j = 0; row < h; row += cell, j++) {
    for (let col = (j % 2) * cell; col < w; col += cell * 2) {
      g.fillRect(x + col, y + row, Math.min(cell, w - col), Math.min(cell, h - row));
    }
  }
}

/** Cap height of a font, so text is centred on its capitals rather than on its line box. */
function capOf(g, font) {
  g.font = font;
  const measured = g.measureText('H').actualBoundingBoxAscent;
  const px = parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1]) || 30;
  return measured || px * 0.72;
}

function put(g, value, x, cy, font, color, align = 'left') {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.fillText(value, x, cy + capOf(g, font) / 2);
}

function ellipsize(g, text, maxW) {
  const s = String(text || '');
  if (g.measureText(s).width <= maxW) return s;
  let cut = s;
  while (cut && g.measureText(`${cut}…`).width > maxW) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Wraps into at most `maxLines` lines and ellipsizes the last one when text is left over. */
function wrapLines(g, text, maxW, maxLines) {
  if (!(maxLines > 0)) return [];
  const out = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (g.measureText(word).width > maxW && word.length > 1) {
        let i = word.length;
        while (i > 1 && g.measureText(word.slice(0, i)).width > maxW) i--;
        if (line) { out.push(line); line = ''; }
        out.push(word.slice(0, i));
        word = word.slice(i);
      }
      const next = line ? `${line} ${word}` : word;
      if (g.measureText(next).width <= maxW) line = next;
      else { if (line) out.push(line); line = word; }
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

/* ------------------------------------------------------------- the pieces */

/** Window buttons: the three glyphs are drawn inside boxes and centred on the box. */
function paintMinimise(g, cx, cy) {
  g.fillStyle = INK;
  g.fillRect(Math.round(cx) - 11, Math.round(cy) + 8, 22, 4);
}

function paintMaximise(g, cx, cy) {
  const x = Math.round(cx) - 11, y = Math.round(cy) - 9;
  g.fillStyle = INK;
  g.fillRect(x, y, 22, 4);              // the heavier top edge the icon has always had
  g.fillRect(x, y + 4, 3, 14);
  g.fillRect(x + 19, y + 4, 3, 14);
  g.fillRect(x, y + 15, 22, 3);
}

function paintClose(g, cx, cy) {
  const r = 8;
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r);
  g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r);
  g.stroke();
}

/** The folder at the top-left of the desktop, with the handle beneath it as the icon label. */
function paintIcon(g, box, handle) {
  const { x, y, w, h } = box;

  g.save();
  g.lineJoin = 'miter';
  g.lineWidth = 3;
  g.strokeStyle = '#3a2904';
  g.beginPath();                          // the silhouette: tab first, then the face
  g.moveTo(x, y + h);
  g.lineTo(x, y + 9);
  g.lineTo(x + 38, y + 9);
  g.lineTo(x + 47, y + 19);
  g.lineTo(x + w, y + 19);
  g.lineTo(x + w, y + h);
  g.closePath();
  g.fillStyle = '#e1a21d';
  g.fill(); g.stroke();
  g.beginPath();                          // the front panel, one shade lighter, meeting the outline
  g.moveTo(x + 2, y + 31);
  g.lineTo(x + w - 2, y + 31);
  g.lineTo(x + w - 2, y + h - 2);
  g.lineTo(x + 2, y + h - 2);
  g.closePath();
  g.fillStyle = '#ffd35c';
  g.fill();
  g.fillStyle = '#3a2904';                 // the fold, one hard 3px line across the panel
  g.fillRect(x + 2, y + 31, w - 4, 3);
  g.restore();

  const raw = String(handle || '').trim();
  if (!raw) return;
  const label = raw.startsWith('@') ? raw : `@${raw}`;
  const font = `600 26px ${MONO}`;
  g.font = font;
  const text = ellipsize(g, label, w + 56);   // the label may run past the folder, never past the edge
  const cx = x + w / 2, cy = y + h + 23;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const base = cy + capOf(g, font) / 2;
  g.fillStyle = 'rgba(0,0,0,0.55)';           // the hard 1px drop shadow of a desktop label
  g.fillText(text, cx + 1, base + 1);
  g.fillStyle = '#ffffff';
  g.fillText(text, cx, base);
}

function paintPhotoWell(g, r, photo) {
  bevel(g, r.x, r.y, r.w, r.h, false);
  const ix = r.x + 2, iy = r.y + 2, iw = r.w - 4, ih = r.h - 4;
  g.save();
  g.beginPath(); g.rect(ix, iy, iw, ih); g.clip();
  if (photo) drawCover(g, photo, ix, iy, iw, ih);
  else {
    checker(g, ix, iy, iw, ih);
    put(g, 'NO PHOTO', ix + iw / 2, iy + ih / 2, `600 24px ${MONO}`, '#6e6e6e', 'center');
  }
  g.restore();
}

function paintPlayer(g, r, { track, artist, photo, playing }) {
  g.fillStyle = FACE;
  g.fillRect(r.x, r.y, r.w, r.h);
  bevel(g, r.x, r.y, r.w, r.h, true);

  const PAD = 20;
  const COV = 116, PLAY = 64;

  /* ---- cover art: the photo, cropped square in its own well ---- */
  const covX = r.x + PAD, covY = r.y + Math.round((r.h - COV) / 2);
  bevel(g, covX, covY, COV, COV, false);
  g.save();
  g.beginPath(); g.rect(covX + 2, covY + 2, COV - 4, COV - 4); g.clip();
  if (photo) drawCover(g, photo, covX + 2, covY + 2, COV - 4, COV - 4);
  else {
    g.fillStyle = TITLE_BLUE;
    g.fillRect(covX + 2, covY + 2, COV - 4, COV - 4);
    put(g, '♪', covX + COV / 2, covY + COV / 2, `700 48px ${SANS}`, '#ffffff', 'center');
  }
  g.restore();

  /* ---- the track, one column wide, with the transport on the right ---- */
  const playX = r.x + r.w - PAD - PLAY;
  const textX = covX + COV + 22;
  const textW = playX - 24 - textX;
  const titleFont = `700 34px ${SANS}`;
  const artistFont = `500 25px ${SANS}`;

  g.font = titleFont;
  put(g, ellipsize(g, track || 'Untitled', textW), textX, r.y + 50, titleFont, INK);
  g.font = artistFont;
  put(g, ellipsize(g, artist || '', textW), textX, r.y + 96, artistFont, SOFT);

  /* ---- progress: a sunken track, filled to a mark, with a raised thumb on it ---- */
  const trackY = r.y + 132, trackH = 12, THUMB_W = 20, THUMB_H = 26;
  bevel(g, textX, trackY, textW, trackH, false);
  const innerX = textX + 2, innerY = trackY + 2, innerW = textW - 4, innerH = trackH - 4;
  const played = Math.round(innerW * 0.38);
  g.fillStyle = TITLE_BLUE;
  g.fillRect(innerX, innerY, played, innerH);
  const thumbX = innerX + played - Math.round(THUMB_W / 2);
  const thumbY = trackY + Math.round(trackH / 2) - Math.round(THUMB_H / 2);
  g.fillStyle = FACE;
  g.fillRect(thumbX, thumbY, THUMB_W, THUMB_H);
  bevel(g, thumbX, thumbY, THUMB_W, THUMB_H, true);

  /* ---- the play button: one raised box, the glyph centred inside it ---- */
  const playY = r.y + Math.round((r.h - PLAY) / 2);
  g.fillStyle = FACE;
  g.fillRect(playX, playY, PLAY, PLAY);
  bevel(g, playX, playY, PLAY, PLAY, true);
  const bcx = Math.round(playX + PLAY / 2), bcy = Math.round(playY + PLAY / 2);
  g.fillStyle = INK;
  if (playing) {
    g.fillRect(bcx - 9, bcy - 13, 7, 26);
    g.fillRect(bcx + 2, bcy - 13, 7, 26);
  } else {
    g.beginPath();
    g.moveTo(bcx - 11, bcy - 13);          // bounding box centred, not centroid
    g.lineTo(bcx + 11, bcy);
    g.lineTo(bcx - 11, bcy + 13);
    g.closePath();
    g.fill();
  }
}

function paintBio(g, r, bio) {
  g.fillStyle = '#ffffff';
  g.fillRect(r.x, r.y, r.w, r.h);
  bevel(g, r.x, r.y, r.w, r.h, false);

  const font = `500 34px ${SANS}`;
  const LH = 48, PAD = 22, MAX_LINES = 4;
  g.font = font;
  const lines = wrapLines(g, String(bio || '').trim(), r.w - 4 - PAD * 2, MAX_LINES);
  lines.forEach((line, i) => {
    if (line) put(g, line, r.x + 2 + PAD, r.y + 2 + PAD + LH / 2 + i * LH, font, INK);
  });
}

/**
 * The footer: a browser status line inside the window. "Done" in the left
 * pane, the address right-aligned in the pane beside it, both on the same
 * baseline and both in the body face at a size that reads on a phone.
 */
function paintStatus(g, r, footer, url) {
  g.fillStyle = FACE;
  g.fillRect(r.x, r.y, r.w, r.h);
  // the status line is flush with the frame on three sides, so it only needs the
  // carved groove that separates it from the body — no second bevel, no double edge
  g.fillStyle = BEVEL_MID;
  g.fillRect(r.x, r.y, r.w, 1);
  g.fillStyle = BEVEL_LIGHT;
  g.fillRect(r.x, r.y + 1, r.w, 1);

  const PAD = 24, cy = r.y + r.h / 2;
  const stateFont = `500 28px ${SANS}`;
  put(g, 'Done', r.x + PAD, cy, stateFont, SOFT);

  const divider = footer.x - 2;
  g.fillStyle = BEVEL_MID;
  g.fillRect(divider, r.y + 6, 1, r.h - 12);
  g.fillStyle = BEVEL_LIGHT;
  g.fillRect(divider + 1, r.y + 6, 1, r.h - 12);

  const value = String(url || '');
  if (!value) return;
  const urlFont = `500 32px ${SANS}`;
  const right = r.x + r.w - PAD;                 // the same right edge as the photo and the player
  g.font = urlFont;
  put(g, ellipsize(g, value, right - (footer.x + PAD)), right, cy, urlFont, INK, 'right');
}

/* ------------------------------------------------------------------- main */

/**
 * Draws the card and returns the canvas. Async because the photo has to load
 * before it can be cropped; the layout itself is sync and pure (windowLayout).
 *
 * @param name       the line in the title bar, white bold (ellipsized, never wrapped)
 * @param handle     the desktop icon's label, drawn as @handle
 * @param bio        the text well under the photo: up to 4 lines, then an ellipsis
 * @param track      the media strip's title
 * @param artist     the media strip's second line
 * @param photoSrc   the photo, cropped by cover into the well and reused as the cover art
 * @param footerUrl  the address in the window's status line, right pane
 * @param playing    false (the default) draws the play triangle, true the pause glyph
 */
export async function renderWindow({
  name = '', handle = '', bio = '', track = '', artist = '',
  photoSrc = null, footerUrl = '', playing = false,
} = {}) {
  const { w: W, h: H } = WINDOW_SIZE;
  const L = windowLayout(W, H);

  await loadFonts();
  const photo = await loadImg(photoSrc);

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';

  /* ---- the desktop: one flat colour ---- */
  g.fillStyle = TEAL;
  g.fillRect(0, 0, W, H);

  /* ---- the icon that names the profile ---- */
  paintIcon(g, L.icon, handle);

  /* ---- the window ---- */
  const win = L.window, title = L.titleBar;
  g.fillStyle = FACE;
  g.fillRect(win.x, win.y, win.w, win.h);
  bevel(g, win.x, win.y, win.w, win.h, true);

  /* title bar: flat blue, the name left, three buttons right, each centred on its box */
  g.fillStyle = TITLE_BLUE;
  g.fillRect(title.x, title.y, title.w, title.h);

  const BW = 64, BH = 52, GAP = 8, INSET = 24;
  const by = title.y + Math.round((title.h - BH) / 2);
  const lastX = title.x + title.w - INSET - BW;
  const boxes = [lastX - (BW + GAP) * 2, lastX - (BW + GAP), lastX];

  const nameFont = `700 40px ${SANS}`;
  g.font = nameFont;
  const nameText = String(name || '').trim() || 'untitled';
  const nameRoom = boxes[0] - 24 - (title.x + PAD);
  put(g, ellipsize(g, nameText, nameRoom), title.x + PAD, title.y + title.h / 2, nameFont, '#ffffff');

  [paintMinimise, paintMaximise, paintClose].forEach((icon, i) => {
    const bx = boxes[i];
    g.fillStyle = FACE;
    g.fillRect(bx, by, BW, BH);
    bevel(g, bx, by, BW, BH, true);
    icon(g, bx + BW / 2, by + BH / 2);
  });

  /* body: the photo, the player, the bio — one column, equal gutters */
  paintPhotoWell(g, L.photo, photo);
  paintPlayer(g, L.player, { track, artist, photo, playing });
  paintBio(g, L.bio, bio);

  /* ---- and the window's status line, which is the footer ---- */
  paintStatus(g, L.status, L.footer, footerUrl);

  return canvas;
}
