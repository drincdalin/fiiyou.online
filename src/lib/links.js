/* Where links inside the platform go. Pure (no DOM, no router), so it can be tested on its own.
 *   profilePath('Dalin')              -> '/dalin'
 *   internalTarget('https://app.fiiyou.online/dalin', hosts) -> { kind: 'profile', path: '/dalin', label: '@dalin' }
 * Only addresses on this platform's own hosts count; every other address is left exactly as it was written. */

const RESERVED = ['home', 'me', 'u', 'map', 'people', 'chat', 'messages', 'post', 'admin', 'notifications', 'invite', 'tag', 'search', 'login', 'signup', 'auth', 'settings', 'about', 'help', 'privacy', 'terms', 'api', 'assets', 'icons', 'accessibility'];
const USERNAME = /^[A-Za-z0-9_]{2,30}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeDecode = (x) => { try { return decodeURIComponent(x); } catch { return x; } };

/** '/dalin' for a username (case does not matter, a leading @ is ignored). Empty string when there is no usable name. */
export function profilePath(username) {
  const u = String(username ?? '').trim().replace(/^@/, '').toLowerCase();
  return USERNAME.test(u) ? `/${encodeURIComponent(u)}` : '';
}

/** Splits trailing sentence punctuation off a pasted address: "see https://x.y/dalin)." -> ['https://x.y/dalin', ').'] */
export function splitTrailing(url) {
  const m = /^(.*?)([).,;:!?'"\]]+)$/.exec(url);
  return m && m[1] ? [m[1], m[2]] : [url, ''];
}

/**
 * Is this address a page of this platform that the app can open without a reload? Profiles (/dalin, /@dalin, /u/dalin), posts (/post/<id>) and hashtags (/tag/x).
 * @param {string} url
 * @param {string[]} hosts the hosts that mean "this platform" (e.g. the current location.host and the public app host)
 * @returns {{ kind: 'profile'|'post'|'tag', path: string, label: string } | null}
 */
export function internalTarget(url, hosts = []) {
  let u; try { u = new URL(String(url).trim()); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.host.toLowerCase();
  if (!hosts.some((h) => String(h).toLowerCase() === host)) return null;
  const seg = u.pathname.split('/').filter(Boolean).map(safeDecode);
  if (!seg.length) return null;
  const first = seg[0].toLowerCase();
  if (first === 'post' && seg[1] && UUID.test(seg[1])) return { kind: 'post', path: `/post/${seg[1].toLowerCase()}`, label: 'Post' };
  if (first === 'tag' && seg[1]) { const t = seg[1].toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 32); return t ? { kind: 'tag', path: `/tag/${encodeURIComponent(t)}`, label: `#${t}` } : null; }
  const name = first === 'u' ? seg[1] : seg[0].replace(/^@/, '');
  if (first !== 'u' && RESERVED.includes(first)) return null;
  const path = profilePath(name);
  return path ? { kind: 'profile', path, label: `@${decodeURIComponent(path.slice(1))}` } : null;   // usernames are lower-case everywhere, so the label is too
}
