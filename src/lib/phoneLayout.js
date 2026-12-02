// Phone-only profile data: normalisers that mirror the database validators in 0054
// (is_valid_phone_layout / is_valid_phone_theme), 0063 (sticker x) and 0064 (free stickers).
// Like cardGeometry, values are pulled back inside the allowed range rather than rejected, so a
// stray value never fails the whole save. Keep the ranges in sync with
// supabase/migrations/0054_phone_profile.sql and 0064_free_stickers.sql.

const FLOW_ORDER = [0, 79];
const SIZE = [40, 2000];
const PCT = [0, 100];
export const STICKER_W_MIN = 4;    // a phone sticker's width, in % of the page width
export const STICKER_W_MAX = 60;
export const STICKER_SIZE_BASE = 15;   // 1.0x on the size slider = 15% (the old 150-unit default)
const ROT = [-360, 360];
const Z = [0, 999];
const FONT_SIZES = ['13', '14', '15', '16', '18'];
const MEDIA_PATH_RE = /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/;

// The anchored model of 0054–0063: a sticker hung off a card (or an edge) in that anchor's units.
// Only read now — the free model (above) is what the app writes — but the values are still clean()
// framed the same way so an old row survives a save untouched. See isLegacyStickerLayout.
const OFFSET = [-30000, 30000];
const SCALE = [0.2, 5];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;   // lowercase only, like the database regex in 0054

const clamp = (v, [lo, hi], dp = 0) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;   // like jsonb_typeof(v) = 'number' in the database
  const c = Math.min(hi, Math.max(lo, v));
  return dp === 0 ? Math.round(c) : Math.round(c * 10 ** dp) / 10 ** dp;
};

/** A phone sticker's free position and size: { x, y, w, rot, z }.
 *  x and y are the CENTRE in % of the phone page (width and height); w is the width in % of the
 *  page. Not tied to a card or an edge. `pl` = the saved phone_layout, `c` = the card row (its
 *  desktop rotation / z are the fallback when the phone has none). */
export function phoneStickerLayout(pl, c = {}) {
  const p = pl && typeof pl === 'object' && !Array.isArray(pl) ? pl : {};
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const rot = num(p.rot), z = num(p.z);
  return {
    x: clamp(num(p.x) ?? 50, PCT, 2) ?? 50,
    y: clamp(num(p.y) ?? 50, PCT, 2) ?? 50,
    w: clamp(num(p.w) ?? STICKER_SIZE_BASE, [STICKER_W_MIN, STICKER_W_MAX], 2) ?? STICKER_SIZE_BASE,
    rot: clamp(rot ?? (Number(c.rotation) || 0), ROT, 0) ?? 0,
    z: clamp(z ?? (Number(c.z) || 0), Z, 0) ?? 0,
  };
}

/** True when a sticker's phone layout is the FREE box — it carries `w`, the width in % of the page.
 *  False for the old anchored shape and for an empty layout: both are measured against the desktop
 *  pin the first time the phone page draws them (App.jsx), so an existing sticker keeps its place. */
export function isFreeStickerLayout(pl) {
  return !!pl && typeof pl === 'object' && !Array.isArray(pl) && typeof pl.w === 'number';
}

/** True for a sticker phone_layout in the OLD anchored shape (0054–0063): it hangs off a card or an
 *  edge, or holds offsets in that anchor's units. The free model always writes `w`, so its absence
 *  is what tells the two apart. Such a layout is read as-is and converted to the free model the
 *  first time the phone page draws it (App.jsx), so no saved position is lost. */
export function isLegacyStickerLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  if (typeof raw.w === 'number') return false;   // a free layout always carries its width
  return raw.pin !== undefined || raw.scale !== undefined || raw.edge !== undefined
    || typeof raw.x === 'number' || typeof raw.y === 'number';
}

/** The old anchored shape, cleaned exactly as 0063 did (and no wider). */
function cleanLegacySticker(raw) {
  const out = {};
  const p = raw.pin;
  if (p && typeof p === 'object' && !Array.isArray(p)) {
    const c = p.card === null ? null : (typeof p.card === 'string' && UUID_RE.test(p.card) ? p.card : undefined);
    const v = p.v === 'b' ? 'b' : p.v === 't' ? 't' : undefined;
    if (c !== undefined && v) out.pin = { card: c, v };
  }
  const x = clamp(raw.x, OFFSET); if (x !== null) out.x = x;
  const y = clamp(raw.y, OFFSET); if (y !== null) out.y = y;
  const s = clamp(raw.scale, SCALE, 2); if (s !== null) out.scale = s;
  return out;
}

/** Normalise a per-card phone layout into the exact shape the DB accepts. {} = fall back to desktop.
 *  Flow cards: { order, visible, w, h }. Stickers: { x, y, w, rot, z, visible } — a free position on
 *  the phone page (x / y are the centre in %, w the width in %). No card id and no edge: 0064
 *  removed them from the validator. A sticker still saved in the old anchored shape keeps that
 *  shape here, byte for byte, so a save never loses where it was. */
export function cleanPhoneLayout(card, raw) {
  if (!card || !raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  if (typeof raw.visible === 'boolean') out.visible = raw.visible;
  if (card.type === 'sticker') {
    if (isLegacyStickerLayout(raw)) return { ...out, ...cleanLegacySticker(raw) };
    const x = clamp(raw.x, PCT, 2); if (x !== null) out.x = x;
    const y = clamp(raw.y, PCT, 2); if (y !== null) out.y = y;
    const w = clamp(raw.w, [STICKER_W_MIN, STICKER_W_MAX], 2); if (w !== null) out.w = w;
    const rot = clamp(raw.rot, ROT, 0); if (rot !== null) out.rot = rot;
    const z = clamp(raw.z, Z, 0); if (z !== null) out.z = z;
  } else {
    const o = clamp(raw.order, FLOW_ORDER); if (o !== null) out.order = o;
    const w = clamp(raw.w, SIZE); if (w !== null) out.w = w;
    const h = clamp(raw.h, SIZE); if (h !== null) out.h = h;
  }
  return out;
}

/** Normalise a phone theme override into { bg_image, font_size } (the accent is shared and
 *  cannot be overridden). {} = fall back to the desktop theme. */
export function cleanPhoneTheme(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  if (typeof raw.bg_image === 'string' && MEDIA_PATH_RE.test(raw.bg_image)) out.bg_image = raw.bg_image;
  if (typeof raw.font_size === 'string' && FONT_SIZES.includes(raw.font_size)) out.font_size = raw.font_size;
  return out;
}
