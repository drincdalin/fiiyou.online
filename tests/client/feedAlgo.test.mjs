import test from 'node:test'; import assert from 'node:assert/strict';
import { PRESETS, SIGNAL_IDS, fromPreset, defaultAlgo, sanitizeAlgo, presetOf, algoName, sameAlgo, addTerms, norm, signalsOf, scorePost, isMuted, rankPosts, stableOrder, describeAlgo, previewAlgo, friendActivity, FRIEND_TOP, algoKey, LIMITS, SELF_CAP_EVERY, OTHERS_FRESH_H, STALE_DAYS, freshFromOthers } from '../../src/lib/feedAlgo.js';
import { getSeenIds, markSeen, clearSeen, _resetSeenForTests, CAP, TTL_MS } from '../../src/lib/seenStore.js';
import { parseState, getState, patchState, saveCustom, chooseDefault, recordDismissal, shouldPrompt, emptyState, PROMPT_GAP_MS, MAX_DISMISSALS, chooseChrono, syncNow, getSync, mergeStates, normalize, toWire, _resetForTests } from '../../src/lib/feedAlgoStore.js';

const NOW = Date.parse('2026-11-28T12:00:00Z');
const hoursAgo = (h) => new Date(NOW - h * 36e5).toISOString();
const post = (id, over = {}) => ({ id, author_id: `a-${id}`, created_at: hoursAgo(1), body: 'hello', like_count: 0, comment_count: 0, author_is_friend: false, image_path: null, extra_images: [], locality_id: null, ...over });
const ids = (r) => r.rows.map((p) => p.id);
const only = (weights, extra = {}) => sanitizeAlgo({ weights: Object.fromEntries(SIGNAL_IDS.map((id) => [id, 0])), varied: false, ...extra, ...(weights ? { weights: { ...Object.fromEntries(SIGNAL_IDS.map((id) => [id, 0])), ...weights } } : {}) });
const ctx = { now: NOW, meId: 'me', localityId: 7 };

test('presets are valid, distinct, and the default exists', () => {
  assert.ok(PRESETS.length >= 4); assert.deepEqual(new Set(PRESETS.map((p) => p.id)).size, PRESETS.length);
  for (const p of PRESETS) { assert.deepEqual(Object.keys(p.weights).sort(), [...SIGNAL_IDS].sort()); assert.ok(Object.values(p.weights).every((v) => v >= 0 && v <= 4)); assert.equal(presetOf(fromPreset(p.id))?.id, p.id); }
  assert.equal(algoName(defaultAlgo()), 'Balanced');
});
test('fromPreset gives an independent copy', () => { const a = fromPreset('fresh'); a.weights.fresh = 0; assert.equal(fromPreset('fresh').weights.fresh, 4); });

test('sanitizeAlgo repairs anything', () => {
  for (const bad of [null, undefined, 5, 'x', [], {}, { weights: 'no' }, { weights: { fresh: 'abc' } }]) assert.ok(sameAlgo(sanitizeAlgo(bad), sanitizeAlgo(sanitizeAlgo(bad)))), assert.equal(sanitizeAlgo(bad).muteMode, 'hide');
  const a = sanitizeAlgo({ weights: { fresh: 99, close: -3, near: 2.6, popular: NaN }, boost: ['  Café ', 'cafe', '', '#Music'], mute: 'nope', muteMode: 'weird', varied: 'yes' });
  assert.equal(a.weights.fresh, 4); assert.equal(a.weights.close, 0); assert.equal(a.weights.near, 3); assert.equal(a.weights.popular, 2);   // NaN falls back to Medium
  assert.deepEqual(a.boost, ['cafe', 'music']); assert.deepEqual(a.mute, []); assert.equal(a.muteMode, 'hide'); assert.equal(typeof a.varied, 'boolean');
});
test('terms are folded, de-duplicated and capped', () => {
  assert.equal(norm(' #Crème-Brûlée! '), 'creme brulee');
  assert.deepEqual(addTerms(['news'], 'Sport, #news ,  , Ünï'), ['news', 'sport', 'uni']);
  assert.equal(addTerms([], Array.from({ length: 40 }, (_, i) => `w${i}`).join(',')).length, LIMITS.terms);
  assert.equal(addTerms([], 'x'.repeat(200))[0].length, LIMITS.termLength);
});
test('presetOf turns into Custom when tweaked, and ignores topics and words', () => {
  const a = fromPreset('inner'); a.boost = ['music']; assert.equal(presetOf(a).id, 'inner');
  a.weights.near = 3; assert.equal(presetOf(a), null); assert.equal(algoName(a), 'Custom');
});

