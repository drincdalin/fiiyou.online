/* Posts this person has already scrolled past, kept per account in this browser (`fy:seen:<userId>`), newest first, at most CAP ids for TTL days.
 * It only ever lives on this device: it is a list of what was on THIS screen, not a setting, and it is not sent anywhere.
 * Feed Tuner's "Hide posts I have already seen" reads it (see rankPosts' ctx.seen). When storage is blocked it lives in memory for the session. Nothing throws. */
const PREFIX = 'fy:seen:';
export const CAP = 800;
export const TTL_MS = 30 * 864e5;

const defaultStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const mem = new Map();      // userId -> raw text, when storage is blocked
const cache = new Map();    // userId -> Map(id -> seenAt)

const load = (userId, storage, now) => {
  if (cache.has(userId)) return cache.get(userId);
  let raw = null; try { raw = storage ? storage.getItem(PREFIX + userId) : null; } catch { /* blocked */ }
  if (raw == null) raw = mem.get(userId) ?? null;
  const m = new Map(); let list = null; try { list = raw ? JSON.parse(raw) : null; } catch { list = null; }
  if (Array.isArray(list)) for (const e of list) if (Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1]) && now - e[1] < TTL_MS) m.set(e[0], e[1]);
  cache.set(userId, m); return m;
};
const persist = (userId, m, storage) => {
  const raw = JSON.stringify([...m]);
  try { if (!storage) throw new Error('no storage'); storage.setItem(PREFIX + userId, raw); mem.delete(userId); } catch { mem.set(userId, raw); }
};

/** The ids seen so far. A fresh Set each call, so a caller can keep it as a snapshot. @returns {Set<string>} */
export function getSeenIds(userId, { storage = defaultStore(), now = Date.now() } = {}) {
  if (!userId) return new Set();
  const m = load(userId, storage, now); return new Set(m.keys());
}

/** Remembers that these posts were seen. Oldest entries drop first once CAP is passed. */
export function markSeen(userId, ids, { storage = defaultStore(), now = Date.now() } = {}) {
  if (!userId || !ids?.length) return;
  const m = load(userId, storage, now); let changed = false;
  for (const id of ids) { if (typeof id !== 'string' || !id || m.has(id)) continue; m.set(id, now); changed = true; }
  if (!changed) return;
  while (m.size > CAP) m.delete(m.keys().next().value);   // Map keeps insertion order: the first key is the oldest
  persist(userId, m, storage);
}

export const clearSeen = (userId, { storage = defaultStore() } = {}) => { cache.delete(userId); mem.delete(userId); try { storage?.removeItem(PREFIX + userId); } catch { /* blocked */ } };
export function _resetSeenForTests() { cache.clear(); mem.clear(); }
