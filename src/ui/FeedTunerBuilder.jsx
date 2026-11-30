import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowCounterClockwise, BookOpenText, ChatsCircle, Check, Clock, CloudCheck, CloudSlash, Hash, Heart, Image as ImageIcon, Lightning, MapPin, Plus, Scales, SlidersHorizontal, SortDescending, UsersThree, X } from '@phosphor-icons/react';
import { LEVELS, LIMITS, PRESETS, SIGNALS, TOPICS_SIGNAL, addTerms, algoKey, defaultAlgo, fromPreset, presetOf, previewAlgo, sameAlgo } from '../lib/feedAlgo.js';
import { getSample, saveCustom } from '../lib/feedAlgoStore.js';
import { getSeenIds } from '../lib/seenStore.js';
import { useFeedAlgo } from './FeedTuner.jsx';

/** @typedef {import('../lib/feedAlgo.js').FeedAlgo} FeedAlgo */

const ICON = { fresh: Clock, close: UsersThree, near: MapPin, popular: Heart, talk: ChatsCircle, photos: ImageIcon, reads: BookOpenText, topics: Hash };
const PRESET_ICON = { balanced: Scales, fresh: Lightning, inner: UsersThree, deep: BookOpenText, visual: ImageIcon, local: MapPin };
const GROUPS = [['when', 'When it was posted'], ['who', 'Who posted it'], ['what', 'What the post is like']];

/** Two or three choices as a row of radio buttons: arrow keys move between them, Tab goes in and out as one stop. */
function useRadioKeys(count, value, onChange) {
  const refs = useRef([]);
  const onKeyDown = (e) => {
    let n = value;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = Math.min(count - 1, value + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = Math.max(0, value - 1);
    else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = count - 1; else return;
    e.preventDefault(); onChange(n); refs.current[n]?.focus();
  };
  return { refs, onKeyDown };
}

/** How much a signal counts: four bars that fill up, like signal strength. Tap a bar to fill up to it, tap the last filled bar to take one away (the first one switches the signal off).
 *  One slider for keyboards and screen readers: arrows change it, Home / End jump to Off / Max, and the level is read out as a word. */
function Levels({ label, value, onChange }) {
  const onKeyDown = (e) => {
    let n = value;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') n = Math.min(4, value + 1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') n = Math.max(0, value - 1);
    else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = 4; else return;
    e.preventDefault(); if (n !== value) onChange(n);
  };
  return (<div className="ftlv" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={4} aria-valuenow={value} aria-valuetext={LEVELS[value]} onKeyDown={onKeyDown}>
    <span className="ftlvtx" aria-hidden="true">{LEVELS[value]}</span>
    <span className="ftlvbars" aria-hidden="true">{[1, 2, 3, 4].map((k) => <i key={k} className={k <= value ? 'on' : ''} style={{ '--k': k }} onClick={() => onChange(k === value ? k - 1 : k)} />)}</span>
  </div>);
}

/** One signal: what it is, in a sentence, and how much it counts. */
function LevelRow({ sig, value, onChange }) {
  const Icon = ICON[sig.id];
  return (<div className={`ftrow${value === 0 ? ' off' : ''}`}>
    <div className="ftrowtx"><Icon className="ftico" size={18} weight="bold" aria-hidden="true" /><div><b>{sig.label}</b><small>{sig.hint}</small></div></div>
    <Levels label={sig.label} value={value} onChange={onChange} />
  </div>);
}

/** Type a topic or word, press Enter (or Add): it becomes a chip you can remove. Commas add several at once. */
function TermField({ id, label, hint, placeholder, terms, onChange, tone }) {
  const [v, setV] = useState(''); const full = terms.length >= LIMITS.terms;
  const add = () => { if (!v.trim()) return; onChange(addTerms(terms, v)); setV(''); };
  return (<div className="ftterms">
    <label htmlFor={id}><b>{label}</b><small>{hint}</small></label>
    <div className="ftadd">
      <input id={id} value={v} maxLength={LIMITS.termLength} placeholder={full ? 'That is the most you can add' : placeholder} disabled={full} autoComplete="off" enterKeyHint="done"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !v && terms.length) onChange(terms.slice(0, -1)); }} />
      <button type="button" className="ghost sm" disabled={!v.trim() || full} onClick={add}><Plus size={14} weight="bold" aria-hidden="true" />Add</button>
    </div>
    {terms.length > 0 && <ul className={`ftchips ${tone}`} aria-label={label}>
      {terms.map((t) => <li key={t}><span>{t}</span><button type="button" aria-label={`Remove ${t}`} title="Remove" onClick={() => onChange(terms.filter((x) => x !== t))}><X size={12} weight="bold" aria-hidden="true" /></button></li>)}</ul>}
  </div>);
}