test('fresh: newer ranks first, and a missing date is just not fresh (not an error)', () => {
  const a = only({ fresh: 4 });
  assert.deepEqual(ids(rankPosts([post('old', { created_at: hoursAgo(48) }), post('new', { created_at: hoursAgo(1) }), post('nodate', { created_at: undefined })], a, ctx)), ['new', 'old', 'nodate']);
});
test('close connections beat newer strangers when friends matter most; own posts count a little', () => {
  const a = only({ close: 4, fresh: 1 });
  const r = rankPosts([post('stranger', { created_at: hoursAgo(1) }), post('friend', { created_at: hoursAgo(20), author_is_friend: true }), post('mine', { author_id: 'me', created_at: hoursAgo(0.25) })], a, ctx);
  assert.deepEqual(ids(r), ['friend', 'mine', 'stranger']);
});
test('near only counts when both localities are known and equal', () => {
  const s = (loc, mine) => signalsOf(post('x', { locality_id: loc }), { now: NOW, localityId: mine }).near;
  assert.equal(s(7, 7), 1); assert.equal(s(8, 7), 0); assert.equal(s(null, 7), 0); assert.equal(s(7, null), 0);
});
test('popular and talk use counts, including strings and junk', () => {
  const a = only({ popular: 4 });
  assert.deepEqual(ids(rankPosts([post('a', { like_count: '2' }), post('b', { like_count: '15' }), post('c', { like_count: undefined }), post('d', { like_count: 'abc' })], a, ctx)).slice(0, 2), ['b', 'a']);
  assert.equal(signalsOf(post('x', { comment_count: 10 }), ctx).talk, 1);
});
test('photos and long reads', () => {
  assert.deepEqual(ids(rankPosts([post('text'), post('pic', { image_path: 'p/1.jpg' }), post('more', { extra_images: ['a'] })], only({ photos: 4 }), ctx)).slice(0, 2).sort(), ['more', 'pic']);
  const long = 'word '.repeat(200);
  assert.deepEqual(ids(rankPosts([post('short', { body: 'hi' }), post('long', { body: long }), post('nobody', { body: null })], only({ reads: 4 }), ctx))[0], 'long');
});
test('topics lift posts that mention them (whole words, accents and # ignored)', () => {
  const a = only({ topics: 4 }, { boost: ['cafe'] });
  const r = rankPosts([post('no', { body: 'cafeteria today' }), post('yes', { body: 'Best #Café in town' }), post('t', { body: null, title: 'cafe night' })], a, ctx);
  assert.deepEqual(ids(r).slice(0, 2).sort(), ['t', 'yes']); assert.equal(ids(r)[2], 'no');
  assert.equal(scorePost(post('z'), only({ topics: 4 }), ctx), 0);   // topics level with no topics added changes nothing
});

test('all signals off = plain newest first (and a topics level with no topics counts as off)', () => {
  const rows = [post('b', { created_at: hoursAgo(5) }), post('a', { created_at: hoursAgo(1) }), post('c', { created_at: hoursAgo(9) })];
  assert.deepEqual(ids(rankPosts(rows, only({}), ctx)), ['a', 'b', 'c']);
  assert.deepEqual(ids(rankPosts(rows, only({ topics: 4 }), ctx)), ['a', 'b', 'c']);
});
test('ties fall back to newest first, and equal timestamps keep a stable order', () => {
  const rows = [post('a', { created_at: hoursAgo(3) }), post('b', { created_at: hoursAgo(2) })];
  assert.deepEqual(ids(rankPosts(rows, only({ close: 4 }), ctx)), ['b', 'a']);
});

test('mutes hide whole words, never the person\'s own posts, and report how many', () => {
  const a = sanitizeAlgo({ ...defaultAlgo(), mute: ['spoiler', 'crypto'] });
  const rows = [post('s', { body: 'big SPOILER ahead' }), post('c', { body: 'all about #Crypto' }), post('ok', { body: 'spoilers? no: spoiled milk' }), post('mine', { author_id: 'me', body: 'my crypto post' })];
  const r = rankPosts(rows, a, ctx); assert.equal(r.hidden, 2); assert.deepEqual(ids(r).sort(), ['mine', 'ok']);
  assert.equal(isMuted(rows[3], a, ctx), false);
});
test('"show lower" keeps muted posts but always below the rest; "show everything" keeps them in place', () => {
  const rows = [post('muted', { body: 'crypto', like_count: 50, created_at: hoursAgo(1) }), post('fine', { body: 'tea', created_at: hoursAgo(30) })];
  const low = rankPosts(rows, sanitizeAlgo({ ...fromPreset('balanced'), mute: ['crypto'], muteMode: 'lower' }), ctx);
  assert.deepEqual(ids(low), ['fine', 'muted']); assert.equal(low.hidden, 0);
  const all = rankPosts(rows, sanitizeAlgo({ ...fromPreset('balanced'), mute: ['crypto'] }), { ...ctx, applyMutes: false });
  assert.equal(all.rows.length, 2); assert.equal(all.hidden, 0);
});
test('muting everything leaves an empty list the screen can recover from (hidden = how many)', () => {
  const r = rankPosts([post('a', { body: 'x' }), post('b', { body: 'x y' })], sanitizeAlgo({ ...defaultAlgo(), mute: ['x'] }), ctx);
  assert.equal(r.rows.length, 0); assert.equal(r.hidden, 2);
});

test('keep it varied spreads one person\'s posts out and drops nothing', () => {
  const rows = ['1', '2', '3', '4'].map((n, i) => post(`a${n}`, { author_id: 'A', created_at: hoursAgo(i) })).concat([post('b1', { author_id: 'B', created_at: hoursAgo(10) }), post('c1', { author_id: 'C', created_at: hoursAgo(11) })]);
  const r = rankPosts(rows, only({ fresh: 4 }, { varied: true }), ctx);
  assert.equal(r.rows.length, 6);
  assert.deepEqual(ids(r).slice(0, 4), ['a1', 'b1', 'c1', 'a2']);   // A, B, C, then A again: nobody twice within three spots while others are available
  assert.deepEqual(new Set(ids(r)), new Set(rows.map((p) => p.id)));
});

/* ---------------- own posts, new posts from others, stale popularity ---------------- */

/** The most of their own posts ('me') that ever sit in `every` consecutive spots in a row. */
const ownDensity = (out, every = SELF_CAP_EVERY) => { let most = 0; for (let i = 0; i + every <= out.length; i++) { const n = out.slice(i, i + every).filter((id) => String(id).startsWith('me')).length; if (n > most) most = n; } return most; };

