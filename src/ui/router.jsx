import { useSyncExternalStore } from 'react';
import { profilePath, internalTarget } from '../lib/links.js';

/* Tiny path router (real URLs, no #/hash). No dependencies.
 *   /            home
 *   /<username>  a profile (yours too: app.fiiyou.online/username)
 *   /map /people /chat /chat/<id> /post/<id> /tag/<hashtag> /admin   app pages
 * Needs the host to serve index.html for every path (vercel.json rewrite). */

const BASE = import.meta.env.BASE_URL.replace(/\/$/, ''); // '' on app.fiiyou.online

/* Names a username may never take, because /<name> would collide with a real page or file. */
export const RESERVED = [
  // app pages
  'home', 'me', 'u', 'map', 'people', 'chat', 'messages', 'post', 'admin', 'notifications', 'invite', 'tag', 'search',
  // auth / meta pages
  'login', 'signup', 'auth', 'settings', 'about', 'help', 'privacy', 'terms', 'api',
  // static files and folders
  'assets', 'icons', 'index.html', '404.html', 'terms.html', 'privacy.html', 'accessibility.html', 'accessibility', 'sw.js',
  'sitemap.xml', 'robots.txt', 'manifest.webmanifest', 'og-image.png', 'favicon.ico',
];
export const isReserved = (name) => RESERVED.includes(String(name).trim().toLowerCase());

const listeners = new Set();
const emit = () => listeners.forEach((l) => l());
window.addEventListener('popstate', emit);
const subscribe = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };
export const getPath = () => location.pathname.slice(BASE.length) || '/';

/** Current path, e.g. '/dalin'. Re-renders when it changes. */
export const usePath = () => useSyncExternalStore(subscribe, getPath);

/* ---- scroll position per history entry: Back / Forward return you to where you were, like a native app ----
   Every history entry gets a small id (history.state.fk). The scroll position is stored under that id when you leave the entry
   and put back when you come to it again (the page may still be loading, so it retries for about a second and a half). */
const SKEY = 'fiiyou:scroll'; let seq = 0;
const readStore = () => { try { return JSON.parse(sessionStorage.getItem(SKEY) || '{}'); } catch { return {}; } };
const writeStore = (o) => { try { const ks = Object.keys(o); if (ks.length > 60) ks.slice(0, ks.length - 60).forEach((k) => delete o[k]); sessionStorage.setItem(SKEY, JSON.stringify(o)); } catch { /* private mode */ } };
const stamp = () => { if (!history.state?.fk) history.replaceState({ ...(history.state || {}), fk: `${Date.now().toString(36)}-${++seq}` }, ''); return history.state.fk; };
const remember = () => { const o = readStore(); const k = stamp(); delete o[k]; o[k] = Math.round(window.scrollY); writeStore(o); };
function restoreScroll(y) {
  let tries = 0; let stop = false; const cancel = () => { stop = true; };
  ['wheel', 'touchstart', 'keydown'].forEach((e) => window.addEventListener(e, cancel, { once: true, passive: true }));   // the person scrolls by themselves: leave them alone
  const step = () => { if (stop) return; window.scrollTo(0, y); if (Math.abs(window.scrollY - y) > 2 && tries++ < 30) setTimeout(step, 50); };
  requestAnimationFrame(step);
}
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let lastPath = getPath();
window.addEventListener('popstate', () => {
  const now = getPath(); if (now === lastPath) return;   // only a pop-up (photo viewer...) closed: same page, nothing to restore
  lastPath = now; const y = readStore()[history.state?.fk]; restoreScroll(typeof y === 'number' ? y : 0);
});
window.addEventListener('pagehide', () => { try { remember(); } catch { /* ignore */ } });   // a reload keeps your place too
try { const y = readStore()[history.state?.fk]; if (typeof y === 'number' && y > 0) restoreScroll(y); } catch { /* ignore */ }