/** A labelled on / off switch row. */
function SwitchRow({ id, label, hint, on, onChange, dim = false }) {
  return (<div className={`ftsw${dim ? ' off' : ''}`}>
    <div><b id={id}>{label}</b><small>{hint}</small></div>
    <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className={`ftswitch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i aria-hidden="true" /></button>
  </div>);
}

/** The two ways to read your feed. Newest first is every algorithm off. */
function ModePicker({ chrono, onChange }) {
  const opts = [[false, SlidersHorizontal, 'Tuned for you', 'Your mix decides what comes first.'], [true, SortDescending, 'Newest first', 'Every post, in the order it was posted.']];
  const { refs, onKeyDown } = useRadioKeys(2, chrono ? 1 : 0, (n) => onChange(n === 1));
  return (<div className="ftmode" role="radiogroup" aria-label="How your feed is ordered" onKeyDown={onKeyDown}>
    {opts.map(([val, Icon, title], i) => { const on = chrono === val; return (
      <button key={title} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} ref={(n) => { refs.current[i] = n; }} className={`ftmodeopt${on ? ' on' : ''}`} onClick={() => onChange(val)}>
        <Icon size={18} weight="bold" aria-hidden="true" />{title}
      </button>); })}
  </div>);
}

/** A number that eases in when it changes, so a tweak visibly lands. */
const Stat = ({ n, label }) => (<div className="ftstat"><b key={n} className="ftnum">{n}</b><span>{label}</span></div>);

/** What your current choices do to the posts loaded right now. Nothing is saved or sent by looking at it. */
function Preview({ rows, draft, me }) {
  const key = algoKey(draft);
  const seen = useMemo(() => getSeenIds(me.id), [me.id]);
  const p = useMemo(() => previewAlgo(rows, draft, { meId: me.id, localityId: me.locality_id ?? null, seen }), [rows, key, me.id, me.locality_id, seen]);   // eslint-disable-line react-hooks/exhaustive-deps
  const gone = p.hidden + p.seenHidden;
  if (!(p.total > 0)) return <p className="ftquiet ftprevnone">Open Home once and your real posts show up here, so you can see what each change does.</p>;
  return (<section className="ftprev" aria-labelledby="ft-prev">
    <header><h4 id="ft-prev">Preview</h4><span>From the {p.total} posts loaded now</span></header>
    <div className="ftstats" role="status" aria-live="polite">
      <Stat n={p.shown} label="In your feed" />
      {!draft.chrono && <Stat n={p.moved} label="Reordered" />}
      {!draft.chrono && <Stat n={gone + p.lowered} label={p.lowered && !gone ? 'Moved lower' : 'Left out'} />}
      {!draft.chrono && draft.boost.length > 0 && <Stat n={p.boosted} label="Match topics" />}
    </div>
    {p.top.length > 0 && <details className="ftdet"><summary>See your first posts</summary>
      <ol className="fttop" aria-label="Your first posts with these choices">{p.top.map((t) => <li key={t.id}><span>{t.label}</span>{t.why && <em>{t.why}</em>}</li>)}</ol></details>}
  </section>);
}

/** What syncing is doing, in words. */
function SyncNote({ sync, chosen }) {
  if (!chosen) return null;
  if (sync.phase === 'saving') return <span className="ftsync"><CloudCheck size={14} weight="bold" aria-hidden="true" />Syncing…</span>;
  if (sync.phase === 'offline') return <span className="ftsync warn"><CloudSlash size={14} weight="bold" aria-hidden="true" />Saved on this device, will sync when you are online</span>;
  return <span className="ftsync"><CloudCheck size={14} weight="bold" aria-hidden="true" />Synced to your account</span>;
}

/** Settings > Feed Tuner. Everything is edited as a draft; nothing touches the feed until Save. */
export default function FeedTunerBuilder({ me, notify }) {
  const { algo: saved, hasChosen, sync } = useFeedAlgo(me.id);
  const savedKey = algoKey(saved);
  const [draft, setDraft] = useState(/** @type {FeedAlgo} */ (saved));
  const [justSaved, setJustSaved] = useState(false); const flash = useRef(0);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(saved); }, [savedKey]);   // eslint-disable-line react-hooks/exhaustive-deps  (a save here, or one made on another device, refreshes the draft: unless you are in the middle of changing something, which is never overwritten)
  useEffect(() => () => clearTimeout(flash.current), []);
  const rows = useMemo(() => getSample(me.id), [me.id]);
  const dirty = !sameAlgo(draft, saved); editing.current = dirty; const preset = presetOf(draft);
  const atDefault = sameAlgo(draft, defaultAlgo());
  const put = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const level = (id, v) => setDraft((d) => ({ ...d, weights: { ...d.weights, [id]: v } }));
  const pick = (id) => setDraft((d) => ({ ...fromPreset(id), boost: d.boost, mute: d.mute, muteMode: d.muteMode, hideSeen: d.hideSeen, chrono: d.chrono }));   // a preset sets the levels; your own words and switches stay
  const save = () => { saveCustom(me.id, draft); setJustSaved(true); clearTimeout(flash.current); flash.current = setTimeout(() => setJustSaved(false), 2200); notify(draft.chrono ? 'Saved. Your feed is newest first.' : 'Saved. Your feed is updated.'); };
  const reset = () => setDraft(defaultAlgo());   // one tap, and still only a draft: Discard brings your saved version back, Save keeps the reset
  const showBar = dirty || justSaved;

  return (<div className="ft">
    <header className="fthead">
      <h3>Your feed</h3>
      <p>Choose what comes first. This is only your view: nobody else sees it or is affected by it.</p>
    </header>

    <ModePicker chrono={draft.chrono} onChange={(chrono) => put({ chrono })} />

    {draft.chrono ? (<>
      <p className="ftquiet">Posts come in the order they were posted. Your tuned settings are kept, and they come back as you left them when you switch back.</p>
      <Preview rows={rows} draft={draft} me={me} />
    </>) : (<>
      <h4 className="shead">Start from</h4>
      <div className="ftpresets" role="group" aria-label="Starting mixes">
        {PRESETS.map((p) => { const on = preset?.id === p.id; const Icon = PRESET_ICON[p.id] || SlidersHorizontal; return (
          <button key={p.id} type="button" className={`ftpreset${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pick(p.id)}>
            <span className="ftprow"><Icon size={18} weight="bold" aria-hidden="true" /><b>{p.name}</b>{on && <Check className="fttick" size={14} weight="bold" aria-hidden="true" />}</span>
            <small>{p.tagline}</small></button>); })}
      </div>

      <Preview rows={rows} draft={draft} me={me} />

      {GROUPS.map(([g, title]) => (<section key={g} aria-label={title}>
        <h4 className="shead">{title}</h4>
        <div className="ftcard">{SIGNALS.filter((s) => s.group === g).map((s) => <LevelRow key={s.id} sig={s} value={draft.weights[s.id]} onChange={(v) => level(s.id, v)} />)}</div>
      </section>))}

      <section aria-label="Topics and words">
        <h4 className="shead">Topics and words</h4>
        <div className="ftcard">
          <TermField id="ft-more" label="More of" hint="Posts that mention these rise." placeholder="e.g. cycling, #music" terms={draft.boost} onChange={(boost) => put({ boost })} tone="more" />
          <LevelRow sig={TOPICS_SIGNAL} value={draft.weights.topics} onChange={(v) => level('topics', v)} />
          {draft.boost.length === 0 && draft.weights.topics > 0 && <p className="ftnote">Add a topic above and this starts working.</p>}
        </div>
        <div className="ftcard">
          <TermField id="ft-less" label="Less of" hint="Posts that mention these are hidden, or moved to the bottom." placeholder="e.g. spoilers, crypto" terms={draft.mute} onChange={(mute) => put({ mute })} tone="less" />
          <SwitchRow id="ft-hide-l" label="Hide those posts" dim={draft.mute.length === 0}
            hint={draft.muteMode === 'hide' ? 'Matching posts are hidden from your feed.' : 'Matching posts stay, but sit at the bottom.'}
            on={draft.muteMode === 'hide'} onChange={(on) => put({ muteMode: on ? 'hide' : 'lower' })} />
          <p className="ftnote">Your own posts are never hidden.</p>
        </div>
      </section>

      <section aria-label="Variety and seen posts">
        <h4 className="shead">Keeping it fresh</h4>
        <div className="ftcard">
          <SwitchRow id="ft-var-l" label="Keep it varied" hint="No long runs from the same person, so one busy poster does not take over." on={draft.varied} onChange={(varied) => put({ varied })} />
          <SwitchRow id="ft-seen-l" label="Hide posts I have already seen" hint="Posts you scrolled past stay out the next time your feed refreshes. Remembered on this device only. Your own posts always stay." on={draft.hideSeen} onChange={(hideSeen) => put({ hideSeen })} />
        </div>
      </section>
    </>)}

    <footer className="ftfoot">
      <button type="button" className="ftlink ftreset" disabled={atDefault} onClick={reset}><ArrowCounterClockwise size={14} weight="bold" aria-hidden="true" />Reset to default</button>
      {hasChosen && !dirty && <SyncNote sync={sync} chosen />}
    </footer>

    {showBar && <div className={`ftactions${dirty ? '' : ' done'}`} role="region" aria-label="Save">
      <span className="ftactstate" role="status">{dirty ? 'Unsaved changes' : <><Check size={14} weight="bold" aria-hidden="true" />Saved</>}</span>
      {dirty && <div className="ftactbtns">
        <button type="button" className="ghost" onClick={() => setDraft(saved)}>Discard</button>
        <button type="button" className="primary" onClick={save}>Save</button>
      </div>}
    </div>}
  </div>);
}
