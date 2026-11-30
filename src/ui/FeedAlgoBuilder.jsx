import { useEffect, useState } from 'react';
import { ArrowCounterClockwise, BookOpenText, ChatsCircle, Check, Clock, Hash, Heart, Image as ImageIcon, MapPin, Plus, Prohibit, SlidersHorizontal, UsersThree, X } from '@phosphor-icons/react';
import { LEVELS, LIMITS, PRESETS, SIGNALS, TOPICS_SIGNAL, addTerms, algoKey, algoName, defaultAlgo, describeAlgo, fromPreset, presetOf, sameAlgo } from '../lib/feedAlgo.js';
import { chooseDefault, saveCustom } from '../lib/feedAlgoStore.js';
import { ask } from './dialog.jsx';
import { useFeedAlgo } from './FeedAlgo.jsx';

/** @typedef {import('../lib/feedAlgo.js').FeedAlgo} FeedAlgo */

const ICON = { fresh: Clock, close: UsersThree, near: MapPin, popular: Heart, talk: ChatsCircle, photos: ImageIcon, reads: BookOpenText, topics: Hash };
const GROUPS = [['when', 'When it was posted'], ['who', 'Who posted it'], ['what', 'What the post is like']];

/** One signal: what it is, in a sentence, and a five-step slider from Off to Top priority. */
function LevelRow({ sig, value, onChange }) {
  const Icon = ICON[sig.id]; const id = `diy-lv-${sig.id}`;
  return (<div className="srow diyrow">
    <span className="sico"><Icon size={20} weight="bold" aria-hidden="true" /></span>
    <div><label htmlFor={id}><b>{sig.label}</b></label><small>{sig.hint}</small></div>
    <div className="diylevel"><input id={id} type="range" min={0} max={4} step={1} value={value} aria-valuetext={LEVELS[value]} onChange={(e) => onChange(Number(e.target.value))} />
      <output htmlFor={id} className={`diyval v${value}`}>{LEVELS[value]}</output></div>
  </div>);
}

/** Type a topic or word, press Enter (or Add): it becomes a chip you can remove. Commas add several at once. */
function TermField({ id, label, hint, placeholder, terms, onChange, tone }) {
  const [v, setV] = useState(''); const full = terms.length >= LIMITS.terms;
  const add = () => { if (!v.trim()) return; onChange(addTerms(terms, v)); setV(''); };
  return (<div className="diyterms">
    <label htmlFor={id}><b>{label}</b><small>{hint}</small></label>
    <div className="diyadd">
      <input id={id} value={v} maxLength={LIMITS.termLength} placeholder={full ? 'That is the most you can add' : placeholder} disabled={full} autoComplete="off" enterKeyHint="done"
        onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} />
      <button type="button" className="ghost sm" disabled={!v.trim() || full} onClick={add}><Plus size={16} weight="bold" aria-hidden="true" />Add</button>
    </div>
    {terms.length > 0 && <ul className={`diychips ${tone}`} aria-label={label}>
      {terms.map((t) => <li key={t}><span>{t}</span><button type="button" aria-label={`Remove ${t}`} title="Remove" onClick={() => onChange(terms.filter((x) => x !== t))}><X size={12} weight="bold" aria-hidden="true" /></button></li>)}</ul>}
  </div>);
}

