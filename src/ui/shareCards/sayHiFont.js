/* ======================================================================
   sayHiFont.js: the faces and the field of the say-hi card.

   The owner's reference sets "say hi" and "@handle" in Caveat (Google Fonts).
   This repo ships Ubuntu Sans only (public/fonts), and the brief forbids
   downloading a font from the network at runtime. So the card walks the
   reference's own stack until the owner drops the file in:

     public/fonts/Caveat.woff2   (weight 400-700)

   and points SAY_HI_FONT_URL at it. Until then the browser prints whatever
   the platform calls cursive, and the card still renders.

   `loadSayHiFont()` is best effort everywhere: a missing, broken or slow
   file never holds the card, because the fallback stack is already set.

   The "say hi" line may use another face, chosen by the owner and kept in
   profiles.theme as `say_font` (migration 0065). This browser keeps a copy
   as the fallback for a profile saved before 0065. Only faces the repo
   really ships are offered as files — Ubuntu Sans and Ubuntu Sans Mono
   (public/fonts) — plus the two generic stacks the app already uses for
   theme.font (a serif stack and the cursive stack above). There is no
   handwriting or serif font FILE in the repo, so none is invented.

   The "@handle" line has no control of its own: it uses the font the
   profile already chose (theme.font, the ids in 0045), through
   profileTypeface() below.
   ====================================================================== */

import { FONT_STACKS } from '../theme.js';

/** The reference's handwriting stack, verbatim (say hi card v7, line 40). */
export const HANDWRITING_STACK = '"Caveat","Segoe Print","Bradley Hand",cursive';

/** null: no Caveat file in the repo yet. Set to '/fonts/Caveat.woff2' once it is added. */
export const SAY_HI_FONT_URL = null;

const LOAD_LIMIT = 4000;

/** `work`, but never longer than `ms`: a request that never answers must not hold the card. */
function ceiling(work, ms) {
  return new Promise((res) => {
    const t = setTimeout(res, ms);
    const done = (v) => { clearTimeout(t); res(v); };
    work.then(done, done);
  });
}

/**
 * Registers Caveat from a local file, when one is configured. Resolves true
 * only when the face is loaded and usable; false (never a throw) otherwise.
 *
 * @param url  a same-origin font URL; defaults to SAY_HI_FONT_URL.
 */
export async function loadSayHiFont({ url = SAY_HI_FONT_URL, timeout = LOAD_LIMIT } = {}) {
  if (!url) return false;
  if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') return false;
  try {
    const face = new FontFace('Caveat', `url("${url}")`, { weight: '400 700', display: 'swap' });
    await ceiling(face.load(), timeout);
    document.fonts.add(face);
    await ceiling(document.fonts.load('700 160px Caveat'), timeout);
    return true;
  } catch {
    return false;                      // no file, wrong file, or too slow: the fallback stack prints
  }
}

/* ------------------------------------------------ the "say hi" face choice -- */

/**
 * The faces "say hi" may be written in, in the order the picker shows them.
 * `stack` is what the canvas prints; `family` is the one bundled file the card
 * should wait for (null: nothing to load, the stack's own system faces print).
 *
 * 'handwriting' is the default and the look the card has always had.
 */
export const SAY_FONTS = [
  { id: 'handwriting', label: 'Handwriting', stack: HANDWRITING_STACK, family: null },
  { id: 'sans', label: 'Sans', stack: FONT_STACKS.ubuntu, family: 'Ubuntu Sans' },
  { id: 'mono', label: 'Mono', stack: FONT_STACKS.mono, family: 'Ubuntu Sans Mono' },
  { id: 'serif', label: 'Serif', stack: FONT_STACKS.serif, family: null },
];

export const SAY_FONT_IDS = SAY_FONTS.map((f) => f.id);
export const DEFAULT_SAY_FONT = 'handwriting';

/** The option for a say-font id. An unknown or missing id is the default, never undefined. */
export function sayFontOption(id) {
  return SAY_FONTS.find((f) => f.id === id) || SAY_FONTS.find((f) => f.id === DEFAULT_SAY_FONT);
}

/** The stack "say hi" prints in. Unknown ids fall back to the handwriting stack. */
export const sayFontStack = (id) => sayFontOption(id).stack;