export function navigate(to, { replace = false } = {}) {
  const current = getPath().replace(/(.)\/+$/, '$1');
  if (!replace && to === current) { window.scrollTo(0, 0); return; }   // same page: no duplicate history entry
  if (!replace) remember();                                             // leaving this page: keep where you were on it
  // A chat opened from anywhere else (a profile, the map, a notification) gets the conversation list underneath it, so Back shows the list first
  if (!replace && /^\/chat\/[^/]+$/.test(to) && !/^\/chat(\/|$)/.test(current)) history.pushState({ fk: `${Date.now().toString(36)}-${++seq}` }, '', `${BASE}/chat`);
  history[replace ? 'replaceState' : 'pushState'](replace ? history.state : { fk: `${Date.now().toString(36)}-${++seq}` }, '', BASE + to);
  lastPath = getPath();
  emit();
  if (!replace) window.scrollTo(0, 0);
}

const safeDecode = (x) => { try { return decodeURIComponent(x); } catch { return x; } };

/** '/' -> {page:'home'} | '/map' -> {page:'map', rest:[]} | '/chat/abc' -> {page:'chat', rest:['abc']}
 *  '/dalin' -> {page:'profile', username:'dalin', rest:[]} | '/dalin/edit' -> {..., rest:['edit']} */
export function parseRoute(path) {
  const seg = path.split('/').filter(Boolean);
  if (!seg.length) return { page: 'home', rest: [] };
  if (isReserved(seg[0])) return { page: seg[0].toLowerCase(), rest: seg.slice(1) };
  return { page: 'profile', username: safeDecode(seg[0]), rest: seg.slice(1) };
}

/** Drop-in for <a href="...">: a real link (middle-click, copy address) that navigates without a reload. */
export function Link({ to, replace, onClick, ...props }) {
  return (
    <a
      href={BASE + to}
      {...props}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || props.target) return;
        e.preventDefault();
        navigate(to, { replace });
      }}
    />
  );
}

/** The hosts that mean "this platform", for turning a pasted address into an in-app link. */
const HOSTS = [...new Set([location.host, 'app.fiiyou.online'])];
/** A pasted address that is a profile / post / hashtag of this platform -> { kind, path, label }, otherwise null. */
export const internalLink = (url) => internalTarget(url, HOSTS);
/** The real address of a link inside the app (with the base path), for href. */
export const hrefOf = (to) => BASE + to;
const modified = (e) => e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;

/** A link to a person's profile: a real <a href="/username"> (open in a new tab, copy the address, long-press on a phone) that opens in the app without a reload.
 *  Give it the same className the old button had. onNavigate runs just before it goes (to close a pop-up). Without a usable username it is plain text. */
export function ProfileLink({ username, onNavigate, className = '', children, ...props }) {
  const to = profilePath(username);
  if (!to) return <span className={className}>{children}</span>;
  return (
    <a
      {...props}
      href={BASE + to}
      className={`pl${className ? ` ${className}` : ''}`}
      onClick={(e) => {
        props.onClick?.(e);
        if (modified(e) || props.target) return;
        e.preventDefault();
        onNavigate?.();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

/** Call once in main.jsx BEFORE createRoot(...).render(...).
 *  Old hash links keep working: /#/u/dennys -> /dennys, /#/me -> /me (App then rewrites it to /<username>),
 *  /#/chat/abc -> /chat/abc. Auth hashes like #access_token=... are left alone. */
export function bootRouter() {
  const m = location.hash.match(/^#(\/.*)$/);
  if (m) history.replaceState(null, '', BASE + m[1].replace(/^\/u\//, '/'));
  // Arriving straight on a chat (a notification, a link): put the conversation list underneath, once (a reload keeps its history entry, so it is skipped)
  const p = location.pathname; const at = getPath();
  if (/^\/chat\/[^/]+\/?$/.test(at) && !history.state?.fk) {
    history.replaceState({ fk: `${Date.now().toString(36)}-${++seq}` }, '', `${BASE}/chat`);
    history.pushState({ fk: `${Date.now().toString(36)}-${++seq}` }, '', p + location.search);
  }
}
export const bootRouterClean = bootRouter;   // alias, in case main.jsx already imports this name
