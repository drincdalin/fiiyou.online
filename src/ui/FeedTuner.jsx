import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { algoKey, algoName, rankPosts, stableOrder } from '../lib/feedAlgo.js';
import { getSeenIds, markSeen } from '../lib/seenStore.js';
import { getState, getSync, subscribe, syncNow } from '../lib/feedAlgoStore.js';

/* Feed Tuner, the small always-loaded part: the hooks the feed reads. Nothing here is drawn on Home.
   The tuner itself (FeedTunerBuilder.jsx) is loaded only when Settings opens it. */

/** This person's saved algorithm (or the default) plus whether they chose it and how syncing is going. Re-renders when it changes, here, in another tab, or from another device after a sync. */
export function useFeedAlgo(userId) {
  const state = useSyncExternalStore(subscribe, () => getState(userId), () => getState(userId));
  const sync = useSyncExternalStore(subscribe, () => getSync(userId), () => getSync(userId));
  return useMemo(() => ({ state, sync, algo: state.algo, hasChosen: state.hasChosen, name: algoName(state.algo) }), [state, sync]);
}

/** Keeps this browser and the account in step: once when the app opens, again when the tab comes back into view (at most every 30 s) and when the connection returns. */
export function useFeedTunerSync(userId) {
  const last = useRef(0);
  const run = useCallback(() => { last.current = Date.now(); syncNow(userId); }, [userId]);
  useEffect(() => {
    if (!userId) return undefined;
    run();
    const vis = () => { if (document.visibilityState === 'visible' && Date.now() - last.current > 30000) run(); };
    document.addEventListener('visibilitychange', vis); addEventListener('online', run);
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('online', run); };
  }, [userId, run]);
}

/**
 * Feed rows in the order the person's algorithm asks for.
 * The raw rows stay newest-first (that is what paging by date needs); this only decides what is drawn. Posts you were already shown keep their
 * places when more load or when you like something, so the list never shuffles under your thumb; a Home refresh ranks from scratch.
 * @returns {{ rows: any[]|null, hidden: number, seenHidden: number }} rows = null while the feed is still loading
 */
export function useRankedFeed(rows, algo, { meId = null, localityId = null } = {}, { enabled = true, applyMutes = true } = {}) {
  const shown = useRef({ key: '', ids: /** @type {string[]} */ ([]) });
  const seen = useRef(/** @type {Set<string>|null} */ (null));   // what had been seen when this feed was last ranked from scratch; posts you scroll past now stay until the next refresh, so the list never shrinks under you
  useEffect(() => { const reset = () => { shown.current = { key: '', ids: [] }; seen.current = null; }; addEventListener('fiiyou:refresh', reset); return () => removeEventListener('fiiyou:refresh', reset); }, []);
  const key = `${algoKey(algo)}|${applyMutes}|${meId}|${localityId}`;
  return useMemo(() => {
    if (!rows) return { rows: null, hidden: 0, seenHidden: 0 };
    if (!enabled) return { rows, hidden: 0, seenHidden: 0 };
    if (shown.current.key !== key || !seen.current) seen.current = getSeenIds(meId);   // a fresh ranking (first load, refresh, changed settings) takes a fresh snapshot
    const r = rankPosts(rows, algo, { meId, localityId, applyMutes, seen: seen.current });
    const order = stableOrder(shown.current.key === key ? shown.current.ids : [], r.rows, rows);
    shown.current = { key, ids: order };
    const byId = new Map(rows.map((x) => [x.id, x]));
    return { rows: order.map((id) => byId.get(id)).filter(Boolean), hidden: r.hidden, seenHidden: r.seenHidden };
  }, [rows, key, enabled]);   // eslint-disable-line react-hooks/exhaustive-deps
}

/** Remembers the posts that were on screen (at least half visible for about a second) so "Hide posts I have already seen" has something to go on.
 *  Reads the cards' data-pid inside `root`; marking never changes what is drawn now (see useRankedFeed's snapshot). */
export function useSeenTracker(userId, enabled, rows, root = '.homemain') {
  useEffect(() => {
    if (!userId || !enabled || !rows?.length || typeof IntersectionObserver === 'undefined') return undefined;
    const timers = new Map(); const batch = new Set(); let flush = 0;
    const queue = (id) => { batch.add(id); clearTimeout(flush); flush = setTimeout(() => { markSeen(userId, [...batch]); batch.clear(); }, 400); };
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = e.target.getAttribute('data-pid'); if (!id) continue;
        if (e.isIntersecting) { if (!timers.has(id)) timers.set(id, setTimeout(() => { timers.delete(id); queue(id); }, 900)); }
        else { clearTimeout(timers.get(id)); timers.delete(id); }
      }
    }, { threshold: 0.5 });
    const scope = document.querySelector(root) || document;
    scope.querySelectorAll('[data-pid]').forEach((el) => io.observe(el));
    return () => { io.disconnect(); timers.forEach(clearTimeout); clearTimeout(flush); if (batch.size) markSeen(userId, [...batch]); };
  }, [userId, enabled, rows, root]);
}

/** Keeps the account's feed choices in step with this device. Draws nothing: the feed itself never explains how it is ordered. */
export function FeedTunerSync({ userId }) { useFeedTunerSync(userId); return null; }
