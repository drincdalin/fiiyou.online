/* Feed Tuner: where a person's choices are kept, and when to offer the tuner.
 *
 * The account is the source of truth: profiles.feed_prefs (0062, read and written through api/feedPrefs.js), so the same choices follow a person
 * to every device and browser. This browser keeps a copy under `fy:tuner:<userId>` (localStorage) as a fast, optimistic cache and an offline
 * fallback: a change shows at once, then goes to the account a moment later; if that fails it simply tries again at the next sync.
 * When storage is blocked (private mode) the copy lives in memory for the session. Nothing here ever throws into the UI.
 *
 *   hasChosen        null      = they have not chosen yet (the first-time pop-up may show)
 *                    'default' = "Keep default": the default algorithm, chosen on purpose
 *                    'custom'  = they tuned and saved their own
 *   dismissCount / lastDismissedAt = how often the pop-up was waved away, so it is never a nag (see shouldPrompt)
 *   updatedAt        = when the CHOICE (algo / hasChosen) last changed; dismissals do not touch it. Newest choice wins when two devices disagree,
 *                      while the dismissal counters always keep the larger value.
 *
 * First load after this shipped: if the account has no feed_prefs yet (NULL), whatever this browser kept (including the old `fy:diy:<userId>` key
 * from the DIY build) is moved up to the account. If the account already has a value, it is merged in (see syncNow).
 */
import { defaultAlgo, sanitizeAlgo } from './feedAlgo.js';

/** @typedef {import('./feedAlgo.js').FeedAlgo} FeedAlgo */
/** @typedef {{ v: 2, algo: FeedAlgo, hasChosen: null|'default'|'custom', dismissCount: number, lastDismissedAt: number, updatedAt: number }} TunerState */
/** @typedef {{ hydrated: boolean, phase: 'idle'|'saving'|'saved'|'offline', at: number }} SyncInfo */

const PREFIX = 'fy:tuner:';
const LEGACY_PREFIX = 'fy:diy:';           // the key the first (DIY) build used; read once, then moved
export const PROMPT_GAP_MS = 7 * 864e5;    // after a dismissal, wait a week before asking again
export const MAX_DISMISSALS = 2;           // ...and stop asking after the second one (the tuner stays in Settings)
const PUSH_DELAY_MS = 500;                 // a burst of changes becomes one write

const defaultStore = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const mem = new Map();          // used when storage is blocked: userId -> raw text
const cache = new Map();        // userId -> { raw, state }, so an unchanged value is the same object (React compares by identity)
const syncInfo = new Map();     // userId -> SyncInfo (replaced, never mutated, so React sees changes)
const timers = new Map();       // userId -> pending debounced push
const inflight = new Map();     // userId -> running sync
const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
const keyOf = (userId) => `${PREFIX}${userId}`;
let account = null;             // the account calls: loaded on first use (so code that only reads state never needs the database client), or swapped for fakes in tests
const api = async () => account || (account = await import('../api/feedPrefs.js'));

/** @returns {TunerState} */
export const emptyState = () => ({ v: 2, algo: defaultAlgo(), hasChosen: null, dismissCount: 0, lastDismissedAt: 0, updatedAt: 0 });
const EMPTY = emptyState();     // one shared object for "nobody signed in", so a screen reading it never sees a "new" value each time
/** @type {SyncInfo} */
const IDLE = { hydrated: false, phase: 'idle', at: 0 };

const posNum = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : 0);

/** Any object (this browser's copy, the account's value, or the old DIY shape) -> a valid state. @returns {TunerState} */
export function normalize(r) {
  if (!r || typeof r !== 'object') return emptyState();
  const chosen = r.hasChosen ?? r.decided;   // `decided`, `dismissals` and `lastPromptAt` are the DIY build's names
  const hasChosen = chosen === 'custom' || chosen === 'default' ? chosen : null;
  return {
    v: 2, algo: hasChosen === 'custom' ? sanitizeAlgo(r.algo) : defaultAlgo(),   // nobody who has not tuned their own feed is pinned to an older default: they follow the current one
    hasChosen,
    dismissCount: Math.min(99, Math.floor(posNum(r.dismissCount ?? r.dismissals))),
    lastDismissedAt: posNum(r.lastDismissedAt ?? r.lastPromptAt),
    updatedAt: posNum(r.updatedAt),
  };
}
/** Stored text (or nothing, or damage) -> a valid state. */
export function parseState(raw) { let r = null; try { r = raw ? JSON.parse(raw) : null; } catch { r = null; } return normalize(r); }
/** The shape kept on the account. */
export const toWire = (s) => ({ v: 1, algo: s.algo, hasChosen: s.hasChosen, dismissCount: s.dismissCount, lastDismissedAt: s.lastDismissedAt, updatedAt: s.updatedAt });
const wireKey = (s) => JSON.stringify(toWire(normalize(s)));