/** Four of their own posts (those score highest) mixed with twelve from other people. */
const capRows = () => [
  ...Array.from({ length: 4 }, (_, i) => post(`me${i}`, { author_id: 'me', created_at: hoursAgo(0.05 + i * 0.05) })),
  ...Array.from({ length: 12 }, (_, i) => post(`o${i}`, { author_id: `o-${i}`, created_at: hoursAgo(i + 2) })),
];

test('their own posts never take more than one of every SELF_CAP_EVERY spots at the top', () => {
  assert.equal(SELF_CAP_EVERY, 4);
  const rows = capRows();
  const out = ids(rankPosts(rows, only({ close: 4 }, { varied: true }), ctx));   // their own posts score highest, so alone they would fill the top
  assert.deepEqual(out.slice(0, 4), ['me0', 'o0', 'o1', 'o2']);   // their newest leads, then three other people before the next one of theirs
  assert.equal(ownDensity(out), 1);
  assert.equal(out.length, rows.length);   // spread out, never dropped
});
test('ctx.ownOnly turns the own-post cap off, because that is their own history', () => {
  const a = only({ close: 4 }, { varied: true });
  const history = ids(rankPosts(capRows(), a, { ...ctx, ownOnly: true }));
  assert.deepEqual(history.slice(0, 4), ['me0', 'o0', 'o1', 'me1']);   // only "keep it varied" left: their posts stay in the order they wrote them
  assert.equal(ownDensity(history), 2);
  assert.deepEqual(history.filter((id) => id.startsWith('me')), ['me0', 'me1', 'me2', 'me3']);
});

test('a 2-hour-old post by someone else climbs over a 3-day-old popular post (default preset)', () => {
  const other = post('new', { author_id: 'x', created_at: hoursAgo(2) });
  const popular = post('liked', { author_id: 'y', created_at: hoursAgo(72), like_count: 40, comment_count: 8 });
  assert.deepEqual(ids(rankPosts([popular, other], defaultAlgo(), ctx)), ['new', 'liked']);
  assert.equal(signalsOf(post('h', { created_at: hoursAgo(24) }), ctx).fresh, 0.5);   // the Fresh signal still halves every 24 hours
  assert.ok(Math.abs(freshFromOthers(post('h', { created_at: hoursAgo(2) }), ctx) - 2 / 3) < 1e-12);   // the bonus fades evenly to nothing at the line
  assert.equal(freshFromOthers(post('h', { created_at: hoursAgo(OTHERS_FRESH_H) }), ctx), 0);
  assert.equal(freshFromOthers(post('h', { author_id: 'me', created_at: hoursAgo(0.1) }), ctx), 0);   // their own posts get no bonus
});

test('an old popular post from someone who is not a friend is damped, not removed', () => {
  const a = only({ popular: 4, talk: 4 });
  const old = post('old', { author_id: 'x', created_at: hoursAgo(24 * (STALE_DAYS + 1)), like_count: 100, comment_count: 100 });
  const recent = post('recent', { author_id: 'y', created_at: hoursAgo(48), like_count: 3, comment_count: 3 });
  assert.deepEqual(ids(rankPosts([old, recent], a, ctx)), ['recent', 'old']);   // still in the feed, just below
  assert.ok(scorePost({ ...old, author_is_friend: true }, a, ctx) > scorePost(old, a, ctx));   // a friend's old post keeps its pull
  assert.equal(signalsOf(post('young', { created_at: hoursAgo(24 * (STALE_DAYS - 1)), like_count: 100 }), ctx).popular, 1);   // under a week: untouched
});

test('ranking is deterministic: the same rows and ctx.now give the same order', () => {
  const rows = [...capRows(), post('liked', { author_id: 'z', created_at: hoursAgo(72), like_count: 40, comment_count: 8 })];
  const first = ids(rankPosts(rows, defaultAlgo(), ctx));
  assert.deepEqual(ids(rankPosts(rows, defaultAlgo(), ctx)), first);
  assert.deepEqual(ids(rankPosts([...rows].reverse(), defaultAlgo(), ctx)), first);   // the order they arrive in does not matter either
});

test('the cap and the boosts never lose a post: the same ids come out as went in', () => {
  const rows = [
    post('me1', { author_id: 'me', created_at: hoursAgo(1) }),
    post('me2', { author_id: 'me', created_at: hoursAgo(2), like_count: 3 }),
    post('me3', { author_id: 'me', created_at: hoursAgo(3) }),
    post('n1', { author_id: 'n', created_at: hoursAgo(0.5) }),
    post('n2', { author_id: 'm', created_at: hoursAgo(30), like_count: 50 }),
    post('n3', { author_id: 'k', created_at: hoursAgo(24 * 9), like_count: 99, comment_count: 99 }),
    post('f1', { author_id: 'f', created_at: hoursAgo(24 * 9), author_is_friend: true }),
    { id: 'bare' },
  ];
  const out = ids(rankPosts(rows, defaultAlgo(), { ...ctx, seen: new Set(['me1']) }));
  assert.equal(out.length, rows.length);   // their own already-seen post stays too
  assert.deepEqual([...out].sort(), rows.map((r) => r.id).sort());
});

test('odd input never throws', () => {
  assert.deepEqual(rankPosts(null, null).rows, []); assert.deepEqual(rankPosts(undefined, {}, {}).rows, []);
  const r = rankPosts([null, undefined, {}, { id: 'x' }, post('y')], defaultAlgo(), ctx); assert.equal(r.rows.length, 3);
});
test('ranking does not change the input', () => { const rows = [post('a'), post('b', { like_count: 9 })]; const copy = JSON.stringify(rows); rankPosts(rows, defaultAlgo(), ctx); assert.equal(JSON.stringify(rows), copy); });

