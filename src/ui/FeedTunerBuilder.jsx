import { useEffect, useRef, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { PRESETS, algoKey, defaultAlgo, fromPreset, presetOf, sameAlgo } from '../lib/feedAlgo.js';
import { saveCustom } from '../lib/feedAlgoStore.js';
import { useFeedAlgo } from './FeedTuner.jsx';

/** @typedef {import('../lib/feedAlgo.js').FeedAlgo} FeedAlgo */

/* Settings > Feed. A row of starting mixes, the tuned / newest-first switch, then the three sliders most people care about,
   each a stored level from Off (0) to Max (4). The rest of the algorithm (topics, words, variety, seen posts) keeps whatever
   it had; it is simply not edited here. */
const KNOBS = [
  { id: 'near', label: 'Around you', hint: 'Posts tagged with your own locality' },
  { id: 'close', label: 'Friends', hint: 'Posts from the people you follow' },
  { id: 'fresh', label: 'Fresh', hint: 'Newer posts rise above older ones' },
];

/** A level (0-4) as a share, for the number beside the label and the filled part of the track. */
const share = (v) => `${Math.round((v / 4) * 100)}%`;

/** One knob: the name and its value on one line, the slider under them, one plain hint under that.
 *  A real range input, so arrows, Home and End work; the value is read out as the same percentage that is on screen. */
function Knob({ label, hint, value, disabled, onChange }) {
  return (<label className="ftctl">
    <span className="ftctlhead"><span>{label}</span><span className="ftctlval">{share(value)}</span></span>
    <span className="ftrange" style={{ '--fill': share(value) }}>
      <span className="ftbar" aria-hidden="true" />
      <input className="ftslider" type="range" min="0" max="4" step="1" value={value} disabled={disabled}
        aria-label={label} aria-valuetext={share(value)} onChange={(e) => onChange(Number(e.target.value))} />
    </span>
    <small className="ftctlhint">{hint}</small>
  </label>);
}

/** A labelled on / off switch row, the same one the tuner has always used. */
function SwitchRow({ id, label, hint, on, disabled, onChange }) {
  return (<div className="ftsw">
    <div><b id={id}>{label}</b><small>{hint}</small></div>
    <button type="button" role="switch" aria-checked={on} aria-labelledby={id} className={`ftswitch${on ? ' on' : ''}`} disabled={disabled} onClick={() => onChange(!on)}><i aria-hidden="true" /></button>
  </div>);
}

/** Settings > Feed Tuner. Everything is a draft; nothing touches the feed until Save. */
export default function FeedTunerBuilder({ me, notify }) {
  const { algo: saved, sync } = useFeedAlgo(me.id);
  const savedKey = algoKey(saved);
  const [draft, setDraft] = useState(/** @type {FeedAlgo} */ (saved));
  const [justSaved, setJustSaved] = useState(false); const flash = useRef(0);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setDraft(saved); }, [savedKey]);   // eslint-disable-line react-hooks/exhaustive-deps  (a save here, or one made on another device, refreshes the draft: unless you are in the middle of changing something, which is never overwritten)
  useEffect(() => () => clearTimeout(flash.current), []);
  const loading = !sync.hydrated;                          // the account's copy is still on its way: the card shows at once, the controls wait for it
  const failed = !loading && sync.phase === 'offline';     // the save did not reach the account; the value on screen is still this device's last good one
  const dirty = !sameAlgo(draft, saved); editing.current = dirty;
  const atDefault = sameAlgo(draft, defaultAlgo());
  const preset = presetOf(draft);
  const level = (id, v) => setDraft((d) => ({ ...d, weights: { ...d.weights, [id]: v } }));
  const pick = (id) => setDraft((d) => ({ ...fromPreset(id), boost: d.boost, mute: d.mute, muteMode: d.muteMode, hideSeen: d.hideSeen, chrono: d.chrono }));   // a preset sets the levels; your own words and the switch stay as they were
  const save = () => { saveCustom(me.id, draft); setJustSaved(true); clearTimeout(flash.current); flash.current = setTimeout(() => setJustSaved(false), 2200); notify(draft.chrono ? 'Saved. Your feed is newest first.' : 'Saved. Your feed is updated.'); };
  const reset = () => setDraft(defaultAlgo());   // one tap, and still only a draft: Discard brings your saved version back, Save keeps the reset
  const showBar = dirty || justSaved;

  return (<div className="ft">
    <section className="ftcard" aria-labelledby="ft-h" aria-busy={loading || undefined}>
      <header className="fthead">
        <h3 id="ft-h">Your feed</h3>
        <p>Choose what comes first. This is only your view: nobody else sees it or is affected by it.</p>
      </header>

      <div className="ftpresets" role="group" aria-label="Starting mixes">
        {PRESETS.map((p) => { const on = preset?.id === p.id; return (
          <button key={p.id} type="button" className={`ftpreset${on ? ' on' : ''}`} aria-pressed={on} disabled={loading} onClick={() => pick(p.id)}>
            <b>{p.name}</b><small>{p.tagline}</small>
          </button>); })}
      </div>

      <SwitchRow id="ft-tuned" label="Tuned for you" on={!draft.chrono} disabled={loading}
        hint={draft.chrono ? 'Newest first. Every post, in the order it was posted.' : 'Your mix decides what comes first.'}
        onChange={(on) => setDraft((d) => ({ ...d, chrono: !on }))} />

      {draft.chrono && <p className="ftmsg">Posts come in the order they were posted. Your tuned settings are kept, and they come back as you left them when you switch back.</p>}

      <div className="ftknobs">
        {KNOBS.map((k) => <Knob key={k.id} label={k.label} hint={k.hint} value={draft.weights[k.id]} disabled={loading || draft.chrono} onChange={(v) => level(k.id, v)} />)}
      </div>
    </section>

    {loading && <p className="ftmsg" role="status">Loading your saved settings…</p>}
    {failed && <p className="ftmsg" role="status">Could not reach your account. Your changes are kept on this device and sync when you are online.</p>}

    <footer className="ftfoot">
      <button type="button" className="ftlink" disabled={loading || atDefault} onClick={reset}>Reset to default</button>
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