const readRaw = (userId, storage) => {
  try { if (storage) return storage.getItem(keyOf(userId)) ?? storage.getItem(`${LEGACY_PREFIX}${userId}`); } catch { /* blocked: fall through to memory */ }
  return mem.get(userId) ?? null;
};
const commit = (userId, next, storage) => {
  const raw = JSON.stringify(next);
  try { if (!storage) throw new Error('no storage'); storage.setItem(keyOf(userId), raw); storage.removeItem(`${LEGACY_PREFIX}${userId}`); mem.delete(userId); } catch { mem.set(userId, raw); }   // blocked or full: memory keeps it for this session
  cache.delete(userId); emit();
};

/** The current state for this person. Same object until something changes. @returns {TunerState} */
export function getState(userId, { storage = defaultStore() } = {}) {
  if (!userId) return EMPTY;
  const raw = readRaw(userId, storage); const hit = cache.get(userId);
  if (hit && hit.raw === raw) return hit.state;
  const state = parseState(raw); cache.set(userId, { raw, state }); return state;
}

/** @returns {SyncInfo} */
export const getSync = (userId) => (userId && syncInfo.get(userId)) || IDLE;
const setSync = (userId, patch, quiet = false) => { syncInfo.set(userId, { ...getSync(userId), ...patch }); if (!quiet) emit(); };

/* ---------------- writing ---------------- */

/** Merges a change into the saved state, keeps it here at once, and sends it to the account shortly after. `touch: false` = not a change of choice (a dismissal). @returns {TunerState} */
export function patchState(userId, patch, { storage = defaultStore(), now = Date.now(), touch = true, pushDelay = PUSH_DELAY_MS } = {}) {
  if (!userId) return EMPTY;
  const cur = getState(userId, { storage });
  schedulePush(userId, { storage, delay: pushDelay });   // marks "saving" first, quietly, so the one notification below carries both the new choice and its sync state
  commit(userId, { ...cur, ...patch, v: 2, algo: sanitizeAlgo(patch.algo ?? cur.algo), updatedAt: touch ? now : cur.updatedAt }, storage);
  return getState(userId, { storage });
}

/** The person tuned the feed and pressed Save. */
export const saveCustom = (userId, algo, opts) => patchState(userId, { algo, hasChosen: 'custom' }, opts);
/** "Newest first": every algorithm off. The tuned settings are kept underneath, so turning it back on restores them. */
export const chooseChrono = (userId, opts) => patchState(userId, { algo: { ...getState(userId, opts).algo, chrono: true }, hasChosen: 'custom' }, opts);
/** "Keep default": the default algorithm, chosen on purpose, so the pop-up never returns. */
export const chooseDefault = (userId, opts) => patchState(userId, { algo: defaultAlgo(), hasChosen: 'default' }, opts);
/** The pop-up was waved away (Not now, Esc, or off to the tuner without saving). Counts toward the limit. */
export const recordDismissal = (userId, opts) => { const s = getState(userId, opts); return patchState(userId, { dismissCount: s.dismissCount + 1, lastDismissedAt: opts?.now ?? Date.now() }, { ...opts, touch: false }); };

/** Should the first-time pop-up show now? Only for people who have not chosen, at most twice, a week apart. */
export function shouldPrompt(state, now = Date.now()) {
  if (!state || state.hasChosen) return false;
  if (state.dismissCount >= MAX_DISMISSALS) return false;
  return !state.lastDismissedAt || now - state.lastDismissedAt >= PROMPT_GAP_MS;
}

/* ---------------- account sync ---------------- */

function schedulePush(userId, opts) {
  clearTimeout(timers.get(userId));
  setSync(userId, { phase: 'saving' }, true);
  timers.set(userId, setTimeout(() => { timers.delete(userId); pushNow(userId, opts); }, opts?.delay ?? PUSH_DELAY_MS));
}

