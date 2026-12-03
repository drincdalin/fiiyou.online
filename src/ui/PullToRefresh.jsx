import { useEffect, useRef } from 'react';
import { ArrowDown } from '@phosphor-icons/react';

/* Pull to refresh, for touch screens only (a phone or tablet; a mouse never sends touch events, so desktop is untouched).
 *
 * It starts only when a single finger goes down while the page is already at the very top (scrollTop 0) and then moves mostly DOWN. Anything else
 * (finger going up, sideways, page not at the top, an open dialog, a text field, the map) is left completely alone, so normal scrolling is never
 * fought. While pulling it only draws a small floating indicator: the page itself does not move. Letting go past the threshold calls onRefresh
 * (Home sends the same 'fiiyou:refresh' as pressing Home again: a fresh load, re-ranked from scratch). Letting go sooner just slides it away.
 * The indicator and listeners are driven directly (no React re-render per finger move). */

const THRESHOLD = 64;    // px the indicator must travel before letting go refreshes
const MAX = 110;         // ...and the farthest it follows the finger
const RESIST = 0.55;     // the indicator moves this much per px of finger: a little drag, like a native pull
const HOLD_MS = 900;     // how long the "refreshing" state stays, so a fast load still reads as having done something

const isTouchDevice = () => { try { return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0; } catch { return false; } };
const BLOCK = 'input, textarea, select, [contenteditable="true"], .modal, .cz, .lb, .mapview, .ftactions';

export default function PullToRefresh({ enabled = true, onRefresh }) {
  const el = useRef(null); const say = useRef(null); const cb = useRef(onRefresh); cb.current = onRefresh;
  useEffect(() => {
    const node = el.current;
    if (!enabled || !node || !isTouchDevice()) return undefined;
    const root = document.documentElement; root.classList.add('ptr-on');   // stops the browser's own pull-to-reload from also firing
    const scroller = () => document.scrollingElement || root;
    let tracking = false; let pulling = false; let busy = false; let startY = 0; let startX = 0; let dist = 0; let timer = 0;
    const announce = (t) => { if (say.current) say.current.textContent = t; };
    const paint = (d, state) => { node.style.setProperty('--d', `${d}px`); node.style.setProperty('--r', String(Math.min(1, d / THRESHOLD))); node.dataset.state = state; };
    const reset = () => { node.classList.remove('drag'); paint(0, 'idle'); announce(''); };
    const blocked = (t) => (t instanceof Element && !!t.closest(BLOCK)) || !!document.querySelector('.modal, .cz, .lb');

    const start = (e) => {
      tracking = false; pulling = false;
      if (busy || e.touches.length !== 1 || scroller().scrollTop > 0 || blocked(e.target)) return;
      tracking = true; startY = e.touches[0].clientY; startX = e.touches[0].clientX; dist = 0;
      const r = document.querySelector('.nav')?.getBoundingClientRect();   // sit just under a top bar, if there is one (on a phone the nav is a bottom dock)
      node.style.setProperty('--top', `${r && r.top < 8 ? Math.max(0, r.bottom) : 0}px`);
    };
    const move = (e) => {
      if (!tracking) return;
      const t = e.touches[0]; const dy = t.clientY - startY; const dx = t.clientX - startX;
      if (!pulling) {
        if (scroller().scrollTop > 0 || dy < 0) { tracking = false; return; }       // going up, or the page moved: ordinary scrolling
        if (dy < 10) return;                                                         // not far enough to tell yet
        if (Math.abs(dx) > dy * 0.7) { tracking = false; return; }                   // mostly sideways: not ours
        pulling = true; node.classList.add('drag');
      }
      if (scroller().scrollTop > 0) { tracking = false; pulling = false; reset(); return; }
      if (e.cancelable) e.preventDefault();                                          // we own this gesture now: no native overscroll under it
      dist = Math.min(MAX, Math.max(0, dy - 10) * RESIST);
      paint(dist, dist >= THRESHOLD ? 'ready' : 'pull');
    };
    const end = () => {
      const was = pulling; tracking = false; pulling = false;
      if (!was) return;
      node.classList.remove('drag');
      if (dist >= THRESHOLD) {
        busy = true; paint(THRESHOLD, 'busy'); announce('Refreshing');
        try { cb.current?.(); } catch { /* a failed refresh must never break the page */ }
        timer = setTimeout(() => { busy = false; reset(); }, HOLD_MS);
      } else reset();
    };
    const cancel = () => { if (pulling) { pulling = false; reset(); } tracking = false; };
    // Never leave the indicator drawn: when the page is hidden, restored from the back/forward cache or
    // the tab comes back (a reload, an app switch), a half-finished pull or a stale "refreshing" state is cleared.
    const settle = () => { if (pulling) return; clearTimeout(timer); busy = false; tracking = false; reset(); };
    const onVisible = () => { if (!document.hidden) settle(); };

    document.addEventListener('touchstart', start, { passive: true });
    document.addEventListener('touchmove', move, { passive: false });
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    window.addEventListener('pageshow', settle); window.addEventListener('pagehide', settle);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('touchstart', start); document.removeEventListener('touchmove', move);
      document.removeEventListener('touchend', end); document.removeEventListener('touchcancel', cancel);
      window.removeEventListener('pageshow', settle); window.removeEventListener('pagehide', settle);
      document.removeEventListener('visibilitychange', onVisible);
      clearTimeout(timer); node.classList.remove('drag'); paint(0, 'idle'); root.classList.remove('ptr-on');
    };
  }, [enabled]);
  return (<>
    <div ref={el} className="ptr" data-state="idle" aria-hidden="true"><span className="ptrdisc"><ArrowDown className="ptrarrow" size={18} weight="bold" /><span className="ptrspin" /></span></div>
    <span ref={say} className="ptrsr" role="status" aria-live="polite" />
  </>);
}
