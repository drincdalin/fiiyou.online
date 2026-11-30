import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Clock, Hash, SlidersHorizontal, UsersThree, X } from '@phosphor-icons/react';
import { algoKey, algoName, rankPosts, stableOrder } from '../lib/feedAlgo.js';
import { chooseDefault, getState, recordPrompt, shouldPrompt, subscribe } from '../lib/feedAlgoStore.js';

/* FiiYou DIY, the small always-loaded part: the hooks the feed reads, the line above the feed, and the first-time pop-up.
   The builder itself (FeedAlgoBuilder.jsx) is loaded only when Settings opens it. */

/** This person's saved algorithm (or the default) plus whether they chose it. Re-renders when it changes, here or in another tab. */
export function useFeedAlgo(userId) {
  const state = useSyncExternalStore(subscribe, () => getState(userId), () => getState(userId));
  return useMemo(() => ({ state, algo: state.algo, decided: state.decided, name: algoName(state.algo) }), [state]);
}

/**
 * Feed rows in the order the person's algorithm asks for.
 * The raw rows stay newest-first (that is what paging by date needs); this only decides what is drawn. Posts you were already shown keep their
 * places when more load or when you like something, so the list never shuffles under your thumb; a Home refresh ranks from scratch.
 * @returns {{ rows: any[]|null, hidden: number }} rows = null while the feed is still loading
 */
export function useRankedFeed(rows, algo, { meId = null, localityId = null } = {}, { enabled = true, applyMutes = true } = {}) {
  const shown = useRef({ key: '', ids: /** @type {string[]} */ ([]) });
  useEffect(() => { const reset = () => { shown.current = { key: '', ids: [] }; }; addEventListener('fiiyou:refresh', reset); return () => removeEventListener('fiiyou:refresh', reset); }, []);
  const key = `${algoKey(algo)}|${applyMutes}|${meId}|${localityId}`;
  return useMemo(() => {
    if (!rows) return { rows: null, hidden: 0 };
    if (!enabled) return { rows, hidden: 0 };
    const r = rankPosts(rows, algo, { meId, localityId, applyMutes });
    const order = stableOrder(shown.current.key === key ? shown.current.ids : [], r.rows, rows);
    shown.current = { key, ids: order };
    const byId = new Map(rows.map((x) => [x.id, x]));
    return { rows: order.map((id) => byId.get(id)).filter(Boolean), hidden: r.hidden };
  }, [rows, key, enabled]);   // eslint-disable-line react-hooks/exhaustive-deps
}

/** One quiet line above the feed: which algorithm is on, a way back to the builder, and what the muted words are hiding. */
export function FeedAlgoBar({ decided, name, hidden = 0, hasMutes = false, showAll = false, onShowAll, onHideAgain, onEdit }) {
  return (<div className="diyhome" role="note">
    <SlidersHorizontal size={16} weight="bold" aria-hidden="true" />
    <span className="diyhomet">{decided ? <>Your feed: <b>{name}</b></> : <>Default feed</>}</span>
    {!showAll && hidden > 0 && <span className="diyhomes">{hidden} hidden by your words <button type="button" className="diylink" onClick={onShowAll}>Show</button></span>}
    {showAll && hasMutes && <span className="diyhomes">Showing everything for now <button type="button" className="diylink" onClick={onHideAgain}>Hide again</button></span>}
    <button type="button" className="diylink diyedit" onClick={onEdit}>{decided ? 'Edit' : 'Make it yours'}</button>
  </div>);
}

/** The first-time pop-up: for anyone who has not chosen an algorithm yet (new accounts and existing ones alike).
 *  Three ways out: Customize (opens the builder), Use default for now (a real choice, never asked again), Dismiss (asked once more a week later, then never).
 *  It waits a moment after the app opens, and waits longer while someone is typing or another dialog is open. */
export function FeedAlgoPrompt({ me, route, go, notify }) {
  const { state } = useFeedAlgo(me.id);
  const building = route.v === 'settings' && route.tab === 'diy';
  const eligible = !building && shouldPrompt(state);
  const [open, setOpen] = useState(false); const box = useRef(null);
  useEffect(() => {
    if (!eligible) { setOpen(false); return undefined; }
    let t = 0; let tries = 0;
    const attempt = () => {
      const a = document.activeElement;
      const busy = (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) || !!document.querySelector('.modal, .cz, .lb');
      if (!busy) { setOpen(true); return; }
      if (tries++ < 8) t = setTimeout(attempt, 4000);   // busy: try again shortly, and give up for this visit after about half a minute
    };
    t = setTimeout(attempt, 1500);
    return () => clearTimeout(t);
  }, [eligible]);
  if (!open || !eligible) return null;
  const later = () => { recordPrompt(me.id); setOpen(false); };
  const customize = () => { recordPrompt(me.id); setOpen(false); go('diy'); };
  const keepDefault = () => { chooseDefault(me.id); setOpen(false); notify('Using the default feed. You can change it any time in Settings, under FiiYou DIY.'); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); later(); return; }
    if (e.key !== 'Tab') return;
    const f = [...(box.current?.querySelectorAll('button') || [])]; if (!f.length) return;   // keep Tab inside the dialog
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  return (<div className="modal diymodal" onClick={later}>
    <div className="panel mform diyprompt" role="dialog" aria-modal="true" aria-labelledby="diy-pt" aria-describedby="diy-pd" ref={box} onKeyDown={keys} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="ghost sm diypx" onClick={later} aria-label="Dismiss"><X size={16} weight="bold" aria-hidden="true" /></button>
      <span className="sico diypico" aria-hidden="true"><SlidersHorizontal size={22} weight="bold" /></span>
      <h3 id="diy-pt">Build your own feed</h3>
      <p id="diy-pd" className="diyptext">With <b>FiiYou DIY</b> you decide how your feed is sorted. Say what matters to you, in plain words, and fiiyou puts those posts first.</p>
      <ul className="diypeg" aria-label="What you can choose">
        <li><Clock size={15} weight="bold" aria-hidden="true" />Fresh posts</li>
        <li><UsersThree size={15} weight="bold" aria-hidden="true" />Friends</li>
        <li><Hash size={15} weight="bold" aria-hidden="true" />Your topics</li>
      </ul>
      <p className="muted diypsmall">It takes about a minute, and you can change it whenever you like.</p>
      <div className="diypacts">
        <button type="button" className="primary wide" autoFocus onClick={customize}>Customize in Settings</button>
        <button type="button" className="ghost wide" onClick={keepDefault}>Use default for now</button>
        <button type="button" className="diylink diypdismiss" onClick={later}>Dismiss</button>
      </div>
    </div></div>);
}