/** Sends this browser's state to the account. If it changed while the request was out, sends again. Failure = quietly stay on this device until the next sync. */
async function pushNow(userId, opts) {
  const sent = getState(userId, opts);
  try {
    await (await api()).saveFeedPrefs(userId, toWire(sent));
    if (wireKey(getState(userId, opts)) !== wireKey(sent)) return pushNow(userId, opts);
    setSync(userId, { phase: 'saved', at: Date.now() });
    return true;
  } catch {
    setSync(userId, { phase: 'offline' });
    return false;
  }
}

/** Newest choice wins; dismissal counters keep the larger value on both sides. */
export function mergeStates(local, remote) {
  const win = local.updatedAt > remote.updatedAt ? local : remote;
  return { v: 2, algo: win.algo, hasChosen: win.hasChosen, updatedAt: win.updatedAt, dismissCount: Math.max(local.dismissCount, remote.dismissCount), lastDismissedAt: Math.max(local.lastDismissedAt, remote.lastDismissedAt) };
}

/**
 * Brings this browser and the account into agreement. Safe to call often (it shares one running request); the app calls it when it opens,
 * when the tab regains focus and when the connection returns.
 *  - account value is NULL: this browser's state (if it has anything) is moved up (first-load migration);
 *  - otherwise the two are merged (mergeStates), this browser is updated, and the account is updated too when this browser had something newer.
 * It never throws; offline or a failed read keeps this browser's copy and says so in getSync().
 */
export function syncNow(userId, opts = {}) {
  if (!userId) return Promise.resolve(false);
  if (inflight.has(userId)) return /** @type {Promise<boolean>} */ (inflight.get(userId));
  const run = (async () => {
    let remote;
    try { remote = await (await api()).loadFeedPrefs(userId); }
    catch { setSync(userId, { hydrated: true, phase: 'offline' }); return false; }
    const local = getState(userId, opts);
    const hasLocal = local.updatedAt > 0 || local.dismissCount > 0 || local.hasChosen !== null;
    if (remote == null) {
      setSync(userId, { hydrated: true });
      if (!hasLocal) return true;                                // nothing anywhere yet: nothing to keep
      commit(userId, local, opts.storage ?? defaultStore());     // also moves an old fy:diy: copy to the new key
      return pushNow(userId, opts);
    }
    const remoteState = normalize(remote);
    const merged = mergeStates(local, remoteState);
    if (wireKey(merged) !== wireKey(local)) commit(userId, merged, opts.storage ?? defaultStore());
    setSync(userId, { hydrated: true });
    if (wireKey(merged) !== wireKey(remoteState)) return pushNow(userId, opts);
    setSync(userId, { phase: 'saved', at: Date.now() });
    return true;
  })().finally(() => inflight.delete(userId));
  inflight.set(userId, run);
  return run;
}

/* ---------------- a sample of the loaded feed, for the tuner's live preview ---------------- */

let sample = { userId: /** @type {string|null} */ (null), rows: /** @type {any[]} */ ([]) };
/** Home hands over the posts it has loaded so the tuner can show what a setting would do to them. Not stored anywhere, not shown to anyone. */
export const publishSample = (userId, rows) => { if (userId && Array.isArray(rows) && rows.length) sample = { userId, rows }; };
export const getSample = (userId) => (sample.userId === userId ? sample.rows : []);

/* ---------------- subscribing ---------------- */

/** For useSyncExternalStore. Also follows changes made in another tab. */
export function subscribe(cb) {
  listeners.add(cb);
  const onStorage = (e) => { if (!e.key || e.key.startsWith(PREFIX)) { cache.clear(); cb(); } };
  if (typeof addEventListener === 'function') addEventListener('storage', onStorage);
  return () => { listeners.delete(cb); if (typeof removeEventListener === 'function') removeEventListener('storage', onStorage); };
}

/** Test helpers: forget the in-memory copies, and swap the account calls for fakes. */
export function _resetForTests(fake) { mem.clear(); cache.clear(); syncInfo.clear(); inflight.clear(); timers.forEach(clearTimeout); timers.clear(); sample = { userId: null, rows: [] }; account = fake || null; }