test('stableOrder keeps what was already shown, appends older, prepends newer', () => {
  const rows = [post('n', { created_at: hoursAgo(0.5) }), post('a', { created_at: hoursAgo(2) }), post('b', { created_at: hoursAgo(3) }), post('o', { created_at: hoursAgo(40) })];
  const ranked = [rows[3], rows[0], rows[2], rows[1]];   // a ranking that wants 'o' first
  assert.deepEqual(stableOrder(['b', 'a'], ranked, rows), ['n', 'b', 'a', 'o']);
  assert.deepEqual(stableOrder([], ranked, rows), ['o', 'n', 'b', 'a']);
  assert.deepEqual(stableOrder(['gone', 'a'], ranked, rows).filter((x) => x === 'gone'), []);   // a deleted post is forgotten
});

test('describeAlgo reads like a sentence', () => {
  const lines = describeAlgo({ ...fromPreset('inner'), boost: ['music'], mute: ['spoiler'] });
  assert.match(lines.join(' '), /Puts first: posts from friends/); assert.match(lines.join(' '), /more of: music/); assert.match(lines.join(' '), /Hides posts that mention: spoiler/);
  assert.match(describeAlgo(only({}))[0], /newest first/);
  assert.match(describeAlgo({ ...fromPreset('fresh'), mute: ['x'], muteMode: 'lower' }).join(' '), /to the bottom/);
});

/* ---------------- store ---------------- */
const fakeStorage = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k), m }; };

test('a new account has not decided, and gets the default algorithm', () => {
  _resetForTests(); const st = fakeStorage(); const s = getState('u1', { storage: st });
  assert.equal(s.hasChosen, null); assert.ok(sameAlgo(s.algo, defaultAlgo())); assert.equal(shouldPrompt(s, NOW), true);
  assert.equal(getState('u1', { storage: st }), s);   // same object while nothing changed (React identity)
});
test('save / use default persist per account and stop the pop-up', () => {
  _resetForTests(); const st = fakeStorage();
  const a = { ...fromPreset('deep'), boost: ['books'] };
  saveCustom('u1', a, { storage: st }); const s = getState('u1', { storage: st });
  assert.equal(s.hasChosen, 'custom'); assert.equal(algoName(s.algo), 'Deep Reads'); assert.deepEqual(s.algo.boost, ['books']); assert.equal(shouldPrompt(s, NOW), false);
  assert.equal(getState('u2', { storage: st }).hasChosen, null);   // another account on the same device is untouched
  chooseDefault('u2', { storage: st }); assert.equal(getState('u2', { storage: st }).hasChosen, 'default'); assert.equal(shouldPrompt(getState('u2', { storage: st }), NOW), false);
  _resetForTests(); assert.equal(getState('u1', { storage: st }).hasChosen, 'custom');   // survives a reload
});
test('dismissing waits a week, and stops for good after the limit', () => {
  _resetForTests(); const st = fakeStorage();
  recordDismissal('u', { storage: st, now: NOW }); let s = getState('u', { storage: st });
  assert.equal(s.dismissCount, 1); assert.equal(shouldPrompt(s, NOW + 1000), false); assert.equal(shouldPrompt(s, NOW + PROMPT_GAP_MS), true);
  recordDismissal('u', { storage: st, now: NOW + PROMPT_GAP_MS }); s = getState('u', { storage: st });
  assert.equal(s.dismissCount, MAX_DISMISSALS); assert.equal(shouldPrompt(s, NOW + 10 * PROMPT_GAP_MS), false);
  assert.equal(s.hasChosen, null);   // still "not configured": the Settings entry keeps inviting, only the launch card stops
});
test('damaged or foreign stored data never breaks anything', () => {
  for (const raw of [null, '', '{', '[]', '"x"', '{"algo":5,"hasChosen":"maybe","dismissCount":"many"}']) { const s = parseState(raw); assert.equal(s.hasChosen, null); assert.ok(sameAlgo(s.algo, defaultAlgo())); assert.equal(s.dismissCount, 0); }
  assert.equal(emptyState().hasChosen, null);
});
test('blocked storage keeps the choice in memory for the session', () => {
  _resetForTests(); const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.doesNotThrow(() => saveCustom('u9', fromPreset('local'), { storage: bad }));
  assert.equal(getState('u9', { storage: bad }).hasChosen, 'custom'); assert.equal(algoName(getState('u9', { storage: bad }).algo), 'Local Buzz');
});
test('listeners hear about changes', async () => {
  _resetForTests(); const st = fakeStorage(); const mod = await import('../../src/lib/feedAlgoStore.js'); let n = 0; const off = mod.subscribe(() => n++);
  patchState('u5', { hasChosen: 'default' }, { storage: st }); assert.equal(n, 1); off(); patchState('u5', { hasChosen: 'custom' }, { storage: st }); assert.equal(n, 1);
});

