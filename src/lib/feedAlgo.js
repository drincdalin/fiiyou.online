/* Feed Tuner: the pure part. Everything here is plain functions on plain data (no React, no storage, no network), so it can be tested on its own.
 *
 * A person's algorithm is a handful of human-sized choices:
 *   - for each signal (fresh, friends, nearby, popular, ...) how much it matters: Off / A little / Medium / A lot / Top priority
 *   - topics and words they want MORE of, and words they want LESS of (hidden, or just moved lower)
 *   - "keep it varied": no long runs from the same person
 *   - three small rules that always hold on top of the choices: your own posts never take more than one of every SELF_CAP_EVERY spots at the top,
 *     a post by someone else in its first OTHERS_FRESH_H hours climbs a little, and a post past STALE_DAYS from a non-friend keeps only a share of its likes
 * rankPosts() turns that + the loaded feed rows into the order the feed shows. It never throws on odd rows, never invents posts, and with every
 * signal off it falls back to plain newest-first. */

/** @typedef {'fresh'|'close'|'near'|'popular'|'talk'|'photos'|'reads'|'topics'} SignalId */
/** @typedef {0|1|2|3|4} Level */
/** @typedef {{ fresh: Level, close: Level, near: Level, popular: Level, talk: Level, photos: Level, reads: Level, topics: Level }} Weights */
/** @typedef {{ weights: Weights, boost: string[], mute: string[], muteMode: 'hide'|'lower', varied: boolean, hideSeen: boolean, chrono: boolean }} FeedAlgo (chrono = every algorithm off: newest first, nothing reordered, hidden or filtered; the rest is kept for when it is turned back on) */
/** @typedef {{ id: string, name: string, tagline: string, weights: Weights, varied: boolean }} Preset */
/** @typedef {{ meId?: string|null, localityId?: number|null, now?: number, seen?: Set<string>|null, ownOnly?: boolean }} RankContext (ownOnly = they are looking at their own posts: the own-post cap does not apply) */

/** What each level is called on screen, lowest to highest. */
export const LEVELS = ['Off', 'Low', 'Medium', 'High', 'Max'];
/** How much each level counts in the score. 0 = the signal is ignored. */
const LEVEL_VALUE = [0, 0.5, 1, 2, 3.5];

/** The signals, in the order the builder lists them. `hint` is the one plain sentence shown under the label. */
export const SIGNALS = /** @type {{ id: SignalId, label: string, hint: string, group: 'when'|'who'|'what' }[]} */ ([
  { id: 'fresh', group: 'when', label: 'Fresh posts', hint: 'Newer posts rise above older ones.' },
  { id: 'close', group: 'who', label: 'Friends and close connections', hint: 'Posts from your friends, a little more for those who post often and get noticed, and your own.' },
  { id: 'near', group: 'who', label: 'Close to home', hint: 'Posts tagged with your own locality.' },
  { id: 'popular', group: 'what', label: 'Popular posts', hint: 'Posts a lot of people liked.' },
  { id: 'talk', group: 'what', label: 'Lively conversations', hint: 'Posts people are commenting on.' },
  { id: 'photos', group: 'what', label: 'Photos', hint: 'Posts that come with a picture.' },
  { id: 'reads', group: 'what', label: 'Longer reads', hint: 'Posts with more to read than a quick line.' },
]);
export const TOPICS_SIGNAL = { id: /** @type {SignalId} */ ('topics'), label: 'Your topics', hint: 'Posts that mention a topic or word you added.' };

export const LIMITS = { terms: 20, termLength: 40 };
/** The Friends signal looks at up to this many of a friend's most recent loaded posts (see friendActivity). */
export const FRIEND_TOP = 8;

const w = (fresh, close, near, popular, talk, photos, reads, topics) => ({ fresh, close, near, popular, talk, photos, reads, topics });