/** The bundled family the card should wait for, or null when the stack needs no file. */
export const sayFontFamily = (id) => sayFontOption(id).family;

/* ------------------------------------------ the profile's own typeface -- */

/**
 * The face the "@handle" line prints in: whatever the person already chose for
 * their profile (profiles.theme.font, the ids is_valid_theme() allows). There
 * is no control for it in the sheet.
 *
 * 'custom' is an uploaded font (theme.font_file); the app loads that file and
 * hands the family name in. Without it, the profile's default face prints.
 * An unknown id is the profile default too. Pure; never undefined.
 */
export function profileTypeface(theme = {}, fontFamily = null) {
  const t = theme && typeof theme === 'object' ? theme : {};
  const id = typeof t.font === 'string' ? t.font : 'ubuntu';
  if (id === 'custom') {
    return fontFamily
      ? { stack: `"${fontFamily}", ${FONT_STACKS.default}`, family: String(fontFamily) }
      : { stack: FONT_STACKS.ubuntu, family: 'Ubuntu Sans' };
  }
  const stack = FONT_STACKS[id] && id !== 'default' ? FONT_STACKS[id] : FONT_STACKS.ubuntu;
  const family = ({ ubuntu: 'Ubuntu Sans', mono: 'Ubuntu Sans Mono' })[id] || null;
  return { stack, family };
}

/* ---- where the "say hi" choice is kept: the profile, this browser as fallback ----
 *
 * The choice lives in profiles.theme under `say_font`. is_valid_theme() guards
 * that object and refused keys it did not list, so migration 0065 allows it.
 * A profile saved before 0065 has no value: the device copy (below), keyed by
 * the account's username like src/lib/phonePreset.js keeps the phone preset,
 * is used instead, and keeps working if the profile write fails. Nothing here
 * throws; a storage failure comes back as a sentence the sheet can show.
 */

const PREFIX = 'fy:sayhi-say-font:';

export const SAY_FONT_STORAGE_BLOCKED = 'This browser is not letting the page save settings, so your “say hi” font is not remembered.';
export const SAY_FONT_SAVE_FAILED = 'Your “say hi” font could not be saved on this device.';

const defaultStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** localStorage key of one account's "say hi" font. No user id (signed out, or a preview page) keys 'guest'. */
export const sayFontKey = (userId) => `${PREFIX}${userId || 'guest'}`;

/** A stored value that is not one of the faces becomes the default. Never throws. */
export const normaliseSayFont = (value) => (SAY_FONT_IDS.includes(value) ? value : DEFAULT_SAY_FONT);

/** Read this device's "say hi" choice for one account. -> { font, error }. */
export function loadSayFont(userId, { storage = defaultStore() } = {}) {
  if (!storage) return { font: DEFAULT_SAY_FONT, error: SAY_FONT_STORAGE_BLOCKED };
  let raw;
  try { raw = storage.getItem(sayFontKey(userId)); } catch { return { font: DEFAULT_SAY_FONT, error: SAY_FONT_STORAGE_BLOCKED }; }
  return { font: normaliseSayFont(raw), error: null };
}

/** Store this device's "say hi" choice for one account. -> { ok, font, error }. */
export function saveSayFont(userId, id, { storage = defaultStore() } = {}) {
  const font = normaliseSayFont(id);
  if (!storage) return { ok: false, font, error: SAY_FONT_STORAGE_BLOCKED };
  try { storage.setItem(sayFontKey(userId), font); return { ok: true, font, error: null }; }
  catch { return { ok: false, font, error: SAY_FONT_SAVE_FAILED }; }
}

/** The profile's saved "say hi" face, or null when it has none or holds an id not offered. Pure. */
export function themeSayFont(theme) {
  const t = theme && typeof theme === 'object' ? theme : {};
  return SAY_FONT_IDS.includes(t.say_font) ? t.say_font : null;
}

/**
 * What the sheet should print: the profile's choice when it has one, otherwise
 * this device's copy (the fallback for profiles saved before 0065).
 * -> { font, from: 'profile' | 'device' }. Never throws.
 */
export function resolveSayFont(theme, userId, { storage = defaultStore() } = {}) {
  const saved = themeSayFont(theme);
  if (saved) return { font: saved, from: 'profile' };
  return { font: loadSayFont(userId, { storage }).font, from: 'device' };
}
