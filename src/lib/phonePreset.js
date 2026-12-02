/* Phone layout presets: how a profile looks on a phone.
 *
 * The OWNER picks one in the Customizer (Theme → Layout) and it is saved on the profile as
 * phone_theme.layout, so every visitor sees it (validator: supabase/migrations/0066_phone_layout_preset.sql).
 * A visitor may still choose another layout for their own device; that override is kept in this
 * browser's localStorage under `fy:phone-preset:<userId>` and applies only on this device. With no
 * local override the owner's layout is used.
 *
 * Either way the choice is PRESENTATION ONLY. It never changes any saved data: 'Media' only changes
 * the order the same cards are drawn in, and the other two only change spacing. Switching back
 * restores exactly what was saved.
 *
 * An unknown saved value falls back to 'focused'. A storage failure is returned as a plain sentence
 * for the UI to show: it is never thrown, and never silently dropped.
 *
 * The CSS that applies each preset lives in src/ui/phoneProfile.css (`.page.phoneview[data-preset=…]`).
 */

import { cleanPhoneTheme } from './phoneLayout.js';

const PREFIX = 'fy:phone-preset:';

/** The three presets, in the order the picker shows them. `hint` is the plain-words explanation. */
export const PHONE_PRESETS = [
  { id: 'focused', label: 'Focused', hint: 'Cards close together' },
  { id: 'stacked', label: 'Stacked', hint: 'Cards full width, more room' },
  { id: 'media', label: 'Media', hint: 'Gallery and top friends first' },
];
export const PRESET_IDS = PHONE_PRESETS.map((p) => p.id);
export const DEFAULT_PRESET = 'focused';

/** Card types 'media' brings to the front, in this order; everything else keeps its saved order after them. */
const MEDIA_FIRST = ['gallery', 'top_friends'];

export const STORAGE_BLOCKED = 'This browser is not letting the page save settings, so your phone layout is not remembered.';
export const STORAGE_SAVE_FAILED = 'Your phone layout could not be saved on this device.';

const defaultStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };

/** localStorage key of one account's phone preset. No user id (signed out, or a preview page) keys 'guest'. */
export const presetKey = (userId) => `${PREFIX}${userId || 'guest'}`;

/** A stored value that is not one of the three presets becomes 'focused'. Never throws. */
export function normalisePreset(value) {
  return typeof value === 'string' && PRESET_IDS.includes(value) ? value : DEFAULT_PRESET;
}

/** Read this device's preset for one account. -> { preset, error } (error = a plain sentence, or null).
 *  Corrupt or unknown text falls back quietly; a storage failure is reported. */
export function loadPreset(userId, { storage = defaultStore() } = {}) {
  if (!storage) return { preset: DEFAULT_PRESET, error: STORAGE_BLOCKED };
  let raw;
  try { raw = storage.getItem(presetKey(userId)); } catch { return { preset: DEFAULT_PRESET, error: STORAGE_BLOCKED }; }
  return { preset: normalisePreset(raw), error: null };
}

/** Store this device's preset for one account. -> { ok, preset, error }. The choice applies either way:
 *  the caller uses the returned `preset` whether or not the write worked. */
export function savePreset(userId, preset, { storage = defaultStore() } = {}) {
  const value = normalisePreset(preset);
  if (!storage) return { ok: false, preset: value, error: STORAGE_BLOCKED };
  try { storage.setItem(presetKey(userId), value); return { ok: true, preset: value, error: null }; }
  catch { return { ok: false, preset: value, error: STORAGE_SAVE_FAILED }; }
}

/** This device's EXPLICIT choice for one account, or null when it never made one. null means the
 *  profile's own layout (phone_theme.layout) is used; the visitor has not overridden it.
 *  -> { preset, error } like loadPreset, with `preset` null when nothing is stored. Never throws. */
export function loadChoice(userId, { storage = defaultStore() } = {}) {
  if (!storage) return { preset: null, error: STORAGE_BLOCKED };
  let raw;
  try { raw = storage.getItem(presetKey(userId)); } catch { return { preset: null, error: STORAGE_BLOCKED }; }
  return { preset: raw == null ? null : normalisePreset(raw), error: null };
}

/** The layout the OWNER saved for every visitor: phone_theme.layout, or 'focused' when it is
 *  missing or not one of the three. Never throws. */
export function layoutFromTheme(phoneTheme) {
  const raw = phoneTheme && typeof phoneTheme === 'object' && !Array.isArray(phoneTheme) ? phoneTheme.layout : undefined;
  return normalisePreset(raw);
}

/** The phone_theme a save should write: the cleaned bg_image / font_size, plus the owner's layout.
 *  The database validator (0066) accepts `layout` as one of the three ids and nothing else. */
export function phoneThemeForSave(phoneTheme) {
  const out = cleanPhoneTheme(phoneTheme);
  const raw = phoneTheme && typeof phoneTheme === 'object' && !Array.isArray(phoneTheme) ? phoneTheme.layout : undefined;
  if (typeof raw === 'string' && PRESET_IDS.includes(raw)) out.layout = raw;
  return out;
}

/** The order the flow cards are drawn in for a preset.
 *  `cards` is [{ id, type, order? }] — already filtered to the cards that are visible on the phone,
 *  `order` being the saved phone_layout order (undefined when the card has none).
 *  Returns a new array of ids; the caller's cards are never touched.
 *  - focused / stacked: the saved phone order, ties in their own order.
 *  - media: gallery first, then top friends, then everything else, each in its saved order. */
export function orderFlow(cards, preset) {
  const list = (Array.isArray(cards) ? cards : [])
    .filter((c) => c && typeof c.id === 'string')
    .map((c, i) => {
      const n = Number(c.order);
      const has = c.order != null && Number.isFinite(n);
      return { id: c.id, type: typeof c.type === 'string' ? c.type : '', order: has ? n : i, i };   // a card with no order keeps its own position
    })
    .sort((a, b) => a.order - b.order || a.i - b.i);   // Array.prototype.sort is stable: equal orders keep their own order
  if (normalisePreset(preset) !== 'media') return list.map((x) => x.id);
  const rank = (x) => { const k = MEDIA_FIRST.indexOf(x.type); return k === -1 ? MEDIA_FIRST.length : k; };
  return list.sort((a, b) => rank(a) - rank(b)).map((x) => x.id);   // stable: each group keeps its saved order
}