/** Ready-made starting points. Picking one only fills in the choices; nothing changes until the person saves. */
export const PRESETS = /** @type {Preset[]} */ ([
  { id: 'balanced', name: 'Balanced', tagline: 'New posts first, with friends and popular posts nudged up.', weights: w(3, 2, 1, 1, 1, 0, 0, 2), varied: true },
  { id: 'fresh', name: 'Fresh First', tagline: 'Almost purely newest-first, like a timeline.', weights: w(4, 1, 1, 0, 0, 0, 0, 1), varied: false },
  { id: 'inner', name: 'Inner Circle', tagline: 'People you are close to come before everyone else.', weights: w(2, 4, 0, 1, 2, 0, 0, 1), varied: true },
  { id: 'deep', name: 'Deep Reads', tagline: 'Longer posts and real conversations, not quick one-liners.', weights: w(1, 1, 0, 1, 3, 0, 4, 2), varied: true },
  { id: 'visual', name: 'Picture This', tagline: 'Photos and well-liked posts lead the way.', weights: w(2, 1, 0, 3, 1, 4, 0, 1), varied: true },
  { id: 'local', name: 'Local Buzz', tagline: 'What is happening and being talked about around you.', weights: w(2, 1, 4, 2, 3, 0, 0, 1), varied: true },
]);
export const DEFAULT_PRESET_ID = 'balanced';
export const SIGNAL_IDS = /** @type {SignalId[]} */ ([...SIGNALS.map((s) => s.id), 'topics']);

const clampLevel = (n) => { const v = Math.round(Number(n)); return /** @type {Level} */ (Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : 2); };

/** @param {string} id @returns {FeedAlgo} a fresh copy (callers edit it freely) */
export function fromPreset(id = DEFAULT_PRESET_ID) {
  const p = PRESETS.find((x) => x.id === id) || PRESETS[0];
  return { weights: { ...p.weights }, boost: [], mute: [], muteMode: 'hide', varied: p.varied, hideSeen: false, chrono: false };   // hideSeen is opt-in now: by default a post you already saw just moves below the ones you have not (see rankPosts)
}
export const defaultAlgo = () => fromPreset(DEFAULT_PRESET_ID);

