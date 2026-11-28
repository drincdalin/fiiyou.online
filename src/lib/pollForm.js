// Rules and small helpers for polls on question posts. Pure functions (no React, no network) so they can be unit-tested.
// The database enforces the same rules (supabase/migrations/0060_polls.sql); these only give people an answer before they press the button.

export const POLL_MIN = 2;
export const POLL_MAX = 6;
export const POLL_LABEL_MAX = 80;
/** [hours or '' for "never closes", label] */
export const POLL_DURATIONS = [['', 'Never'], ['24', '1 day'], ['72', '3 days'], ['168', '1 week'], ['720', '30 days']];

/** Two empty rows to start with. */
export const blankOptions = () => ['', ''];

const tidy = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** The choices as the database will keep them: tidied, blank rows dropped. */
export function cleanOptions(list) { return (list || []).map(tidy).filter(Boolean); }

/** null when the choices are fine, otherwise one sentence that says what to fix. */
export function optionsProblem(list) {
  const v = cleanOptions(list);
  if (v.length < POLL_MIN) return `Add at least ${POLL_MIN} answers.`;
  if (v.length > POLL_MAX) return `A poll can have up to ${POLL_MAX} answers.`;
  if (v.some((x) => x.length > POLL_LABEL_MAX)) return `An answer can be up to ${POLL_LABEL_MAX} characters.`;
  const seen = new Set();
  for (const x of v) { const k = x.toLowerCase(); if (seen.has(k)) return 'Two answers are the same.'; seen.add(k); }
  return null;
}

/** Whole-number percentages that add up to 100 (largest remainder), so the bars never say 99% or 101%. All zeros when nobody voted. */
export function percentages(votes) {
  const v = (votes || []).map((n) => Math.max(0, Number(n) || 0)); const total = v.reduce((a, b) => a + b, 0);
  if (!total) return v.map(() => 0);
  const raw = v.map((n) => (n * 100) / total); const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((r, i) => [r - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i] += 1; left -= 1; } });
  return out;
}

/** "3 votes" / "1 vote" / "No votes yet" (people, not ticks: a multiple-choice poll counts each person once). */
export const votesLabel = (voters) => { const n = Number(voters) || 0; return n === 0 ? 'No votes yet' : `${n} ${n === 1 ? 'vote' : 'votes'}`; };

/** "Closes in 3 hours" / "Closed" / "" (never closes). `now` is injectable for tests. */
export function closesLabel(poll, now = Date.now()) {
  if (!poll) return '';
  if (poll.closed) return 'Poll closed';
  if (!poll.closes_at) return '';
  const ms = new Date(poll.closes_at).getTime() - now; if (Number.isNaN(ms)) return '';
  if (ms <= 0) return 'Poll closed';
  const m = Math.ceil(ms / 60000);
  if (m < 60) return `Closes in ${m} min`;
  const h = Math.ceil(m / 60); if (h < 48) return `Closes in ${h} ${h === 1 ? 'hour' : 'hours'}`;
  const d = Math.ceil(h / 24); return `Closes in ${d} days`;
}

/** The poll with a new set of my choices applied locally (before the server answers). Counts are only touched when results are visible. */
export function withMyVote(poll, ids) {
  if (!poll) return poll;
  const mine = new Set(ids); const was = new Set(poll.mine || []);
  const options = poll.options.map((o) => (o.votes == null ? o : { ...o, votes: Math.max(0, o.votes + (mine.has(o.id) ? 1 : 0) - (was.has(o.id) ? 1 : 0)) }));
  const voters = Math.max(0, (poll.voters || 0) + (mine.size ? 1 : 0) - (was.size ? 1 : 0));
  return { ...poll, mine: [...mine], options, voters };
}
