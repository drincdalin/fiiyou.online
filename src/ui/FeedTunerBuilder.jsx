import { useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, BookOpenText, Check, Clock, ImageSquare, MapPinArea, Sparkle, UsersThree } from '@phosphor-icons/react';
import { LEVELS, PRESETS, algoKey, defaultAlgo, describeAlgo, fromPreset, presetOf, sameAlgo } from '../lib/feedAlgo.js';
import { saveCustom } from '../lib/feedAlgoStore.js';
import { useFeedAlgo } from './FeedTuner.jsx';

/** @typedef {import('../lib/feedAlgo.js').FeedAlgo} FeedAlgo */

/* Settings > Feed Tuner. Top to bottom: a switch between
   "Tuned for you" and "Newest first", six starting mixes, three sliders, then the save bar. Everything is a draft until Save. */
const KNOBS = [
  { id: 'near', label: 'Around you', hint: 'Posts tagged with your own locality' },
  { id: 'close', label: 'Friends', hint: 'Posts from the people you follow' },
  { id: 'fresh', label: 'Fresh', hint: 'Newer posts rise above older ones' },
];
const ICONS = { balanced: Sparkle, fresh: Clock, inner: UsersThree, deep: BookOpenText, visual: ImageSquare, local: MapPinArea };

/** One slider: the name, the level in words, the track, one plain hint. A real range input, so arrows, Home and End work. */
function Knob({ label, hint, value, disabled, onChange }) {
  const word = LEVELS[value] ?? '';
  return (<label className="ftctl">
    <span className="ftctlhead"><span>{label}</span><span className="ftctlval">{word}</span></span>
    <span className="ftrange" style={{ '--fill': `${(value / 4) * 100}%` }}>
      <span className="ftbar" aria-hidden="true" />
      <input className="ftslider" type="range" min="0" max="4" step="1" value={value} disabled={disabled}
        aria-label={label} aria-valuetext={word} onChange={(e) => onChange(Number(e.target.value))} />
    </span>
    <small className="ftctlhint">{hint}</small>
  </label>);
}

/** Settings > Feed Tuner. Everything is a draft; nothing touches the feed until Save. */
export default function FeedTunerBuilder({ me, notify }) {
  const { algo: saved, sync } = useFeedAlgo(me.id);
  const savedKey = algoKey(saved);
  const [draft, setDraft] = useState(/** @type {FeedAlgo} */ (saved));
  const [justSaved, setJustSaved] = useState(false); const flash = useRef(0);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(saved); }, [savedKey]);   // eslint-disable-line react-hooks/exhaustive-deps  (a save here, or one from another device, refreshes the draft, unless you are in the middle of changing something)
  useEffect(() => () => clearTimeout(flash.current), []);
  const loading = !sync.hydrated;
  const failed = !loading && sync.phase === 'offline';
  const dirty = !sameAlgo(draft, saved); editing.current = dirty;
  const atDefault = sameAlgo(draft, defaultAlgo());
  const preset = presetOf(draft);
  const level = (id, v) => setDraft((d) => ({ ...d, weights: { ...d.weights, [id]: v } }));
  const pick = (id) => setDraft((d) => ({ ...fromPreset(id), boost: d.boost, mute: d.mute, muteMode: d.muteMode, hideSeen: d.hideSeen, chrono: false }));   // a preset sets the levels and turns tuning on; your own words stay
  const save = () => { saveCustom(me.id, draft); setJustSaved(true); clearTimeout(flash.current); flash.current = setTimeout(() => setJustSaved(false), 2200); notify(draft.chrono ? 'Saved. Your feed is newest first.' : 'Saved. Your feed is updated.'); };
  const showBar = dirty || justSaved;

  return (<div className="ft">
    <section className="ftcard" aria-labelledby="ft-h" aria-busy={loading || undefined}>
      <header className="fthead">
        <div><h3 id="ft-h">Your feed</h3><p>Choose what comes first. Only you see this, nobody else is affected.</p></div>
        <button type="button" className="ftreset" disabled={loading || atDefault} onClick={() => setDraft(defaultAlgo())}><ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />Reset</button>
      </header>

      <div className="ftmode" role="group" aria-label="Feed order">
        <button type="button" className={!draft.chrono ? 'on' : ''} aria-pressed={!draft.chrono} disabled={loading} onClick={() => setDraft((d) => ({ ...d, chrono: false }))}>
          <b>Tuned for you</b><small>Your mix decides what comes first</small></button>
        <button type="button" className={draft.chrono ? 'on' : ''} aria-pressed={draft.chrono} disabled={loading} onClick={() => setDraft((d) => ({ ...d, chrono: true }))}>
          <b>Newest first</b><small>Every post, in the order it was posted</small></button>
      </div>

      <div className={`ftgroup${draft.chrono ? ' off' : ''}`}>
        <h4>Starting mix</h4>
        <div className="ftpresets" role="group" aria-label="Starting mixes">
          {PRESETS.map((p) => { const on = !draft.chrono && preset?.id === p.id; const Icon = ICONS[p.id] || Sparkle; return (
            <button key={p.id} type="button" className={`ftpreset${on ? ' on' : ''}`} aria-pressed={on} disabled={loading || draft.chrono} onClick={() => pick(p.id)}>
              <span className="ftpicon" aria-hidden="true">{on ? <Check size={18} weight="bold" /> : <Icon size={18} weight="bold" />}</span>
              <span className="ftptext"><b>{p.name}</b><small>{p.tagline}</small></span>
            </button>); })}
        </div>
      </div>

      <div className={`ftgroup${draft.chrono ? ' off' : ''}`}>
        <h4>Fine-tune {preset ? '' : <span className="ftcustom">Custom</span>}</h4>
        <div className="ftknobs">
          {KNOBS.map((k) => <Knob key={k.id} label={k.label} hint={k.hint} value={draft.weights[k.id]} disabled={loading || draft.chrono} onChange={(v) => level(k.id, v)} />)}
        </div>
        <ul className="ftwords" aria-label="In plain words">{describeAlgo(draft).map((l) => <li key={l}>{l}</li>)}</ul>
      </div>

      {loading && <p className="ftmsg" role="status">Loading your saved settings…</p>}
      {failed && <p className="ftmsg" role="status">Could not reach your account. Your changes are kept on this device and sync when you are online.</p>}

      {showBar && <div className={`ftactions${dirty ? '' : ' done'}`} role="region" aria-label="Save">
        <span className="ftactstate" role="status">{dirty ? 'Unsaved changes' : <><Check size={14} weight="bold" aria-hidden="true" />Saved</>}</span>
        {dirty && <div className="ftactbtns">
          <button type="button" className="ghost" onClick={() => setDraft(saved)}>Discard</button>
          <button type="button" className="primary" disabled={loading} onClick={save}>Save</button>
        </div>}
      </div>}
    </section>
  </div>);
}
