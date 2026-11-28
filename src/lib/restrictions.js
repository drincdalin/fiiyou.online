// Temporary account restrictions (supabase/migrations/0061_account_restrictions.sql). Pure helpers, no React or network.
// A moderator can stop an account from posting, commenting or messaging for a set time. The database refuses the action with the
// message `restricted` and the detail "<scope> <end time>", e.g. "comments 2026-12-03T12:20:00Z".

export const SCOPES = [['posts', 'Posts and questions'], ['comments', 'Comments and guestbook notes'], ['messages', 'Chat messages']];
const VERB = { posts: 'post', comments: 'comment', messages: 'send messages' };
/** Durations a moderator can pick: [hours, label]. The database accepts 1 to 8760 hours. */
export const DURATIONS = [[1, '1 hour'], [24, '1 day'], [72, '3 days'], [168, '1 week'], [720, '30 days'], [2160, '90 days'], [8760, '1 year']];

/** { scope, until: Date } from a database error, or null when it is any other error. */
export function parseRestricted(err) {
  const text = `${err?.message || ''} ${err?.details || ''}`;
  if (!/\brestricted\b/.test(text)) return null;
  const m = String(err?.details || '').match(/^(posts|comments|messages) (\d{4}-\d\d-\d\dT[\d:]+Z)/);
  const until = m ? new Date(m[2]) : null;
  return { scope: m ? m[1] : null, until: until && !Number.isNaN(+until) ? until : null };
}

const when = (d) => d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

/** One sentence for a person: "You cannot comment until 3 Dec 2026, 14:20." (null when the error is not a restriction.) */
export function restrictedMessage(err) {
  const r = parseRestricted(err); if (!r) return null;
  const what = r.scope ? VERB[r.scope] : 'do that';
  return r.until ? `You cannot ${what} until ${when(r.until)}. Your account is restricted.` : `You cannot ${what} right now. Your account is restricted.`;
}

/** The newest end time per scope from my_restrictions() rows: { posts: {until: Date, message}, comments: ..., messages: ... } (only the scopes that are restricted). */
export function byScope(rows, now = Date.now()) {
  const out = {};
  for (const r of rows || []) {
    const until = new Date(r.expires_at); if (Number.isNaN(+until) || +until <= now) continue;
    for (const s of r.scopes || []) if (!out[s] || +until > +out[s].until) out[s] = { until, message: r.user_message || '' };
  }
  return out;
}

/** "You cannot post or comment until ...": a banner text for the scopes the screen cares about, or null when none applies.
 *  scopes = e.g. ['comments']; the latest end among them is used. */
export function bannerText(map, scopes) {
  const hit = scopes.filter((s) => map?.[s]); if (!hit.length) return null;
  const until = hit.map((s) => map[s].until).reduce((a, b) => (+a > +b ? a : b));
  const verbs = hit.map((s) => VERB[s]);
  const list = verbs.length > 1 ? `${verbs.slice(0, -1).join(', ')} or ${verbs.at(-1)}` : verbs[0];
  return { text: `You cannot ${list} until ${when(until)}.`, message: map[hit[0]].message, until };
}
