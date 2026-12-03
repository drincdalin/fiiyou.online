import { useEffect, useRef, useState } from 'react';
import { Check, Clock, MapPinArea, Sparkle, UsersThree, X } from '@phosphor-icons/react';
import { fromPreset } from '../lib/feedAlgo.js';
import { chooseChrono, chooseDefault, getState, recordDismissal, saveCustom, shouldPrompt } from '../lib/feedAlgoStore.js';
import { useFeedAlgo } from './FeedTuner.jsx';

/* The first-time feed setup: one small sheet that asks how the person wants their feed, once.
 *
 * Who sees it: anyone who has not chosen yet (new accounts and every existing one), on Home only, after the account's own choice has been
 * read (so nobody who already set it up on another device is asked again), never while they are typing or another dialog is open.
 * Waving it away counts (recordDismissal): it comes back once, a week later, and then never. Settings > Feed Tuner is always there.
 *
 * One tap is a real choice: the four cards below set the feed and close the sheet. "Fine-tune it myself" opens the full tuner. */

const CHOICES = [
  { id: 'balanced', Icon: Sparkle, name: 'A bit of everything', note: 'New posts first, with friends and popular posts nudged up.', tag: 'Most people pick this' },
  { id: 'inner', Icon: UsersThree, name: 'Friends first', note: 'People you are close to come before everyone else.' },
  { id: 'local', Icon: MapPinArea, name: 'Around town', note: 'What is happening and being talked about near you.' },
  { id: 'newest', Icon: Clock, name: 'Newest first', note: 'Everything in the order it was posted. No sorting at all.' },
];

export default function FeedTunerPrompt({ me, route, go, notify }) {
  const { state, sync } = useFeedAlgo(me.id);
  const eligible = route.v === 'home' && sync.hydrated && shouldPrompt(state);
  const [open, setOpen] = useState(false); const [picked, setPicked] = useState(null); const box = useRef(null);
  useEffect(() => {
    if (!eligible) { setOpen(false); return undefined; }
    let t = 0; let tries = 0;
    const attempt = () => {
      const a = document.activeElement;
      const busy = (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) || !!document.querySelector('.modal, .cz, .lb');
      if (!busy) { setOpen(true); return; }
      if (tries++ < 8) t = setTimeout(attempt, 4000);   // busy: try again shortly, and give up for this visit after about half a minute
    };
    t = setTimeout(attempt, 1800);
    return () => clearTimeout(t);
  }, [eligible]);
  useEffect(() => { if (open) box.current?.querySelector('button[data-first]')?.focus(); }, [open]);
  if (!open || !eligible) return null;

  const later = () => { recordDismissal(me.id); setOpen(false); };
  const choose = (id) => {
    setPicked(id);
    if (id === 'balanced') chooseDefault(me.id);
    else if (id === 'newest') chooseChrono(me.id);
    else saveCustom(me.id, fromPreset(id));
    notify('Your feed is set. You can change it any time in Settings.');
    setTimeout(() => { setOpen(false); setPicked(null); }, 350);
  };
  const tune = () => { recordDismissal(me.id); setOpen(false); go('tuner'); };
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); later(); return; }
    if (e.key !== 'Tab') return;
    const f = [...(box.current?.querySelectorAll('button') || [])]; if (!f.length) return;   // keep Tab inside the dialog
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  return (<div className="modal ftmodal" onClick={later}>
    <div className="panel mform ftprompt" role="dialog" aria-modal="true" aria-labelledby="ftp-t" aria-describedby="ftp-d" ref={box} onKeyDown={keys} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="ghost ftpx" onClick={later} aria-label="Close"><X size={16} weight="bold" aria-hidden="true" /></button>
      <h3 id="ftp-t">How should your feed work?</h3>
      <p id="ftp-d" className="ftpsub">Pick one. It takes a second, and you can change it whenever you like.</p>
      <div className="ftpchoices" role="group" aria-label="Feed style">
        {CHOICES.map(({ id, Icon, name, note, tag }, i) => (
          <button key={id} type="button" className={`ftpchoice${picked === id ? ' on' : ''}`} data-first={i === 0 ? '' : undefined} disabled={!!picked} onClick={() => choose(id)}>
            <span className="ftpico" aria-hidden="true">{picked === id ? <Check size={20} weight="bold" /> : <Icon size={20} weight="bold" />}</span>
            <span className="ftptext"><b>{name}</b><small>{note}</small></span>
            {tag && <em className="ftptag">{tag}</em>}
          </button>
        ))}
      </div>
      <div className="ftpfoot">
        <button type="button" className="ftlink" onClick={tune}>Fine-tune it myself</button>
        <button type="button" className="ftlink" onClick={later}>Not now</button>
      </div>
    </div></div>);
}