/* ---------------- Feed Tuner: account sync (profiles.feed_prefs) ---------------- */
const mkStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); }, m }; };
const later = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('first load: an account with no feed_prefs gets this browser\'s settings, including the old fy:diy: key', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push([u, v]); } });
  const st = mkStore(); st.setItem('fy:diy:u1', JSON.stringify({ algo: { boost: ['cycling'] }, decided: 'custom', dismissals: 1, lastPromptAt: 5, updatedAt: 100 }));
  await syncNow('u1', { storage: st });
  assert.equal(sent.length, 1); assert.equal(sent[0][0], 'u1');
  assert.equal(sent[0][1].hasChosen, 'custom'); assert.deepEqual(sent[0][1].algo.boost, ['cycling']); assert.equal(sent[0][1].dismissCount, 1); assert.equal(sent[0][1].lastDismissedAt, 5);
  assert.ok(st.getItem('fy:tuner:u1')); assert.equal(st.getItem('fy:diy:u1'), null);   // moved to the new key
  assert.equal(getSync('u1').hydrated, true); assert.equal(getSync('u1').phase, 'saved');
});
test('first load with nothing anywhere writes nothing', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push(v); } });
  await syncNow('u1', { storage: mkStore() }); assert.equal(sent.length, 0); assert.equal(getSync('u1').hydrated, true);
});
test('the account\'s newer choice wins on another device, and dismissals keep the larger count', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => ({ v: 1, algo: { mute: ['spoilers'] }, hasChosen: 'custom', dismissCount: 0, lastDismissedAt: 0, updatedAt: 500 }), saveFeedPrefs: async (u, v) => { sent.push(v); } });
  const st = mkStore(); st.setItem('fy:tuner:u1', JSON.stringify({ v: 2, algo: { boost: ['x'] }, hasChosen: 'default', dismissCount: 2, lastDismissedAt: 9, updatedAt: 100 }));
  await syncNow('u1', { storage: st }); const g = getState('u1', { storage: st });
  assert.deepEqual(g.algo.mute, ['spoilers']); assert.equal(g.hasChosen, 'custom'); assert.equal(g.dismissCount, 2);
  assert.equal(sent.length, 1); assert.equal(sent[0].dismissCount, 2);   // the merged counters went back up
});
test('a dismissal on one device never undoes a choice made on another', () => {
  const chose = { ...emptyState(), hasChosen: 'custom', updatedAt: 500, algo: fromPreset('deep') };
  const dismissed = { ...emptyState(), dismissCount: 1, lastDismissedAt: 900, updatedAt: 0 };
  const m = mergeStates(dismissed, chose); assert.equal(m.hasChosen, 'custom'); assert.equal(algoName(m.algo), 'Deep Reads'); assert.equal(m.dismissCount, 1);
});
test('a change is applied here at once, then sent to the account', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push(v); } }); const st = mkStore();
  saveCustom('u1', fromPreset('local'), { storage: st, pushDelay: 5 });
  assert.equal(getState('u1', { storage: st }).hasChosen, 'custom'); assert.equal(getSync('u1').phase, 'saving'); assert.equal(sent.length, 0);
  await later(); assert.equal(sent.length, 1); assert.equal(algoName(sent[0].algo), 'Local Buzz'); assert.equal(getSync('u1').phase, 'saved');
  assert.deepEqual(Object.keys(sent[0]).sort(), ['algo', 'dismissCount', 'hasChosen', 'lastDismissedAt', 'updatedAt', 'v']);
});
test('a burst of changes becomes one write with the last value', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push(v); } }); const st = mkStore();
  saveCustom('u1', fromPreset('fresh'), { storage: st, pushDelay: 10 }); saveCustom('u1', fromPreset('deep'), { storage: st, pushDelay: 10 });
  await later(); assert.equal(sent.length, 1); assert.equal(algoName(sent[0].algo), 'Deep Reads');
});
test('offline: nothing throws, the local copy is kept, the next sync retries', async () => {
  let down = true; const sent = [];
  _resetForTests({ loadFeedPrefs: async () => { if (down) throw new Error('offline'); return null; }, saveFeedPrefs: async (u, v) => { if (down) throw new Error('offline'); sent.push(v); } }); const st = mkStore();
  await syncNow('u1', { storage: st }); assert.equal(getSync('u1').hydrated, true); assert.equal(getSync('u1').phase, 'offline');   // the launch card may still decide from this browser's copy
  assert.doesNotThrow(() => saveCustom('u1', fromPreset('visual'), { storage: st, pushDelay: 5 }));
  await later(); assert.equal(getSync('u1').phase, 'offline'); assert.equal(getState('u1', { storage: st }).hasChosen, 'custom');
  down = false; await syncNow('u1', { storage: st }); assert.equal(sent.length, 1); assert.equal(algoName(sent[0].algo), 'Picture This'); assert.equal(getSync('u1').phase, 'saved');
});
test('a dismissal is counted but does not change the choice time, and is synced', async () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push(v); } }); const st = mkStore();
  recordDismissal('u1', { storage: st, now: 1000, pushDelay: 5 }); const s = getState('u1', { storage: st });
  assert.equal(s.dismissCount, 1); assert.equal(s.lastDismissedAt, 1000); assert.equal(s.updatedAt, 0);
  await later(); assert.equal(sent[0].dismissCount, 1); assert.equal(sent[0].hasChosen, null);
});
test('the old DIY field names still read correctly', () => {
  const s = normalize({ decided: 'custom', dismissals: 2, lastPromptAt: 7, updatedAt: 3, algo: { varied: false } });
  assert.equal(s.hasChosen, 'custom'); assert.equal(s.dismissCount, 2); assert.equal(s.lastDismissedAt, 7); assert.equal(s.algo.varied, false);
  assert.equal('dirty' in toWire(s), false);
});