/** Settings > FiiYou DIY. Everything is edited as a draft; nothing touches the feed until "Save my algorithm". */
export default function FeedAlgoBuilder({ me, notify, go }) {
  const { algo: saved, decided } = useFeedAlgo(me.id);
  const savedKey = algoKey(saved);
  const [draft, setDraft] = useState(/** @type {FeedAlgo} */ (saved));
  useEffect(() => { setDraft(saved); }, [savedKey]);   // eslint-disable-line react-hooks/exhaustive-deps  (a save here, or in another tab, refreshes the draft)
  const dirty = !sameAlgo(draft, saved); const preset = presetOf(draft); const canSave = dirty || !decided;
  const put = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const level = (id, v) => setDraft((d) => ({ ...d, weights: { ...d.weights, [id]: v } }));
  const pick = (id) => setDraft((d) => ({ ...fromPreset(id), boost: d.boost, mute: d.mute, muteMode: d.muteMode }));   // a preset sets the sliders; your own words stay
  const save = () => { saveCustom(me.id, draft); notify('Saved. Your feed now follows your algorithm.'); };
  const keepDefault = () => { chooseDefault(me.id); notify('Using the default feed.'); };
  const reset = async () => {
    if ((dirty || draft.boost.length || draft.mute.length) && !(await ask({ title: 'Go back to the default?', message: 'Your sliders, topics and words return to the default (Balanced). Nothing is saved until you press Save.', confirmLabel: 'Reset' }))) return;
    setDraft(defaultAlgo());
  };
  const summary = describeAlgo(draft);
  return (<div className="diy">
    <section className="panel diyhead" aria-labelledby="diy-h">
      <span className="sico"><SlidersHorizontal size={20} weight="bold" aria-hidden="true" /></span>
      <div><h3 id="diy-h">Build your own feed</h3>
        <p className="muted">Choose what matters to you and fiiyou sorts your feed that way. It is only your view: nobody else sees or is affected by these choices.</p></div>
      <span className={`diystatus${decided ? ' on' : ''}`}>{decided ? `Using: ${algoName(saved)}` : 'Default feed'}</span>
    </section>
    {!decided && <p className="obnote diynote">You have not set this up yet, so your feed uses the default (Balanced). Pick a starting point, adjust it, then save.</p>}

    <h4 className="shead">Start from a preset</h4>
    <div className="diypresets" role="group" aria-label="Presets">
      {PRESETS.map((p) => { const on = preset?.id === p.id; return (
        <button key={p.id} type="button" className={`diypreset${on ? ' on' : ''}`} aria-pressed={on} onClick={() => pick(p.id)}>
          <b>{p.name}</b><small>{p.tagline}</small>{on && <Check className="diytick" size={16} weight="bold" aria-hidden="true" />}</button>); })}
    </div>
    <p className="muted diyhint">{preset ? <>Starting point: <b>{preset.name}</b>. Move any slider to make it your own.</> : <>Your own mix. Pick a preset above to start over from one.</>}</p>

    {GROUPS.map(([g, title]) => (<section key={g} aria-label={title}>
      <h4 className="shead">{title}</h4>
      <div className="panel sgroup">{SIGNALS.filter((s) => s.group === g).map((s) => <LevelRow key={s.id} sig={s} value={draft.weights[s.id]} onChange={(v) => level(s.id, v)} />)}</div>
    </section>))}

    <section aria-label="Topics and words">
      <h4 className="shead">Topics and words</h4>
      <div className="panel diybox">
        <TermField id="diy-more" label="Show me more of" hint="Topics, hashtags or words. Posts that mention them rise." placeholder="e.g. cycling, #music" terms={draft.boost} onChange={(boost) => put({ boost })} tone="more" />
        <LevelRow sig={TOPICS_SIGNAL} value={draft.weights.topics} onChange={(v) => level('topics', v)} />
        {draft.boost.length === 0 && draft.weights.topics > 0 && <p className="muted diyhint">Add at least one topic above and this slider starts working.</p>}
      </div>
      <div className="panel diybox">
        <TermField id="diy-less" label="Show me less of" hint="Posts that mention these words are hidden, or moved to the bottom." placeholder="e.g. spoilers, crypto" terms={draft.mute} onChange={(mute) => put({ mute })} tone="less" />
        <div className="diyseg" role="group" aria-label="What to do with those posts">
          <span><Prohibit size={16} weight="bold" aria-hidden="true" />When a post matches</span>
          <div className="seg">{[['hide', 'Hide it'], ['lower', 'Show it lower']].map(([k, l]) => <button key={k} type="button" className={draft.muteMode === k ? 'on' : ''} aria-pressed={draft.muteMode === k} onClick={() => put({ muteMode: k })}>{l}</button>)}</div>
        </div>
        <p className="muted diyhint">Your own posts are never hidden. If these words ever hide everything, the feed offers a one-tap way to show it all.</p>
      </div>
    </section>

    <section aria-label="Variety">
      <div className="panel sgroup"><div className="srow">
        <span className="sico"><UsersThree size={20} weight="bold" aria-hidden="true" /></span>
        <div><b id="diy-var-l">Keep it varied</b><small>Avoid long runs from the same person, so one busy poster does not take over.</small></div>
        <button type="button" role="switch" aria-checked={draft.varied} aria-labelledby="diy-var-l" className={`diyswitch${draft.varied ? ' on' : ''}`} onClick={() => put({ varied: !draft.varied })}><i aria-hidden="true" /></button>
      </div></div>
    </section>

    <section className="panel diysum" aria-labelledby="diy-sum">
      <h4 id="diy-sum">Your feed, in plain words <small className="muted">{algoName(draft)}</small></h4>
      <ul>{summary.map((l) => <li key={l}>{l}</li>)}</ul>
    </section>

    <div className="diyactions" role="region" aria-label="Save">
      <span className="diyactstate" role="status">{dirty ? 'You have unsaved changes' : decided ? <><Check size={15} weight="bold" aria-hidden="true" /> Saved</> : 'Not saved yet'}</span>
      <div className="diyactbtns">
        {dirty && <button type="button" className="ghost" onClick={() => setDraft(saved)}>Discard changes</button>}
        {!dirty && decided && <button type="button" className="ghost" onClick={() => go('home')}>Open my feed</button>}
        {!decided && !dirty && <button type="button" className="ghost" onClick={keepDefault}>Use default for now</button>}
        <button type="button" className="primary" disabled={!canSave} onClick={save}>{decided || dirty ? 'Save my algorithm' : 'Save this setup'}</button>
      </div>
    </div>
    <button type="button" className="ghost sm diyreset" onClick={reset}><ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />Reset to default</button>
  </div>);
}