/** "Spoilers", " #Crypto " -> 'spoilers' / 'crypto'. The same folding is used for posts, so # and accents never matter. */
export function norm(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const cleanTerms = (list) => {
  const out = []; const seen = new Set();
  for (const t of Array.isArray(list) ? list : []) {
    const n = norm(t).slice(0, LIMITS.termLength).trim();
    if (n && !seen.has(n)) { seen.add(n); out.push(n); }
    if (out.length >= LIMITS.terms) break;
  }
  return out;
};
/** Adds one typed entry to a list (comma-separated input adds several). Returns a new list; duplicates and blanks are ignored. */
export function addTerms(list, typed) { return cleanTerms([...(list || []), ...String(typed ?? '').split(/[,\n;]+/)]); }

/** Anything -> a valid algorithm. Unknown or damaged values fall back to the default's, so stored data can never break the feed. */
export function sanitizeAlgo(raw) {
  const base = defaultAlgo(); const r = raw && typeof raw === 'object' ? raw : {};
  const weights = { ...base.weights };
  if (r.weights && typeof r.weights === 'object') for (const id of SIGNAL_IDS) if (r.weights[id] !== undefined) weights[id] = clampLevel(r.weights[id]);
  return { weights, boost: cleanTerms(r.boost), mute: cleanTerms(r.mute), muteMode: r.muteMode === 'lower' ? 'lower' : 'hide', varied: typeof r.varied === 'boolean' ? r.varied : base.varied, hideSeen: typeof r.hideSeen === 'boolean' ? r.hideSeen : base.hideSeen, chrono: r.chrono === true };
}

/** Which preset these choices still match (topics and words do not count), or null once they have been tweaked. */
export function presetOf(algo) {
  const a = sanitizeAlgo(algo);
  return PRESETS.find((p) => p.varied === a.varied && SIGNAL_IDS.every((id) => p.weights[id] === a.weights[id])) || null;
}
/** "Balanced", or "Custom" when tweaked. */
export const algoName = (algo) => (sanitizeAlgo(algo).chrono ? 'Newest first' : presetOf(algo)?.name || 'Custom');

/** Stable text of an algorithm: same choices = same string, so a screen can tell whether anything really changed. */
export const algoKey = (algo) => { const a = sanitizeAlgo(algo); return JSON.stringify([SIGNAL_IDS.map((id) => a.weights[id]), a.boost, a.mute, a.muteMode, a.varied, a.hideSeen, a.chrono]); };
export const sameAlgo = (a, b) => algoKey(a) === algoKey(b);

/* ---------------- scoring ---------------- */

const HALF_LIFE_H = 24;   // a post loses half its freshness every day
/** In a mixed feed, the person's own posts take at most one of every SELF_CAP_EVERY spots at the top (see spreadAuthors). */
export const SELF_CAP_EVERY = 4;
/** A post by someone else younger than this many hours gets the fresh-from-others bonus, which fades to nothing at the line. */
export const OTHERS_FRESH_H = 6;
/** How much that bonus is worth at its fullest, as a share of what one Fresh level counts: enough to climb over a slightly older post, never enough to take over. */
const OTHERS_FRESH_SHARE = 0.5;
/** Past this many days, a post by someone who is not a friend keeps only a share of its Popular and Lively pull (see staleKeep). */
export const STALE_DAYS = 7;
/** What is left of that pull in the first week past the line; it halves again every further week, so an old post's likes stop carrying it. */
const STALE_KEEP = 0.25;
/** Your own posts get this many hours near the top (half an hour) (so you see what you just posted), then they wait below everything from other people (a feed that is mostly yourself is a dead feed). */
export const OWN_FRESH_H = 0.5;
/** A post by someone who is not a friend is "old" after this many days, a friend's after OLD_DAYS_FRIEND. Old posts are never dropped, they come after everything newer. */
export const OLD_DAYS_OTHERS = 10;
export const OLD_DAYS_FRIEND = 21;
const cap = (n, top) => Math.min(1, Math.log1p(Math.max(0, n)) / Math.log1p(top));
const num = (x) => { const n = Number(x); return Number.isFinite(n) ? n : 0; };   // counts arrive as bigint-strings from the database; anything odd counts as 0

/** The searchable text of a post, folded the same way as the typed words, padded so a whole-word match is a simple includes(). */
const haystack = (p) => ` ${norm(`${p?.title ?? ''} ${p?.body ?? ''}`)} `;
export const mentions = (hay, term) => !!term && hay.includes(` ${term} `);
const countHits = (hay, terms) => { let n = 0; for (const t of terms) if (mentions(hay, t)) n++; return n; };

/** A friend's post scores 0.7 (they are a friend) up to 1 (a friend who is active right now). Without activity info (a bare signalsOf call) it is a plain 1, as it always was. */
const friendScore = (activity) => (activity === undefined ? 1 : 0.7 + 0.3 * Math.min(1, Math.max(0, activity)));

/**
 * How active each friend is, 0..1, from up to FRIEND_TOP (8) of their newest posts among the loaded rows.
 * Each post counts for how fresh it is (half), how liked (0.3) and how talked about (0.2); the friend's number is the mean of those, scaled by how many
 * of the 8 were actually found (1 post = 0.56 of the full weight, 8 posts = all of it), so one lucky post cannot outrank a steady poster.
 * Fewer than 8 posts is normal and fine; missing fields count as 0. Only friends appear in the result; the person's own posts keep their old fixed 0.6.
 * @returns {Map<string, number>} authorId -> 0..1
 */
export function friendActivity(rows, ctx = {}) {
  const now = ctx.now ?? Date.now(); const by = new Map();
  for (const p of Array.isArray(rows) ? rows : []) {
    if (!p || !p.author_is_friend || p.author_id == null) continue;
    const l = by.get(p.author_id); if (l) l.push(p); else by.set(p.author_id, [p]);
  }
  const out = new Map();
  for (const [id, list] of by) {
    const top = list.sort(byNewest).slice(0, FRIEND_TOP); let sum = 0;
    for (const p of top) {
      const t = Date.parse(p.created_at); const fresh = Number.isFinite(t) ? 0.5 ** (Math.max(0, (now - t) / 36e5) / HALF_LIFE_H) : 0;
      sum += 0.5 * fresh + 0.3 * cap(num(p.like_count), 20) + 0.2 * cap(num(p.comment_count), 10);
    }
    out.set(id, Math.min(1, Math.max(0, (sum / top.length) * (0.5 + 0.5 * (top.length / FRIEND_TOP)))));
  }
  return out;
}

/** 1 while a post is younger than STALE_DAYS, then STALE_KEEP halved for every further week: old likes stop being a reason to win a top spot. */
const staleKeep = (ageH) => (ageH <= STALE_DAYS * 24 ? 1 : STALE_KEEP * 0.5 ** Math.floor((ageH / 24 - STALE_DAYS) / STALE_DAYS));
/** Is this post somebody else's? Their own posts are scored by the old rules (they are never capped, damped or boosted against themselves). */
const isMine = (p, ctx) => !!(ctx.meId && p?.author_id === ctx.meId);

/**
 * 0..1: how much of the fresh-from-others bonus a post earns. Full for a post that has just gone up, nothing at OTHERS_FRESH_H or later,
 * nothing for the person's own posts. Unknown dates earn nothing.
 */
export function freshFromOthers(p, ctx = {}) {
  const now = ctx.now ?? Date.now(); const t = Date.parse(p?.created_at);
  if (!Number.isFinite(t) || isMine(p, ctx)) return 0;
  const ageH = Math.max(0, (now - t) / 36e5);
  return ageH >= OTHERS_FRESH_H ? 0 : 1 - ageH / OTHERS_FRESH_H;
}

/** 0..1 for every signal. A missing field simply gives 0 for that signal (no boost, no penalty), so a post without metadata is never dropped or broken. */
export function signalsOf(p, ctx = {}, boost = []) {
  const now = ctx.now ?? Date.now(); const t = Date.parse(p?.created_at);
  const ageH = Number.isFinite(t) ? Math.max(0, (now - t) / 36e5) : Infinity;
  const body = String(p?.body ?? '');
  const hasPhoto = !!p?.image_path || (Array.isArray(p?.extra_images) && p.extra_images.length > 0);
  const stale = Number.isFinite(ageH) && !p?.author_is_friend && !isMine(p, ctx) ? staleKeep(ageH) : 1;   // a post with no date is not "old", just not fresh
  return {
    fresh: Number.isFinite(ageH) ? 0.5 ** (ageH / HALF_LIFE_H) : 0,
    close: p?.author_is_friend ? friendScore(ctx.friendActivity?.get(p.author_id)) : (ctx.meId && p?.author_id === ctx.meId ? 0.6 : 0),
    near: ctx.localityId != null && p?.locality_id != null && Number(p.locality_id) === Number(ctx.localityId) ? 1 : 0,
    popular: cap(num(p?.like_count), 20) * stale,
    talk: cap(num(p?.comment_count), 10) * stale,
    photos: hasPhoto ? 1 : 0,
    reads: Math.min(1, Math.max(0, (body.length - 120) / 600)),
    topics: boost.length ? Math.min(1, countHits(haystack(p), boost) / 2) : 0,
  };
}

/** Higher = earlier in the feed. */
export function scorePost(p, algo, ctx = {}) {
  const a = sanitizeAlgo(algo); const s = signalsOf(p, ctx, a.boost);
  let total = 0; for (const id of SIGNAL_IDS) total += LEVEL_VALUE[a.weights[id]] * s[id];
  return total + LEVEL_VALUE[a.weights.fresh] * OTHERS_FRESH_SHARE * freshFromOthers(p, ctx);   // a new post by someone else climbs a little, even when likes are what the feed mostly ranks on
}

const byNewest = (x, y) => String(y?.created_at ?? '').localeCompare(String(x?.created_at ?? ''));

/** Is this post one the person asked not to see? Their own posts are never muted (a post you just wrote must not vanish). */
export function isMuted(p, algo, ctx = {}) {
  const a = sanitizeAlgo(algo);
  if (!a.mute.length) return false;
  if (ctx.meId && p?.author_id === ctx.meId) return false;
  return countHits(haystack(p), a.mute) > 0;
}

/**
 * Spreads authors out: walks the ranked list and, when the next post is by someone who just had one of the last two spots, takes the best post by somebody else instead.
 * With a meId, it also keeps the person's own posts to at most one of every SELF_CAP_EVERY spots (the last three spots may not already hold one), so their own
 * run of posts never takes over the top of a mixed feed. byAuthor false = only the own-post cap (the "keep it varied" switch is off). Nothing is dropped.
 */
function spreadAuthors(list, { meId = null, byAuthor = true } = {}) {
  const left = [...list]; const out = [];
  const mine = (r) => meId != null && r?.author_id === meId;
  const ownOk = () => SELF_CAP_EVERY < 2 || !out.slice(1 - SELF_CAP_EVERY).some(mine);   // may an own post go in the next spot?
  while (left.length) {
    const ok = ownOk(); const recent = new Set(out.slice(-2).map((r) => r?.author_id));
    let i = left.findIndex((r) => (ok || !mine(r)) && (!byAuthor || !recent.has(r?.author_id)));
    if (i < 0) i = left.findIndex((r) => ok || !mine(r));   // out of other people: the author rule gives way before the own-post cap
    if (i < 0) i = 0;                                        // only own posts left: a cap never drops one
    out.push(left.splice(i, 1)[0]);
  }
  return out;
}

/** Is this post past its time for this person? Their own posts after OWN_FRESH_H, a friend's after OLD_DAYS_FRIEND days, anyone else's after OLD_DAYS_OTHERS. A post with no date is not old. */
export function isTail(p, ctx = {}) {
  if (ctx.ownOnly === true) return false;   // their own history: age is the whole point there
  const t = Date.parse(p?.created_at); if (!Number.isFinite(t)) return false;
  const ageH = Math.max(0, ((ctx.now ?? Date.now()) - t) / 36e5);
  if (isMine(p, ctx)) return ageH > OWN_FRESH_H;
  return ageH > 24 * (p?.author_is_friend ? OLD_DAYS_FRIEND : OLD_DAYS_OTHERS);
}

/**
 * Orders feed rows by a person's algorithm.
 *
 * The feed is laid out in tiers, best first, and nothing is ever dropped by them:
 *   0  new to you, recent       ranked by the person's choices (score), authors spread out
 *   1  already seen, recent     the same, below everything you have not seen yet
 *   2  old, not seen            newest first (see isTail): old posts and your own older posts come after everything fresh
 *   3  old, already seen
 *   4  "show lower" words       always last
 * A refresh therefore opens on what is new, and a feed with little new in it ends in older posts instead of a wall of your own.
 * @param {any[]} rows feed rows as the database returns them (newest first)
 * @param {FeedAlgo|null|undefined} algo null / invalid = the default
 * @param {RankContext & { applyMutes?: boolean }} ctx applyMutes false = "show everything for now": muted and (with hideSeen) already-seen posts stay in. ctx.seen = ids already seen: they move down a tier, or are left out when the algorithm has hideSeen on; your own posts are never treated as seen. ctx.ownOnly = this is the person's own history, so the own-post cap and the tiers by age do not apply
 * @returns {{ rows: any[], hidden: number, seenHidden: number }} rows in display order, how many posts the muted words removed, and how many were left out because they were already seen
 */
export function rankPosts(rows, algo, ctx = {}) {
  const input = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const a = sanitizeAlgo(algo); const apply = ctx.applyMutes !== false;
  if (a.chrono) return { rows: [...input].sort(byNewest), hidden: 0, seenHidden: 0 };   // every algorithm off: exactly the plain newest-first feed
  let hidden = 0; let seenHidden = 0; const kept = [];
  const lowered = new Set(); const seenSoft = new Set();
  const seen = ctx.seen && ctx.seen.size ? ctx.seen : null;
  for (const p of input) {
    if (seen && seen.has(p.id) && !isMine(p, ctx)) {
      if (a.hideSeen && apply) { seenHidden++; continue; }
      if (!a.hideSeen) seenSoft.add(p);
    }
    if (apply && isMuted(p, a, ctx)) { if (a.muteMode === 'hide') { hidden++; continue; } lowered.add(p); }
    kept.push(p);
  }
  const live = SIGNAL_IDS.some((id) => a.weights[id] > 0 && (id !== 'topics' || a.boost.length));
  const meId = ctx.ownOnly === true ? null : (ctx.meId ?? null);   // their own history: the own-post cap has no place there (see spreadAuthors)
  const sctx = live ? { ...ctx, friendActivity: ctx.friendActivity ?? friendActivity(kept, ctx) } : ctx;   // the Friends signal looks at each friend's top 8 loaded posts
  const tail = new Set(); for (const p of kept) if (isTail(p, ctx)) tail.add(p);
  const tierOf = (p) => (lowered.has(p) ? 4 : (tail.has(p) ? 2 : 0) + (seenSoft.has(p) ? 1 : 0));
  const scored = kept.map((p) => ({ p, t: tierOf(p), s: live ? scorePost(p, a, sctx) : 0 }));
  scored.sort((x, y) => (x.t - y.t) || (x.t >= 2 && x.t < 4 ? byNewest(x.p, y.p) : (y.s - x.s) || byNewest(x.p, y.p)));
  const out = [];
  for (let t = 0; t <= 4; t++) {
    const group = scored.filter((x) => x.t === t).map((x) => x.p);
    out.push(...(t < 4 && (a.varied || meId != null) ? spreadAuthors(group, { meId, byAuthor: a.varied }) : group));
  }
  return { rows: out, hidden, seenHidden };
}

/**
 * Keeps a feed steady while it loads more: posts you have already been shown keep their places, new older posts are ranked and added at the end,
 * and newer ones (a refresh) are ranked and added at the top. Returns the ids in display order.
 * @param {string[]} previous ids as they were shown last time (may be empty)
 * @param {any[]} ranked the same rows, freshly ranked (all of them)
 * @param {any[]} rows the raw rows (for dates)
 */
export function stableOrder(previous, ranked, rows) {
  const ids = ranked.map((r) => r.id); const have = new Set(ids);
  const prev = (previous || []).filter((id) => have.has(id));
  if (!prev.length) return ids;
  const known = new Set(prev); const byId = new Map(rows.map((r) => [r.id, r]));
  const newest = prev.reduce((m, id) => { const t = String(byId.get(id)?.created_at ?? ''); return t > m ? t : m; }, '');
  const fresh = ids.filter((id) => !known.has(id));
  const top = fresh.filter((id) => String(byId.get(id)?.created_at ?? '') > newest);
  const bottom = fresh.filter((id) => !top.includes(id));
  return [...top, ...prev, ...bottom];
}

/* ---------------- plain-language summary ---------------- */

const PHRASE = { fresh: 'the newest posts', close: 'posts from friends and you', near: 'posts from your locality', popular: 'popular posts', talk: 'posts people are talking about', photos: 'posts with photos', reads: 'longer reads', topics: 'posts about your topics' };
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** A few readable sentences describing what the algorithm does, shown live in the builder. */
export function describeAlgo(algo) {
  const a = sanitizeAlgo(algo); const out = [];
  if (a.chrono) return ['Newest first. Every post, in the order it was posted: nothing is reordered, hidden or filtered.'];
  const on = SIGNAL_IDS.filter((id) => a.weights[id] > 0 && (id !== 'topics' || a.boost.length));
  const high = on.filter((id) => a.weights[id] >= 3).sort((x, y) => a.weights[y] - a.weights[x]);
  const mid = on.filter((id) => a.weights[id] === 2);
  const low = on.filter((id) => a.weights[id] === 1);
  if (!on.length) out.push('Every post shows up newest first, nothing is reordered.');
  if (high.length) out.push(`Puts first: ${list(high.map((id) => PHRASE[id]))}.`);
  if (mid.length) out.push(`Then lifts: ${list(mid.map((id) => PHRASE[id]))}.`);
  if (low.length) out.push(`Gives a small nudge to: ${list(low.map((id) => PHRASE[id]))}.`);
  if (a.boost.length) out.push(`You want more of: ${a.boost.join(', ')}.`);
  if (a.mute.length) out.push(a.muteMode === 'hide' ? `Hides posts that mention: ${a.mute.join(', ')}.` : `Moves posts that mention ${a.mute.join(', ')} to the bottom.`);
  if (a.varied) out.push('Mixes in different people, so nobody takes over your feed.');
  out.push(a.hideSeen ? 'Leaves out posts you have already seen.' : 'Puts posts you have already seen below the new ones.');
  out.push('Your own posts stay near the top for half an hour, then move down.');
  out.push('Old posts wait at the bottom.');
  return out;
}

/* ---------------- live preview ---------------- */

const SHORT = { fresh: 'Fresh', close: 'Friend', near: 'Nearby', popular: 'Popular', talk: 'Lively', photos: 'Photo', reads: 'Long read', topics: 'Your topic' };
const clip = (t, n) => { const x = String(t ?? '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x; };

/**
 * What an algorithm would do to the posts that are loaded right now, without changing anything: counts for the live badges and the first few posts.
 * @param {any[]} rows the loaded feed rows (newest first, as the feed holds them)
 * @param {FeedAlgo} algo
 * @param {RankContext} ctx
 * @returns {{ total: number, shown: number, hidden: number, seenHidden: number, lowered: number, boosted: number, moved: number, top: { id: string, label: string, why: string }[] }}
 */
export function previewAlgo(rows, algo, ctx = {}) {
  const input = Array.isArray(rows) ? rows.filter(Boolean) : [];
  const a = sanitizeAlgo(algo);
  const ranked = rankPosts(input, a, ctx);
  const kept = new Set(ranked.rows.map((p) => p.id));
  const plain = [...input].sort(byNewest).filter((p) => kept.has(p.id));   // the same posts, newest first: what "nothing reordered" would show
  const moved = ranked.rows.reduce((n, p, i) => n + (plain[i]?.id === p.id ? 0 : 1), 0);
  const boosted = !a.chrono && a.boost.length ? input.filter((p) => countHits(haystack(p), a.boost) > 0).length : 0;
  const lowered = !a.chrono && a.muteMode === 'lower' ? input.filter((p) => isMuted(p, a, ctx)).length : 0;
  const actx = { ...ctx, friendActivity: friendActivity(ranked.rows, ctx) };
  const top = ranked.rows.slice(0, 5).map((p) => {
    const s = signalsOf(p, actx, a.boost); let best = ''; let max = 0;
    for (const id of SIGNAL_IDS) { const v = LEVEL_VALUE[a.weights[id]] * s[id]; if (v > max) { max = v; best = SHORT[id]; } }
    return { id: p.id, label: clip(p.title || p.body || 'Post', 56), why: a.chrono ? '' : best };
  });
  return { total: input.length, shown: ranked.rows.length, hidden: ranked.hidden, seenHidden: ranked.seenHidden, lowered, boosted, moved, top };
}