/* ---------------- Feed Tuner: live preview ---------------- */
test('previewAlgo counts what a setting does to the loaded posts, and changes nothing', () => {
  const at = (m) => new Date(NOW - m * 6e4).toISOString();
  const rows = [{ id: 'a', title: 'Cycling trip', body: 'x', created_at: at(1), author_id: 'u1' }, { id: 'b', title: 'Crypto news', body: 'y', created_at: at(2), author_id: 'u2' }, { id: 'c', title: 'Lunch', body: 'z', created_at: at(3), author_id: 'u3' }];
  const copy = JSON.stringify(rows);
  const hide = previewAlgo(rows, sanitizeAlgo({ boost: ['cycling'], mute: ['crypto'], muteMode: 'hide' }), { meId: 'me', now: NOW });
  assert.equal(hide.total, 3); assert.equal(hide.shown, 2); assert.equal(hide.hidden, 1); assert.equal(hide.boosted, 1); assert.equal(hide.top.length, 2);
  const low = previewAlgo(rows, sanitizeAlgo({ mute: ['crypto'], muteMode: 'lower' }), { meId: 'me', now: NOW });
  assert.equal(low.shown, 3); assert.equal(low.hidden, 0); assert.equal(low.lowered, 1); assert.ok(low.moved >= 1);
  assert.equal(JSON.stringify(rows), copy);
  assert.deepEqual(previewAlgo(null, defaultAlgo()), { total: 0, shown: 0, hidden: 0, seenHidden: 0, lowered: 0, boosted: 0, moved: 0, top: [] });
});
test('your own posts are never counted as hidden in the preview', () => {
  const rows = [{ id: 'm', title: 'crypto thoughts', body: '', created_at: new Date(NOW).toISOString(), author_id: 'me' }];
  assert.equal(previewAlgo(rows, sanitizeAlgo({ mute: ['crypto'] }), { meId: 'me', now: NOW }).hidden, 0);
});

/* ---------------- Feed Tuner: hide posts already seen ---------------- */
const seenRows = () => [
  { id: 'p1', title: 'One', body: 'a', created_at: new Date(NOW - 1 * 6e4).toISOString(), author_id: 'u1' },
  { id: 'p2', title: 'Two', body: 'b', created_at: new Date(NOW - 2 * 6e4).toISOString(), author_id: 'u2' },
  { id: 'p3', title: 'Mine', body: 'c', created_at: new Date(NOW - 3 * 6e4).toISOString(), author_id: 'me' },
  { id: 'p4', title: 'Four', body: 'd', created_at: new Date(NOW - 4 * 6e4).toISOString(), author_id: 'u3' },
];
test('hideSeen is off by default (seen posts move down instead) and survives sanitizing, preset changes and old stored data', () => {
  assert.equal(defaultAlgo().hideSeen, false); assert.equal(fromPreset('deep').hideSeen, false);
  assert.equal(sanitizeAlgo({ hideSeen: true }).hideSeen, true); assert.equal(sanitizeAlgo({ hideSeen: 'no' }).hideSeen, false); assert.equal(sanitizeAlgo({ weights: {} }).hideSeen, false);
  assert.equal(sameAlgo(sanitizeAlgo({ hideSeen: true }), defaultAlgo()), false);
  assert.ok(describeAlgo(defaultAlgo()).some((l) => /already seen/.test(l)));
  assert.ok(describeAlgo({ ...defaultAlgo(), hideSeen: true }).some((l) => /Leaves out posts you have already seen/.test(l)));
});
test('rankPosts moves seen posts below the unseen ones, never your own, and drops nothing', () => {
  const seen = new Set(['p1', 'p3']);
  const r = rankPosts(seenRows(), defaultAlgo(), { meId: 'me', now: NOW, seen });
  assert.equal(r.rows.length, 4); assert.equal(r.seenHidden, 0);
  const at = (id) => r.rows.findIndex((x) => x.id === id);
  assert.ok(at('p2') < at('p1') && at('p4') < at('p1'));   // unseen first, the seen post p1 after them
  assert.ok(at('p3') < at('p1'));                          // their own post is never treated as seen, so it is not moved down
});
test('with hideSeen on, seen posts are left out, never your own, and counted', () => {
  const seen = new Set(['p1', 'p3']);
  const r = rankPosts(seenRows(), { ...defaultAlgo(), hideSeen: true }, { meId: 'me', now: NOW, seen });
  assert.deepEqual(r.rows.map((x) => x.id).sort(), ['p2', 'p3', 'p4']); assert.equal(r.seenHidden, 1); assert.equal(r.hidden, 0);
});
test('hideSeen with applyMutes false, or an empty or missing seen set, keeps everything', () => {
  const seen = new Set(['p1', 'p2']); const hide = { ...defaultAlgo(), hideSeen: true };
  assert.equal(rankPosts(seenRows(), hide, { meId: 'me', now: NOW, seen, applyMutes: false }).rows.length, 4);   // "show everything for now"
  const r = rankPosts(seenRows(), hide, { meId: 'me', now: NOW, seen: new Set() }); assert.equal(r.rows.length, 4); assert.equal(r.seenHidden, 0);
  assert.equal(rankPosts(seenRows(), hide, { meId: 'me', now: NOW }).rows.length, 4);
});
test('previewAlgo reports how many seen posts would be left out (only when hideSeen is on)', () => {
  const c = { meId: 'me', now: NOW, seen: new Set(['p1', 'p2']) };
  assert.equal(previewAlgo(seenRows(), { ...defaultAlgo(), hideSeen: true }, c).seenHidden, 2);
  assert.equal(previewAlgo(seenRows(), defaultAlgo(), c).seenHidden, 0);
});

