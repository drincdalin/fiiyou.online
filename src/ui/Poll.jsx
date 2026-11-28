import { useId, useState } from 'react';
import { Plus, X, Check, LockSimple } from '@phosphor-icons/react';
import { posts } from '../index.js';
import { ask } from './dialog.jsx';
import { POLL_MIN, POLL_MAX, POLL_LABEL_MAX, POLL_DURATIONS, optionsProblem, cleanOptions, percentages, votesLabel, closesLabel } from '../lib/pollForm.js';

/** The answers of a question, as the composer shows them. value = { options: string[], multi: boolean, hours: '' | '24' | ... }.
 *  The database checks the same rules again (0060_polls.sql); this only tells the person what to fix before pressing Post. */
export function PollEditor({ value, onChange }) {
  const uid = useId(); const [touched, setTouched] = useState(false);
  const { options, multi, hours } = value; const set = (p) => onChange({ ...value, ...p });
  const edit = (i, v) => set({ options: options.map((o, j) => (j === i ? v : o)) });
  const problem = touched ? optionsProblem(options) : null;
  return (<fieldset className="pollform">
    <legend>Answers <small>({POLL_MIN}-{POLL_MAX})</small></legend>
    {options.map((o, i) => (<div className="pollrow" key={i}>
      <input value={o} maxLength={POLL_LABEL_MAX} placeholder={`Answer ${i + 1}`} aria-label={`Answer ${i + 1}`} onChange={(e) => edit(i, e.target.value)} onBlur={() => setTouched(true)} />
      {options.length > POLL_MIN && <button type="button" className="ghost sm pollx" aria-label={`Remove answer ${i + 1}`} onClick={() => set({ options: options.filter((_, j) => j !== i) })}><X size={14} weight="bold" aria-hidden="true" /></button>}
    </div>))}
    {options.length < POLL_MAX && <button type="button" className="ghost sm polladd" onClick={() => set({ options: [...options, ''] })}><Plus size={14} weight="bold" aria-hidden="true" />Add an answer</button>}
    {problem && <small className="err" role="alert">{problem}</small>}
    <div className="pollopts">
      <label className="pollcheck"><input type="checkbox" checked={multi} onChange={(e) => set({ multi: e.target.checked })} />Allow several answers</label>
      <label className="pollwhen" htmlFor={`${uid}-dur`}>Closes<select id={`${uid}-dur`} value={hours} onChange={(e) => set({ hours: e.target.value })}>{POLL_DURATIONS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></label>
    </div>
    <small className="hint">Votes are anonymous. People see the results after they vote.</small>
  </fieldset>);
}

/** The poll under a question. p = the post row (p.poll comes from the database), onChange(post) swaps in the new row, fail(err) shows an error.
 *  Whether the counts are visible is decided by the database (poll.show): a hidden count never reaches this component. */
export default function PollView({ p, me, onChange, fail }) {
  const poll = p.poll; const [busy, setBusy] = useState(false); const [pick, setPick] = useState(null);
  if (!poll || !Array.isArray(poll.options)) return null;
  const own = p.author_id === me.id; const mine = new Set(poll.mine || []);
  const draft = pick || mine;                                   // several answers: what is ticked, before pressing Vote
  const votes = poll.options.map((o) => o.votes); const pct = poll.show ? percentages(votes) : null; const top = poll.show ? Math.max(0, ...votes.map(Number)) : 0;
  const apply = (np) => { onChange({ ...p, poll: np }); setPick(null); };
  const send = async (ids) => { if (busy) return; setBusy(true); try { apply(await posts.votePoll(p.id, ids)); } catch (e) { fail?.(e); } finally { setBusy(false); } };
  const click = (o) => {
    if (poll.closed || busy) return;
    if (!poll.multi) return send(mine.has(o.id) ? [] : [o.id]);   // one answer: the tap is the vote; tapping it again takes it back
    const next = new Set(draft); if (next.has(o.id)) next.delete(o.id); else next.add(o.id); setPick(next);
  };
  const changed = poll.multi && pick && (pick.size !== mine.size || [...pick].some((x) => !mine.has(x)));
  const end = async () => {
    if (!(await ask({ title: 'End this poll now?', message: 'Nobody can vote after this, and everyone sees the final result. It cannot be reopened.', confirmLabel: 'End poll', danger: true }))) return;
    try { apply(await posts.closePoll(p.id)); } catch (e) { fail?.(e); }
  };
  const when = closesLabel(poll);
  return (<div className={`poll${poll.closed ? ' closed' : ''}`} role={poll.multi ? 'group' : 'radiogroup'} aria-label="Poll">
    <ul>{poll.options.map((o, i) => { const on = draft.has(o.id); return (<li key={o.id}>
      <button type="button" role={poll.multi ? 'checkbox' : 'radio'} aria-checked={on} disabled={poll.closed || busy} className={`popt${on ? ' on' : ''}${poll.show && Number(o.votes) === top && top > 0 ? ' lead' : ''}`} onClick={() => click(o)}>
        {pct && <i className="pbar" style={{ width: `${pct[i]}%` }} aria-hidden="true" />}
        <span className="plabel">{on ? <Check size={14} weight="bold" aria-hidden="true" /> : <span className={`pmark${poll.multi ? ' sq' : ''}`} aria-hidden="true" />}{o.label}</span>
        {pct && <span className="pnum">{pct[i]}%<small> · {o.votes}</small></span>}
      </button></li>); })}</ul>
    {changed && <div className="acts"><button type="button" className="primary sm" disabled={busy} onClick={() => send([...pick])}>{mine.size ? 'Update vote' : 'Vote'}</button><button type="button" className="ghost sm" onClick={() => setPick(null)}>Cancel</button></div>}
    <div className="pollmeta"><span>{votesLabel(poll.voters)}</span>{when && <span>· {when}</span>}{!poll.show && !poll.closed && <span className="pollhid"><LockSimple size={12} weight="bold" aria-hidden="true" />Results show after you vote</span>}
      {poll.multi && !poll.closed && <span>· Pick all that apply</span>}
      {own && !poll.closed && <button type="button" className="link" onClick={end}>End poll</button>}</div>
  </div>);
}
