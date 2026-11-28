import { useEffect, useState } from 'react';
import { Prohibit } from '@phosphor-icons/react';
import { safety } from '../index.js';
import { byScope, bannerText } from '../lib/restrictions.js';

// One shared copy of "what am I not allowed to do right now", refreshed at most once a minute, so ten screens do not make ten calls.
let rows = []; let at = 0; let busy = null; const subs = new Set();
const TTL = 60000;
function load(force = false) {
  if (busy) return busy;
  if (!force && Date.now() - at < TTL) return Promise.resolve();
  busy = safety.myRestrictions().then((r) => { rows = r; at = Date.now(); subs.forEach((f) => f(rows)); }).finally(() => { busy = null; });
  return busy;
}
/** Asks the database again now (call it after an action was refused with `restricted`, or after sign-out/in). */
export const refreshRestrictions = () => load(true);
export const clearRestrictions = () => { rows = []; at = 0; subs.forEach((f) => f(rows)); };

/** { posts: { until: Date, message }, comments: ..., messages: ... }: only the scopes that are restricted right now. */
export function useRestrictions() {
  const [list, setList] = useState(rows);
  useEffect(() => { subs.add(setList); load(); return () => { subs.delete(setList); }; }, []);
  return byScope(list);
}

/** "You cannot comment until 3 Dec, 14:20." + the reason the moderator gave. Renders nothing when none of the scopes applies. */
export function RestrictionBanner({ scopes }) {
  const b = bannerText(useRestrictions(), scopes); if (!b) return null;
  return (<div className="restrictbanner" role="status"><Prohibit size={18} weight="bold" aria-hidden="true" /><div><b>{b.text}</b>{b.message && <p>{b.message}</p>}</div></div>);
}