/* ---------------- tiers: fresh first, old and your own older posts last ---------------- */
test('your own older posts wait below everything fresh, so the feed is not a wall of yourself', () => {
  const rows = [
    post('m1', { author_id: 'me', created_at: hoursAgo(50) }), post('m2', { author_id: 'me', created_at: hoursAgo(60) }), post('m3', { author_id: 'me', created_at: hoursAgo(70) }),
    post('o1', { author_id: 'u1', created_at: hoursAgo(30) }), post('o2', { author_id: 'u2', created_at: hoursAgo(40) }),
  ];
  const r = rankPosts(rows, defaultAlgo(), ctx);
  assert.deepEqual(ids(r), ['o1', 'o2', 'm1', 'm2', 'm3']); assert.equal(r.rows.length, 5);
});
test('a post by someone else is old after 10 days (a friend after 21) and then comes after every newer one, still shown', () => {
  const rows = [
    post('old', { author_id: 'u1', created_at: hoursAgo(24 * 11), like_count: 40, comment_count: 20 }),
    post('oldfriend', { author_id: 'u2', author_is_friend: true, created_at: hoursAgo(24 * 15) }),
    post('new', { author_id: 'u3', created_at: hoursAgo(20) }),
    post('ancientfriend', { author_id: 'u4', author_is_friend: true, created_at: hoursAgo(24 * 22) }),
  ];
  assert.deepEqual(ids(rankPosts(rows, defaultAlgo(), ctx)), ['new', 'oldfriend', 'old', 'ancientfriend']);   // fresh, then recent-ish friend, then old ones newest first
});
test('seen posts sit one tier down: below the unseen, above the old ones', () => {
  const rows = [post('seenfresh', { author_id: 'u1', created_at: hoursAgo(2) }), post('unseen', { author_id: 'u2', created_at: hoursAgo(10) }), post('oldunseen', { author_id: 'u3', created_at: hoursAgo(24 * 12) })];
  const r = rankPosts(rows, defaultAlgo(), { ...ctx, seen: new Set(['seenfresh']) });
  assert.deepEqual(ids(r), ['unseen', 'seenfresh', 'oldunseen']);
});
test('the own-post cap and tiers do not apply to a person\'s own history', () => {
  const rows = [post('a', { author_id: 'me', created_at: hoursAgo(100) }), post('b', { author_id: 'me', created_at: hoursAgo(200) })];
  assert.deepEqual(ids(rankPosts(rows, defaultAlgo(), { ...ctx, ownOnly: true })), ['a', 'b']);
});
test('someone who never chose, or kept the default, always follows the current default', () => {
  const old = { v: 2, algo: { ...defaultAlgo(), hideSeen: true }, hasChosen: 'default', dismissCount: 0, lastDismissedAt: 0, updatedAt: 5 };
  assert.equal(normalize(old).algo.hideSeen, false); assert.equal(normalize({ ...old, hasChosen: null }).algo.hideSeen, false);
  assert.equal(normalize({ ...old, hasChosen: 'custom' }).algo.hideSeen, true);   // a feed they tuned themselves is theirs
});
test('the seen list is per account, persists, drops the oldest past the cap and expires', () => {
  _resetSeenForTests(); const st = mkStore();
  markSeen('a', ['x', 'y'], { storage: st, now: NOW }); markSeen('b', ['z'], { storage: st, now: NOW });
  assert.deepEqual([...getSeenIds('a', { storage: st, now: NOW })].sort(), ['x', 'y']); assert.deepEqual([...getSeenIds('b', { storage: st, now: NOW })], ['z']);
  _resetSeenForTests(); assert.equal(getSeenIds('a', { storage: st, now: NOW }).has('x'), true);   // survives a reload
  _resetSeenForTests(); assert.equal(getSeenIds('a', { storage: st, now: NOW + TTL_MS + 1 }).size, 0);   // expired
  _resetSeenForTests(); const big = Array.from({ length: CAP + 5 }, (_, i) => `id${i}`); markSeen('c', big, { storage: st, now: NOW });
  const ids = getSeenIds('c', { storage: st, now: NOW }); assert.equal(ids.size, CAP); assert.equal(ids.has('id0'), false); assert.equal(ids.has(`id${CAP + 4}`), true);
  clearSeen('c', { storage: st }); _resetSeenForTests(); assert.equal(getSeenIds('c', { storage: st, now: NOW }).size, 0);
});
test('the seen list works with blocked storage and ignores junk', () => {
  _resetSeenForTests(); const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.doesNotThrow(() => markSeen('m', ['q', '', 5, null], { storage: bad, now: NOW })); assert.deepEqual([...getSeenIds('m', { storage: bad, now: NOW })], ['q']);
  assert.equal(getSeenIds(null).size, 0); assert.doesNotThrow(() => markSeen(null, ['x']));
  _resetSeenForTests(); const st = mkStore(); st.setItem('fy:seen:j', '{oops'); assert.equal(getSeenIds('j', { storage: st, now: NOW }).size, 0);
});

/* ---------------- Friends signal: the top 8 ---------------- */
const fp = (id, author, h, over = {}) => ({ id, author_id: author, author_is_friend: true, created_at: new Date(NOW - h * 36e5).toISOString(), body: 'hi', like_count: 0, comment_count: 0, ...over });
test('friendActivity looks at no more than 8 posts per friend and stays between 0 and 1', () => {
  assert.equal(FRIEND_TOP, 8);
  const many = Array.from({ length: 20 }, (_, i) => fp(`m${i}`, 'busy', i < 8 ? 0.5 : 500, { like_count: i < 8 ? 100 : 0, comment_count: i < 8 ? 100 : 0 }));
  const a = friendActivity(many, { now: NOW }).get('busy'); assert.ok(a > 0.9 && a <= 1, `got ${a}`);   // only the newest 8 count: the 12 stale ones do not drag it down
  const worst = friendActivity([fp('x', 'z', 1e6)], { now: NOW }).get('z'); assert.ok(worst >= 0 && worst < 0.05);
});
test('fewer than 8 posts is fine: one post counts for less than a steady run', () => {
  const one = friendActivity([fp('a', 'f', 0.1, { like_count: 50, comment_count: 50 })], { now: NOW }).get('f');
  const eight = friendActivity(Array.from({ length: 8 }, (_, i) => fp(`b${i}`, 'g', 0.1, { like_count: 50, comment_count: 50 })), { now: NOW }).get('g');
  assert.ok(one > 0 && one < eight && eight <= 1);
  assert.equal(friendActivity([], { now: NOW }).size, 0); assert.equal(friendActivity(null).size, 0);
  assert.equal(friendActivity([{ id: 'n', author_is_friend: true, author_id: 'q' }], { now: NOW }).get('q') >= 0, true);   // no date, no counts: 0, not a crash
});
test('non-friends are not in the map, and the close signal stays in 0..1', () => {
  const rows = [fp('1', 'f', 1), { ...fp('2', 's', 1), author_is_friend: false }, fp('3', 'me', 1, { author_is_friend: false })];
  const m = friendActivity(rows, { now: NOW }); assert.equal(m.has('f'), true); assert.equal(m.has('s'), false);
  const ctx = { meId: 'me', now: NOW, friendActivity: m };
  const friend = signalsOf(rows[0], ctx).close; const own = signalsOf(rows[2], ctx).close; const stranger = signalsOf(rows[1], ctx).close;
  assert.ok(friend >= 0.7 && friend <= 1); assert.equal(own, 0.6); assert.equal(stranger, 0);   // your own posts are scored exactly as before
  assert.equal(signalsOf(rows[0], { meId: 'me', now: NOW }).close, 1);   // no activity info: the old plain 1
});
test('a busy friend outranks a quiet one, and a friend still outranks a stranger', () => {
  const a = sanitizeAlgo({ weights: { fresh: 0, close: 4, near: 0, popular: 0, talk: 0, photos: 0, reads: 0, topics: 0 }, varied: false });
  const rows = [fp('quiet', 'q', 100), ...Array.from({ length: 6 }, (_, i) => fp(`b${i}`, 'busy', 1 + i, { like_count: 30 })), { ...fp('stranger', 's', 0.1), author_is_friend: false }];
  const ids = rankPosts(rows, a, { meId: 'me', now: NOW }).rows.map((r) => r.id);
  assert.ok(ids.indexOf('b0') < ids.indexOf('quiet')); assert.ok(ids.indexOf('quiet') < ids.indexOf('stranger'));
});

/* ---------------- every algorithm off: newest first ---------------- */
const crow = (id, author, min, over = {}) => ({ id, author_id: author, author_is_friend: false, created_at: new Date(NOW - min * 6e4).toISOString(), body: 'hello', like_count: 0, comment_count: 0, ...over });
test('chrono is off by default, survives sanitizing, and counts as a change', () => {
  assert.equal(defaultAlgo().chrono, false); assert.equal(sanitizeAlgo({ chrono: true }).chrono, true); assert.equal(sanitizeAlgo({ chrono: 'yes' }).chrono, false); assert.equal(sanitizeAlgo(null).chrono, false);
  assert.equal(sameAlgo({ ...defaultAlgo(), chrono: true }, defaultAlgo()), false);
  assert.equal(algoName({ ...defaultAlgo(), chrono: true }), 'Newest first'); assert.match(describeAlgo({ ...defaultAlgo(), chrono: true })[0], /Newest first/);
});
test('chrono is exactly the plain newest-first feed: no reordering, nothing hidden, no filters', () => {
  const rows = [crow('old', 'a', 500, { like_count: 99 }), crow('new', 'b', 1, { title: 'crypto' }), crow('mid', 'c', 60, { author_is_friend: true })];
  const a = { ...sanitizeAlgo({ mute: ['crypto'], boost: ['x'], weights: { close: 4 } }), chrono: true };
  const r = rankPosts(rows, a, { meId: 'me', now: NOW, seen: new Set(['new', 'mid']) });
  assert.deepEqual(r.rows.map((x) => x.id), ['new', 'mid', 'old']); assert.equal(r.hidden, 0); assert.equal(r.seenHidden, 0);
  const p = previewAlgo(rows, a, { meId: 'me', now: NOW, seen: new Set(['new']) });
  assert.equal(p.shown, 3); assert.equal(p.moved, 0); assert.equal(p.boosted, 0); assert.equal(p.lowered, 0); assert.ok(p.top.every((t) => t.why === ''));
});
test('turning chrono back off brings the tuned settings back exactly', () => {
  const tuned = sanitizeAlgo({ boost: ['cycling'], mute: ['spoilers'], weights: { fresh: 4, close: 1 } });
  const off = { ...tuned, chrono: true }; const back = { ...off, chrono: false };
  assert.equal(algoKey(back), algoKey(tuned));
});
test('choosing Newest first keeps the tuned settings underneath and is a real choice', () => {
  const sent = []; _resetForTests({ loadFeedPrefs: async () => null, saveFeedPrefs: async (u, v) => { sent.push(v); } }); const st = mkStore();
  saveCustom('u1', sanitizeAlgo({ boost: ['cycling'] }), { storage: st, pushDelay: 5 });
  chooseChrono('u1', { storage: st, pushDelay: 5 }); const s = getState('u1', { storage: st });
  assert.equal(s.algo.chrono, true); assert.deepEqual(s.algo.boost, ['cycling']); assert.equal(s.hasChosen, 'custom'); assert.equal(shouldPrompt(s), false);
  const fresh = mkStore(); chooseChrono('u2', { storage: fresh, pushDelay: 5 }); assert.equal(getState('u2', { storage: fresh }).algo.chrono, true);
  assert.equal(getState('u2', { storage: fresh }).hasChosen, 'custom');
});
test('an older saved algorithm without the chrono field loads as tuned (not chronological)', () => {
  assert.equal(normalize({ algo: { boost: ['x'] }, hasChosen: 'custom' }).algo.chrono, false);
});
