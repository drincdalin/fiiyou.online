import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth, admin as adminApi, posts, profiles, cards as cardsApi, friends, wall, social, safety, media, errorCode } from '../index.js';
import { useImages, Boot, Avatar, Rich } from './shared.jsx';
import { toCss } from './customCss.js';
import { Lightbox, LikersModal, ReportModal, Verified, ProfileBadges, NavIcon, spamMessage } from './parts.jsx';
import { HomeView, MessagesView, PostView } from './views.jsx';
import { PeopleView } from './PeopleView.jsx';
import Onboarding from './Onboarding.jsx';
import { friendlyError, ErrorState } from './errors.jsx';
import { useDraftAutosave, DraftRestoreBar } from './draft.jsx';
import { clearDraft } from '../lib/draftStore.js';
import { visiblePoll, debounce } from '../lib/poll.js';
import { RestrictionBanner, refreshRestrictions, clearRestrictions } from './useRestrictions.jsx';
import { DeleteContentModal, RestrictModal, useStaffRole } from './ModerationModals.jsx';
import { getInvite, clearInvite } from '../lib/invite.js';
import { getConfirmLink, clearConfirmLink, takeLinkError } from '../lib/authLink.js';
import { themeStyle } from './theme.js';
import { useCustomFont } from './fonts.js';
import { applyAppTheme } from './appTheme.js';
import Player from './Player.jsx';
import { stickerModel, stickerStyle, withModel, reanchor, nearestAnchor, settleSticker, pinStray, rehome, unitsOf, spansOf } from './stickerAnchor.js';
import { dragIntent, movePct, resizeW, keyMove, keyResize, clientToPct, clampPct } from '../lib/stickerDrag.js';
import { phoneStickerLayout, isFreeStickerLayout, cleanPhoneLayout } from '../lib/phoneLayout.js';
import { usePhoneView, usePhoneDraft, isPreviewDoc, isPhoneEdit } from './phoneView.js';
import { PHONE_PRESETS, loadChoice, savePreset, orderFlow, layoutFromTheme } from '../lib/phonePreset.js';
// Loaded on demand: the editor and the share-image generators are big and most visits never open them.
const Customizer = lazy(() => import('./Customizer.jsx'));
const ContentView = lazy(() => import('./ContentView.jsx'));   // "Your posts", at /settings/content
const MapView = lazy(() => import('./MapView.jsx'));   // brings Leaflet with it, so it is only downloaded when the map is opened
import { ask } from './dialog.jsx';
import { usePath, parseRoute, navigate, isReserved, ProfileLink } from './router.jsx';
const SearchView = lazy(() => import('./SearchView.jsx'));
const AdminView = lazy(() => import('./Admin.jsx'));   // only admins ever open it
const ShareSheet = lazy(() => import('./ShareSheet.jsx'));
const InviteModal = lazy(() => import('./InviteModal.jsx'));
import NotificationsView, { NotificationList, useNotifCount } from './Notifications.jsx';
import SettingsView from './SettingsView.jsx';
import { FeedTunerSync } from './FeedTuner.jsx';
import { PasswordMeter } from './PasswordMeter.jsx';
import Captcha, { CAPTCHA_ON } from './Captcha.jsx';
import { registerSW, forgetDevice, syncPush, listenForOpen, clearDeliveredNotifications } from './push.js';
import GithubActivity from './GithubActivity.jsx';
import { Bell, CaretRight, Eye, EyeSlash, Check, GearSix, Heart, ListChecks, MagnifyingGlass, PencilSimple, ShareNetwork, SignOut, Trash, UserPlus, EnvelopeSimple, Flag, Gavel, Prohibit, MagicWand } from '@phosphor-icons/react';

const BASE = import.meta.env.BASE_URL;
/** A signed-in session whose email is not confirmed is never treated as an account (the profile does not exist until confirmation, see 0043). */
const isConfirmed = (s) => !!(s?.user?.email_confirmed_at || s?.user?.confirmed_at);

function Auth({ notice = '' }) {
  const capRef = useRef(null); const [cap, setCap] = useState('');   // Turnstile token (only when VITE_TURNSTILE_SITE_KEY is set)
  const needCap = () => CAPTCHA_ON && !cap;
  const [invite] = useState(() => getInvite()); const [mode, setMode] = useState(invite ? 'up' : 'in'); const [f, setF] = useState({ email: '', password: '', username: '', displayName: '' }); const [agree, setAgree] = useState(false); const [banned, setBanned] = useState(false);
  const [msg, setMsg] = useState(notice); const [ok, setOk] = useState(false); const [busy, setBusy] = useState(false); const [sentTo, setSentTo] = useState(''); const [cool, setCool] = useState(0); const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const say = (m, good = false) => { setMsg(m); setOk(good); };
  useEffect(() => { if (cool <= 0) return undefined; const t = setTimeout(() => setCool((c) => c - 1), 1000); return () => clearTimeout(t); }, [cool]);
  const go = async (e) => { e.preventDefault(); if (busy) return; say(''); if (mode === 'up' && isReserved(f.username)) return say('That username is reserved.'); if (needCap()) return say('Please finish the security check first.'); setBusy(true);
    try { if (mode === 'in') await auth.signIn({ ...f, captchaToken: cap }); else { const r = await auth.signUp({ ...f, invitedBy: invite, captchaToken: cap }); if (!r.session) setSentTo(f.email.trim()); } }
    catch (er) { if (er.message === 'banned') setBanned(true); else if (mode === 'in' && /email not confirmed/i.test(er.message || '')) { setSentTo(f.email.trim()); say('Your email is not confirmed yet. Open the link we sent you, or send it again below.'); } else say(er.message === 'username_taken' ? 'That username is taken.' : friendlyError(er)); } capRef.current?.reset(); setBusy(false); };
  const resend = async () => { if (busy || cool > 0) return; if (needCap()) return say('Please finish the security check first.'); setBusy(true);
    try { await auth.resendConfirmation(sentTo, cap); say('Sent again. It can take a minute; check spam too.', true); setCool(60); } catch (er) { if (er.message === 'banned') setBanned(true); else say(friendlyError(er)); } capRef.current?.reset(); setBusy(false); };
  const forgot = async () => { if (!f.email) return say('Type your email first.'); if (needCap()) return say('Please finish the security check first.'); try { await auth.resetPassword(f.email, cap); say('If that email has an account, a reset link is on its way.', true); } catch (er) { say(friendlyError(er)); } capRef.current?.reset(); };
  const magic = async () => { if (!f.email) return say('Type your email first.'); if (needCap()) return say('Please finish the security check first.'); setBusy(true);
    try { await auth.signInWithMagicLink(f.email, cap); say('If that email has an account, a sign-in link is on its way.', true); } catch (er) { if (er.message === 'banned') setBanned(true); else say(friendlyError(er)); } capRef.current?.reset(); setBusy(false); };
  const up = mode === 'up'; const [showPw, setShowPw] = useState(false);
  if (banned) return <Banned onBack={() => setBanned(false)} />;
  if (sentTo) return (   // the account does not exist in the app yet: it is created when the link is opened
    <main className="authwrap"><div className="authcard authsent">
      <header className="authhead"><h1 className="brand">fiiyou</h1></header>
      <span className="sentic" aria-hidden="true"><EnvelopeSimple size={30} weight="bold" /></span>
      <h2 tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>Check your inbox</h2>
      <p>We sent a confirmation link to <b>{sentTo}</b>. Your account is created the moment you open it, then you can sign in.</p>
      <p className="muted">Nothing there? Look in spam (mark it "not spam" so the link works), or check the address for typos. Already have an account with this email? Go back and sign in.</p>
      <Captcha ref={capRef} onToken={setCap} onProblem={() => say('The security check could not load. Turn off your ad blocker for this site, or check your connection, then reload.')} />
      {msg && <p className={ok ? 'okmsg' : 'err'} role="alert">{msg}</p>}
      <button type="button" className="primary wide" disabled={busy || cool > 0 || needCap()} aria-busy={busy || undefined} onClick={resend}>{cool > 0 ? `Send again in ${cool}s` : 'Send the email again'}</button>
      <button type="button" className="ghost wide" onClick={() => { setSentTo(''); setMode('in'); say(''); }}>Back to sign in</button>
      <button type="button" className="link muted" onClick={() => { setSentTo(''); say(''); }}>Use a different email</button>
    </div></main>);
  return (
    <main className="authwrap">
      <form className="authcard" onSubmit={go}>
        <header className="authhead"><h1 className="brand">fiiyou</h1><p className="authlead">The internet belongs to you.</p></header>
        <div className="authtabs" role="tablist" aria-label="Sign in or create an account">
          <button type="button" role="tab" aria-selected={!up} className={!up ? 'on' : ''} onClick={() => { setMode('in'); say(''); }}>Sign in</button>
          <button type="button" role="tab" aria-selected={up} className={up ? 'on' : ''} onClick={() => { setMode('up'); say(''); }}>Create account</button>
        </div>
        {up && invite && <p className="obnote">@{invite} invited you to fiiyou.</p>}
        {up && <><label className="field"><span>Username</span><input placeholder="a-z, 0-9 and _" value={f.username} onChange={set('username')} required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" autoComplete="username" /></label>
          <label className="field"><span>Display name</span><input placeholder="How people see you" value={f.displayName} onChange={set('displayName')} maxLength={50} /></label></>}
        <label className="field"><span>Email</span><input type="email" placeholder="you@example.com" value={f.email} onChange={set('email')} required autoComplete="email" /></label>
        <label className="field"><span>Password</span><div className="pwbox"><input type={showPw ? 'text' : 'password'} placeholder="8+ characters" value={f.password} onChange={set('password')} required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
          <button type="button" className="pweye" onClick={() => setShowPw(!showPw)} aria-label={showPw ? 'Hide password' : 'Show password'} aria-pressed={showPw}>{showPw ? <EyeSlash size={18} weight="bold" aria-hidden="true" /> : <Eye size={18} weight="bold" aria-hidden="true" />}</button></div></label>
        {up && <PasswordMeter value={f.password} username={f.username} email={f.email} />}
        {up && <label className="agree"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I am 16 or older and accept the <a href={`${BASE}terms.html`} target="_blank" rel="noopener">Terms</a> and <a href={`${BASE}privacy.html`} target="_blank" rel="noopener">Privacy Policy</a>.</span></label>}
        <Captcha ref={capRef} onToken={setCap} onProblem={() => say('The security check could not load. Turn off your ad blocker for this site, or check your connection, then reload.')} />
        {msg && <p className={ok ? 'okmsg' : 'err'} role="alert">{msg}</p>}
        <button className="primary wide authgo" disabled={(up && !agree) || needCap()} aria-busy={busy || undefined}>{up ? 'Create account' : 'Sign in'}</button>
        {!up && <button type="button" className="link muted authforgot" onClick={forgot}>Forgot your password?</button>}
        {!up && <button type="button" className="link muted authforgot" disabled={busy} onClick={magic}>Email me a sign-in link instead</button>}
        <p className="legal"><a href={`${BASE}privacy.html`} target="_blank" rel="noopener">Privacy</a> · <a href={`${BASE}terms.html`} target="_blank" rel="noopener">Terms</a> · <a href={`${BASE}accessibility.html`} target="_blank" rel="noopener">Accessibility</a></p>
      </form>
    </main>
  );
}

/** The page an email link opens (/auth/confirm?token_hash=...&type=...). The token is only spent when the person presses the button, so a mail
 *  scanner that merely opens the link cannot use it up, and a second click never lands on a silent sign-in page. */
function ConfirmLink({ link, onDone }) {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const kind = link.type === 'recovery' ? 'reset' : link.type === 'signup' ? 'signup' : 'signin';
  const copy = { reset: ['Reset your password', 'Press the button, then choose a new password.', 'Continue'], signup: ['Confirm your email', 'Press the button to finish creating your account.', 'Confirm my email'], signin: ['Sign in to fiiyou', 'Press the button to sign in.', 'Sign in'] }[kind];
  const run = async () => {
    if (busy) return; setBusy(true); setErr('');
    try { await auth.confirmLink(link.token_hash, link.type); clearConfirmLink(); onDone(kind === 'reset'); }
    catch (er) { setErr(/expired|invalid|used|not found/i.test(er?.message || '') ? 'This link has expired or was already used. If you already confirmed your email, just sign in. If not, sign in and we will offer to send you a new link.' : friendlyError(er)); setBusy(false); }
  };
  const leave = () => { clearConfirmLink(); onDone(false); };
  return (
    <main className="authwrap"><div className="authcard authsent">
      <header className="authhead"><h1 className="brand">fiiyou</h1></header>
      <span className="sentic" aria-hidden="true"><EnvelopeSimple size={30} weight="bold" /></span>
      <h2 tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>{err ? 'This link did not work' : copy[0]}</h2>
      {err ? <p role="alert" className="err">{err}</p> : <p>{copy[1]}</p>}
      {!err && kind === 'signup' && <p className="muted">Opened this from a mail app? If you land on the sign-in page afterwards, just sign in once in your browser.</p>}
      {err ? <button type="button" className="primary wide" onClick={leave}>Go to sign in</button>
        : <><button type="button" className="primary wide" aria-busy={busy || undefined} onClick={run}>{copy[2]}</button>
          <button type="button" className="link muted" onClick={leave}>Not now</button></>}
    </div></main>);
}

/** Shown when the email belongs to an account the operator banned (the database refuses it at sign-up, see spam_and_bans.sql). */
function Banned({ onBack }) {
  return (<div className="authwrap"><div className="authcard" role="alert"><header className="authhead"><h1 className="brand">fiiyou</h1></header>
    <h2>You are banned</h2>
    <p className="muted">Your account was removed by the operator, and this email address can no longer be used to sign up or sign in.</p>
    <p className="muted">If you think this is a mistake, contact the operator of this site.</p>
    <button className="ghost wide" onClick={onBack}>Back</button></div></div>);
}

function NewPassword({ onDone }) {
  const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const save = async (e) => { e.preventDefault(); if (busy) return; setBusy(true); try { await auth.updatePassword(pw); onDone(); } catch (er) { setMsg(friendlyError(er)); setBusy(false); } };
  return (<div className="authwrap"><form className="authcard" onSubmit={save}><h1 className="brand">New password</h1><p className="muted">Choose a new password for your account.</p>
    <input type="password" minLength={8} required autoFocus placeholder="new password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
    <PasswordMeter value={pw} />
    {msg && <p className="err" role="alert">{msg}</p>}<button className="primary wide" aria-busy={busy || undefined}>Save password</button></form></div>);
}

function Guestbook({ profileId, go, own, meName, notify }) {
  const staff = !!useStaffRole(); const [mod, setMod] = useState(null); const [rs, setRs] = useState(null); const [repW, setRepW] = useState(null);   // staff can remove a note with a reason; everyone else can report it
  const [rows, setRows] = useState([]); const [body, setBody] = useState(''); const [err, setErr] = useState('');
  const load = () => wall.listWall(profileId).then(setRows).catch((e) => setErr(friendlyError(e, 'Could not load the guestbook.'))); useEffect(() => { load(); }, [profileId]);
  const img = useImages(rows.map((r) => r.author.avatar_path));
  const send = async (e) => { e.preventDefault(); setErr(''); const text = body.trim(); if (!text) return;
    try { await wall.postOnWall(profileId, text); setBody(''); load(); } catch (er) { setErr(spamMessage(er) || (errorCode(er) === 'rate_limit' ? 'Slow down a bit.' : 'Cannot post here.')); } };
  return (<>
    <RestrictionBanner scopes={['comments']} />
    <form className="inline" onSubmit={send}><input value={body} maxLength={500} onChange={(e) => setBody(e.target.value)} placeholder="Write something…" aria-label="Write on the guestbook" />
      <button className="primary" disabled={!body.trim()}>Send</button></form>
    {err && <p className="err">{err}</p>}
    {!rows.length && !err && <p className="muted">No messages yet. Say something.</p>}
    {rows.map((r) => (<div className="msg gb" key={r.id}><ProfileLink username={r.author.username} className="who" aria-label="Open profile"><Avatar src={img[r.author.avatar_path]} size={38} /></ProfileLink>
      <div><ProfileLink username={r.author.username} className="ulink"><b>{r.author.display_name}</b> <span className="muted">@{r.author.username}</span></ProfileLink><p><Rich text={r.body} onUser={(u) => go('profile', u)} /></p></div>
      {(() => { const mine = r.author.username === meName; const canDel = own || mine;
        return (<span className="gbacts">
          {canDel && <button className="ghost sm danger" aria-label="Delete message" onClick={() => wall.deleteWallComment(r.id).then(() => { notify('Message deleted'); load(); }).catch((e) => notify(e.message || 'Could not delete', 'err'))}><Trash size={14} weight="bold" aria-hidden="true" /></button>}
          {!mine && !staff && <button className="ghost sm" aria-label="Report message" title="Report message" onClick={() => setRepW(r.id)}><Flag size={14} weight="bold" aria-hidden="true" /></button>}
          {!mine && staff && <><button className="ghost sm" aria-label="Remove message as moderator" title="Remove as moderator (the author is emailed the reason)" onClick={() => setMod({ type: 'wall_comment', id: r.id, author: r.author.username })}><Gavel size={14} weight="bold" aria-hidden="true" /></button>
            <button className="ghost sm" aria-label={`Restrict @${r.author.username}`} title={`Restrict @${r.author.username} for a while`} onClick={() => setRs({ id: r.author.id, username: r.author.username })}><Prohibit size={14} weight="bold" aria-hidden="true" /></button></>}
        </span>); })()}</div>))}
    {mod && <DeleteContentModal target={mod} notify={notify} onClose={() => setMod(null)} onDone={() => { setMod(null); load(); }} />}
    {rs && <RestrictModal target={rs} preset={['comments']} notify={notify} onClose={() => setRs(null)} onDone={() => setRs(null)} />}
    {repW && <ReportModal target={{ type: 'wall_comment', id: repW }} onClose={() => setRepW(null)} notify={notify} />}
  </>);
}

function CardView({ c, d, img, go, openPhoto, own, meName, notify, children, phClass, phStyle }) {
  const body = {
    about: () => <p className="pre"><Rich text={c.content.body} onUser={(u) => go('profile', u)} /></p>, text: () => <p className="pre"><Rich text={c.content.body} onUser={(u) => go('profile', u)} /></p>,
    gallery: () => d.photos.length ? <div className="gal">{d.photos.map((p, i) => img[p.path] && (
      <button key={p.id} className="gtile" onClick={() => openPhoto(i)} aria-label="Open photo"><img src={img[p.path]} alt={p.caption || ''} loading="lazy" />{p.like_count > 0 && <span><Heart size={12} weight="fill" aria-hidden="true" />{p.like_count}</span>}</button>))}</div>
      : <p className="muted">No photos yet.</p>,
    links: () => <ul>{(c.content.links || []).map((l, i) => <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer nofollow">{l.label}</a></li>)}</ul>,
    interests: () => <div className="tags">{(c.content.interests || []).map((t) => <span key={t}>{t}</span>)}</div>,
    top_friends: () => {
      const list = Array.isArray(c.content.friends)
        ? c.content.friends.map((id) => (d.friendProfiles || []).find((f) => f.id === id)).filter(Boolean)
        : d.topFriends;
      return list.length ? <div className="top">{list.map((f) => (
        <ProfileLink username={f.username} key={f.id} className="ghost">
          {f.avatar_path && img[f.avatar_path] ? <img src={img[f.avatar_path]} alt="" /> : <i />}<span>{f.display_name}</span></ProfileLink>))}</div>
        : <p className="muted">No top friends yet.</p>;
    },
    guestbook: () => <Guestbook profileId={d.profile.id} go={go} own={own} meName={meName} notify={notify} />,
  }[c.type];
  return body ? <div className={`cw${phClass ? ` ${phClass}` : ''}`} data-cid={c.id} style={phStyle}><section className="card"><h2>{c.title}</h2>{body()}</section>{children}</div> : null;   // children = the stickers pinned to this card
}

const cl = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** A sticker on the DESKTOP page: pinned to a card (or the avatar) and sized in units of it. The
 *  phone page does not use this component — see PhoneSticker below. */
function Sticker({ c, m, unit, edge, getRoot, src, edit, selected, onSelect, onChange, onLoad }) {
  // m = { card, v, x, y, w, h } in units (1 unit = 1/1000 of the cards column width), unit = px per unit right now.
  const el = useRef();
  const drag = (e, mode) => {
    if (!edit) return; e.preventDefault(); e.stopPropagation(); onSelect(c.id);
    const sx = e.clientX, sy = e.clientY, o = m, ar = m.w / m.h, dir = m.v === 'b' ? -1 : 1;
    let hot = null; const light = (n) => { if (hot !== n) { hot?.classList.remove('anchor-hot'); n?.classList.add('anchor-hot'); hot = n; } };   // outline the card / avatar it will be pinned to
    const mv = (ev) => { const dx = (ev.clientX - sx) / unit, dy = (ev.clientY - sy) / unit;
      if (mode === 'move') requestAnimationFrame(() => { const root = getRoot(); if (el.current && root) light(nearestAnchor(el.current, root)?.n || null); });
      if (mode === 'move') onChange({ x: cl(Math.round(o.x + dx), -30000, 30000), y: cl(Math.round(o.y + dir * dy), -30000, 30000) });
      else { const w = cl(Math.round(o.w + dx), 40, 1200); onChange({ w, h: cl(Math.round(w / ar), 40, 2000) }); } };
    const up = () => { light(null); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      // dropped: pin it to the card it now sits on, so it follows that card on every screen size
      if (mode === 'move') requestAnimationFrame(() => { const root = getRoot(); const at = el.current && root && reanchor(el.current, root, o, unit); if (at) onChange(at); }); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  return (<div ref={el} data-sid={c.id} data-edge={edge ? '' : undefined} className={`sticker${edit ? ' edit' : ''}${selected ? ' sel' : ''}`}
    onPointerDown={(e) => drag(e, 'move')} style={stickerStyle(c, m, unit)}>
    {src && <img src={src} alt="" draggable={false} loading="eager" decoding="sync" onLoad={onLoad} />}{edit && selected && <b className="grip" onPointerDown={(e) => drag(e, 'size')} />}</div>);
}

/** A sticker on the PHONE page: free, not attached to a card. `at` = { x, y, w, rot, z }, where x / y
 *  are the centre in % of the page (width and height) and w is the width in % of the page
 *  (phoneLayout.js). Dragging anywhere moves it, the corner grip (the app's .grip) resizes it, and
 *  the keyboard does both: arrows move 1% (Shift: 5%), + and - resize 5%. A press only becomes a
 *  drag after DRAG_THRESHOLD px, so a tap selects and never moves or saves; the position is reported
 *  once, on release (onDrop), never per frame. `page` = the .frame ref: the box the layer sits in. */
function PhoneSticker({ c, at, src, edit, selected, onSelect, onDrop, onLoad, page }) {
  const el = useRef();
  const [live, setLive] = useState(null);   // the position while a finger is down: drawn instead of the saved one
  const now = live || at;
  // The phone page's box on screen — the padding box of .frame, exactly where the sticker layer (inset: 0) sits.
  const pageBox = () => {
    const p = page.current; if (!p) return null;
    const r = p.getBoundingClientRect();
    return { left: r.left + p.clientLeft, top: r.top + p.clientTop, w: p.clientWidth, h: p.clientHeight };
  };
  const grab = (e, mode) => {
    if (!edit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.stopPropagation();   // the press belongs to the sticker: the page's own pointerdown must not clear the selection
    const node = el.current, box = pageBox();
    if (!node || !box || !(box.w > 0) || !(box.h > 0)) return;
    const id = e.pointerId, sx = e.clientX, sy = e.clientY, origin = { ...at };
    const r = node.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const startDist = Math.hypot(sx - cx, sy - cy) || 1;   // Shift-resize scales by how much further out the pointer is
    let committed = false, next = null;
    const done = () => { setLive(null); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!committed) {
        if (dragIntent(ev.clientX - sx, ev.clientY - sy, { allowVertical: true }) !== 'drag') return;   // a tap, not a move
        committed = true; onSelect(c.id);
        try { node.setPointerCapture(id); } catch { /* the pointer is already gone: pointerup still arrives */ }
      }
      ev.preventDefault();   // from here the drag owns the pointer, so the page must not also pan
      next = mode === 'size'
        ? { ...origin, w: resizeW(origin.w, ev.clientX - sx, { dist: Math.hypot(ev.clientX - cx, ev.clientY - cy), startDist, pageW: box.w, shift: ev.shiftKey }) }
        : { ...origin, ...movePct(origin, ev.clientX - sx, ev.clientY - sy, box.w, box.h) };
      setLive(next);
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      done();
      if (!committed) { onSelect(c.id); return; }   // a tap: selects, never moves, never saves
      if (next) onDrop(c.id, next);
    };
    const cancel = (ev) => { if (ev.pointerId !== id) return; done(); };   // back to where it was before the drag: nothing is saved
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  };
  const keys = (e) => {
    if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') {
      e.preventDefault(); onDrop(c.id, { ...at, w: keyResize(at.w, e.key === '+' || e.key === '=' ? 1 : -1) }); return;
    }
    const moved = keyMove(at, e.key, e.shiftKey);
    if (!moved) return;
    e.preventDefault(); onDrop(c.id, { ...at, ...moved });
  };
  return (<div ref={el} data-sid={c.id} className={`sticker${edit ? ' edit' : ''}${selected ? ' sel' : ''}`}
    tabIndex={edit ? 0 : undefined} role={edit ? 'button' : undefined}
    aria-label={edit ? 'Sticker on your phone page: drag to move it, arrow keys nudge it, plus and minus resize it' : undefined}
    onKeyDown={edit ? keys : undefined} onPointerDown={edit ? (e) => grab(e, 'move') : undefined}
    style={{ left: `${now.x}%`, top: `${now.y}%`, width: `${now.w}%`, transform: `translate(-50%, -50%) rotate(${now.rot}deg)`, zIndex: 100 + now.z }}>
    {src && <img src={src} alt="" draggable={false} loading="eager" decoding="sync" onLoad={onLoad} />}
    {edit && selected && <b className="grip" onPointerDown={(e) => grab(e, 'size')} />}</div>);
}

const makeDraft = (d) => { const profile = d.profile; return { theme: { ...profile.theme }, origBg: profile.theme.bg_image, origFont: profile.theme.font_file, cards: d.cards.map((c) => ({ ...c })), top: d.topFriends.map((f) => f.id), origMusic: profile.music || {}, css: profile.custom_css || [],
  fields: { display_name: profile.display_name, headline: profile.headline, locality_id: profile.locality_id, wall_policy: profile.wall_policy, show_on_map: profile.show_on_map, music: profile.music || {} } }; };

/** Set by the Remix button, consumed when the editor opens: the remixed look is only a draft until Save changes. */
let pendingRemix = null;
const remixDraft = (d, r) => { const base = makeDraft(d); return { ...base, theme: { ...r.theme }, css: r.css, remixPhoneTheme: r.phone, remixBase: JSON.stringify(base) }; };

/** Phone layout picker (phone view only). A real radiogroup: the choice moves with the arrow keys, the
 *  focus follows it, Home/End jump to the ends, and every target is 44px. `focus({ preventScroll })`
 *  keeps the page where it is — switching a preset must never scroll the profile. */
function PhonePresetPicker({ value, onChange, notice }) {
  const refs = useRef([]);
  const n = PHONE_PRESETS.length;
  const pick = (i) => { const at = ((i % n) + n) % n; onChange(PHONE_PRESETS[at].id); refs.current[at]?.focus({ preventScroll: true }); };
  const onKeyDown = (e, i) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (step) { e.preventDefault(); pick(i + step); return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); pick(e.key === 'Home' ? 0 : n - 1); }
  };
  return (
    <div className="ph-presets">
      <div className="ph-preset-group" role="radiogroup" aria-label="Phone layout">
        {PHONE_PRESETS.map((p, i) => (
          <button key={p.id} type="button" role="radio" aria-checked={value === p.id} tabIndex={value === p.id ? 0 : -1}
            ref={(el) => { refs.current[i] = el; }} className={value === p.id ? 'on' : ''}
            aria-label={`${p.label}: ${p.hint}`} onClick={() => onChange(p.id)} onKeyDown={(e) => onKeyDown(e, i)}>{p.label}</button>
        ))}
      </div>
      {notice && <p className="err" role="status">{notice}</p>}
    </div>
  );
}

function ProfileView({ username, go, notify, refreshMe, meName, meId, autoEdit, staffRole }) {
  const [d, setD] = useState(null); const [draft, setDraft] = useState(null); const [sel, setSel] = useState(null); const [colW, setColW] = useState(920); const [avW, setAvW] = useState(190); const cardsRef = useRef(); const avRef = useRef();
  const [collapsed, setCollapsed] = useState(false); const [lb, setLb] = useState(null); const [rep, setRep] = useState(false); const frame = useRef(); const pageRef = useRef(); const [sharing, setSharing] = useState(false); const [shareData, setShareData] = useState(null); const [likers, setLikers] = useState(null);
  const [loadErr, setLoadErr] = useState(null); const [missing, setMissing] = useState(false);   // missing = no such profile (or hidden from you)
  const [profileLikers, setProfileLikers] = useState(false); const [likePop, setLikePop] = useState(false);
  const likeBusy = useRef(false); const popTimer = useRef(null);
  const load = useCallback(() => profiles.getFullProfile(username).then((x) => { setLoadErr(null); if (x) { setMissing(false); setD(x); } else setMissing(true); }).catch((e) => { setLoadErr(e); notify(friendlyError(e), 'err'); }), [username]);
  useEffect(() => { setD(null); setMissing(false); setDraft(null); setSel(null); setLb(null); setLoadErr(null); load(); }, [load]);
  useDraftAutosave(d && d.relationship?.status === 'self' ? d.profile.id : null, draft);   // the editor draft survives a refresh
  const phoneView = usePhoneView();   // phone render (narrow viewport, or the customizer's ?view=phone preview)
  const previewDoc = isPreviewDoc();   // this page IS a preview (inside another page's iframe, or ?view=phone): it never edits itself
  const phoneEdit = isPhoneEdit();     // the customizer's phone preview: stickers can be dragged to set their phone position
  const [phoneDrag, setPhoneDrag] = useState({});   // live phone position of a sticker being dragged in the preview ({ [cardId]: phone_layout })
  const [phonePreset, setPhonePreset] = useState(() => loadChoice(meId));   // { preset: id | null, error }: this DEVICE's override, null = none, so the owner's layout shows
  const choosePreset = (next) => { const r = savePreset(meId, next); setPhonePreset({ preset: r.preset, error: r.error }); };   // applied at once, saved or not
  const viewed = useRef(null);
  useEffect(() => {   // one visit = one view: recorded once per profile page open (not on reloads after friend / wall actions), then the shown count is refreshed
    if (!d || d.relationship.status === 'self' || viewed.current === d.profile.id) return; const id = d.profile.id; viewed.current = id;
    profiles.recordView(id).then(() => profiles.myViews(id)).then((n) => setD((x) => (x && x.profile.id === id ? { ...x, views: n } : x))).catch(() => {});
  }, [d]);
  useEffect(() => {   // refetch the like state when the tab is focused again, so a like made from another tab stays correct
    const id = d?.profile?.id; if (!id) return undefined;
    const refresh = () => { if (document.hidden) return; profiles.getProfileLikeState(id).then((s) => setD((x) => (x && x.profile.id === id ? { ...x, profileLikes: s } : x))).catch(() => {}); };
    window.addEventListener('focus', refresh); document.addEventListener('visibilitychange', refresh);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [d?.profile?.id]);
  useEffect(() => () => clearTimeout(popTimer.current), []);
  useEffect(() => {   // match the page behind a profile background: on touch/fixed backgrounds the viewport edge must not show the app's black body
    const t = draft ? draft.theme : d?.profile?.theme;
    if (!t?.bg_image) return undefined;
    const html = document.documentElement, body = document.body;
    const oldHtml = html.style.backgroundColor, oldBody = body.style.backgroundColor;
    const bg = t.bg_color || '#0b0b0b';
    html.style.backgroundColor = bg; body.style.backgroundColor = bg;
    return () => { html.style.backgroundColor = oldHtml; body.style.backgroundColor = oldBody; };
  }, [d?.profile?.theme?.bg_image, d?.profile?.theme?.bg_color, draft?.theme?.bg_image, draft?.theme?.bg_color]);
  useEffect(() => { const c = cardsRef.current, a = avRef.current; if (!c) return; const upd = () => { setColW(c.clientWidth || 920); setAvW((a && a.clientWidth) || 190); }; const ro = new ResizeObserver(upd); ro.observe(c); if (a) ro.observe(a); upd(); return () => ro.disconnect(); }, [d]);   // widths the sticker units are measured against (cards column, avatar)
  const shown = draft ? draft.cards : d?.cards; const theme = draft ? draft.theme : d?.profile.theme; const music = (draft ? draft.fields.music : d?.profile.music) || {};
  const phoneDraft = usePhoneDraft(shown, phoneView);   // live unsaved phone overrides from the customizer's preview iframe (null outside an iframe)
  useEffect(() => { setPhoneDrag((cur) => (Object.keys(cur).length ? {} : cur)); }, [phoneDraft]);   // a fresh draft supersedes the drag we drew locally
  const phoneTheme = phoneView ? (phoneDraft?.phoneTheme ?? d?.profile?.phone_theme ?? {}) : null;   // bg_image / font_size / layout may differ on a phone (the accent is shared)
  const ownerLayout = layoutFromTheme(phoneTheme);   // the layout the OWNER saved: what every visitor sees by default
  // The cover the phone preview draws: the one being edited in the customizer (even before Save), else the saved one. A streamed
  // '' means the draft has no upload, so the YouTube thumbnail shows — exactly what the card shows. Saved profiles are unchanged.
  const phoneCover = phoneView && phoneDraft && phoneDraft.musicCover != null ? phoneDraft.musicCover : music.cover;
  const img = useImages(d ? [d.profile.avatar_path, theme.bg_image, phoneTheme?.bg_image, phoneCover, ...shown.flatMap((c) => c.content.images || []), ...d.photos.map((p) => p.path), ...d.topFriends.map((f) => f.avatar_path), ...(d.friendProfiles || []).map((f) => f.avatar_path)] : []);
  const fontFamily = useCustomFont(theme?.font_file);   // registers the uploaded font (draft or saved) so the page can use it
  const [spans, setSpans] = useState({});   // width of each anchor in its own units
  const [, bump] = useState(0);   // bumped when a sticker image finishes loading: re-renders, and the measuring effect below runs again
  const [units, setUnits] = useState({});   // px per sticker unit of every anchor (cards, avatar, name box, player, buttons), re-measured whenever one resizes
  useEffect(() => { const root = frame.current; if (!root) return; const nodes = [root, ...root.querySelectorAll('[data-cid]')];
    const read = () => { const sp = spansOf(root); setSpans((p) => (JSON.stringify(p) === JSON.stringify(sp) ? p : sp)); const n = unitsOf(root); setUnits((p) => { const k = Object.keys(n); return k.length === Object.keys(p).length && k.every((i) => Math.abs((p[i] ?? -1) - n[i]) < 0.0005) ? p : n; }); };
    const ro = new ResizeObserver(read); nodes.forEach((e) => ro.observe(e)); read(); return () => ro.disconnect(); });
  useEffect(() => {   // when editing starts, re-pin every sticker to the card / avatar it visually sits on (what you see is what gets pinned). Refused by layoutIsStable() when the sidebar is stacked above the cards (tablet / phone).
    if (!draft) return;   // settleSticker itself refuses on a stacked (tablet / phone) layout
    const t = setTimeout(() => { const root = frame.current; if (!root) return; const fix = {};
      for (const c of draft.cards) if (c.type === 'sticker') { const at = settleSticker(c, draft.theme, root); if (at) fix[c.id] = at; }
      if (Object.keys(fix).length) setDraft((x) => ({ ...x, cards: x.cards.map((c) => (fix[c.id] ? { ...c, ...withModel(c, x.theme, fix[c.id]) } : c)) })); }, 400);
    return () => clearTimeout(t);
  }, [!!draft]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // one-time repair, owner on a desktop screen: stickers that were never pinned to a card get pinned to the card they sit on, and saved
    if (!d || draft || d.relationship.status !== 'self' || innerWidth <= 1000) return;
    const t = setTimeout(async () => { const root = frame.current; if (!root) return; const fix = [];
      for (const c of d.cards) if (c.type === 'sticker' && c.visible) { const at = (!c.content?.at?.card && pinStray(c, d.profile.theme, root)) || rehome(c, d.profile.theme, root); if (at) fix.push([c, withModel(c, d.profile.theme, at)]); }
      if (!fix.length) return;
      const res = await Promise.allSettled(fix.map(([c, p]) => cardsApi.updateCard(c.id, p)));
      const ok = new Map(fix.filter((_, i) => res[i].status === 'fulfilled').map(([c, p]) => [c.id, p]));
      if (ok.size) setD((x) => ({ ...x, cards: x.cards.map((c) => (ok.has(c.id) ? { ...c, ...ok.get(c.id) } : c)) })); }, 1500);
    return () => clearTimeout(t);
  }, [d]);   // eslint-disable-line react-hooks/exhaustive-deps
  // ── phone stickers (free position) ──────────────────────────────────────
  // A sticker saved by the old ANCHORED model (0054–0063: pinned to a card or an edge, in that
  // anchor's units) is measured here, once, where that model draws it today, and turned into the free
  // model: x / y the centre in % of the phone page, w the width in %, plus its own rot and z. Nothing
  // is lost and nothing moves on screen — the same pixels, a new shape. The converted layout is then
  // handed to whoever owns the draft (this page on a phone-sized screen, the customizer in a preview),
  // so the next save writes the free model. See docs/PHONE_PROFILE.md and 0064_free_stickers.sql.
  const [phoneLegacy, setPhoneLegacy] = useState({});   // { [cardId]: { x, y, w, rot, z } } measured this session
  const legacySent = useRef(new Set());                 // ids already handed to the draft (once per mount, not once per render)
  const legacyAt = (c, pl, th, root, page) => {   // where the anchored model draws it, as a free layout
    const m = stickerModel(c, th);
    if (pl) {
      if (pl.pin) { m.card = pl.pin.card; m.v = pl.pin.v === 'b' ? 'b' : 't'; }
      if (typeof pl.y === 'number') m.y = pl.y;
      if (typeof pl.x === 'number') m.x = pl.x;
      if (typeof pl.scale === 'number') { m.w *= pl.scale; m.h *= pl.scale; }
    }
    const host = m.card === 'frame' ? root : (m.card ? root.querySelector(`[data-cid="${CSS.escape(m.card)}"]`) : null) || root.querySelector('.cards');
    const unit = (host && units[m.card]) || (host ? host.clientWidth / 1000 : 0);
    if (!host || !(unit > 0)) return null;
    const r = host.getBoundingClientRect();
    const left = r.left + host.clientLeft + m.x * unit;
    const top = m.v === 'b' ? r.top + host.clientTop + host.clientHeight - m.y * unit - m.h * unit : r.top + host.clientTop + m.y * unit;
    const wpx = m.w * unit, hpx = m.h * unit;
    return {
      x: Math.round(clampPct(clientToPct(left + wpx / 2, page.left, page.w)) * 100) / 100,
      y: Math.round(clampPct(clientToPct(top + hpx / 2, page.top, page.h)) * 100) / 100,
      w: Math.round(((wpx * 100) / page.w) * 100) / 100,
      rot: Number(c.rotation) || 0, z: Number(c.z) || 0,
    };
  };
  useEffect(() => {
    if (!phoneView) { setPhoneLegacy((cur) => (Object.keys(cur).length ? {} : cur)); return undefined; }
    let t = 0;
    const read = () => {
      const root = frame.current; if (!root || !shown) return;
      const r = root.getBoundingClientRect();
      const page = { left: r.left + root.clientLeft, top: r.top + root.clientTop, w: root.clientWidth, h: root.clientHeight };
      if (!(page.w > 0) || !(page.h > 0)) return;
      const out = {}, send = new Map();
      for (const c of shown) {
        if (c.type !== 'sticker' || !c.visible) continue;
        const pl = phoneDraft?.cards?.[c.id] ?? c.phone_layout;
        if (isFreeStickerLayout(pl)) continue;   // already the free model: nothing to convert
        const at = legacyAt(c, pl, theme, root, page);
        if (!at) continue;
        if (typeof pl?.visible === 'boolean') at.visible = pl.visible;   // the phone-only hide survives the conversion
        out[c.id] = at;
        if ((draft || phoneDraft) && !legacySent.current.has(c.id)) send.set(c.id, at);
      }
      setPhoneLegacy((cur) => (JSON.stringify(cur) === JSON.stringify(out) ? cur : out));
      if (!send.size) return;
      for (const id of send.keys()) legacySent.current.add(id);
      if (draft) setDraft((x) => ({ ...x, cards: x.cards.map((c) => (send.has(c.id) ? { ...c, phone_layout: send.get(c.id) } : c)) }));
      else if (window.parent !== window) for (const [id, at] of send) window.parent.postMessage({ type: 'fiiyou:phone-sticker', id, phone_layout: at }, window.location.origin);
    };
    t = setTimeout(read, 0);   // after the browser has laid the page out
    return () => clearTimeout(t);
  }, [phoneView, shown, phoneDraft, theme, units, !!draft, !!phoneDraft]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!previewDoc && autoEdit && d && d.relationship.status === 'self' && !draft) { setCollapsed(false); setDraft(pendingRemix ? remixDraft(d, pendingRemix) : makeDraft(d)); pendingRemix = null; navigate(`/${meName.toLowerCase()}`, { replace: true }); } }, [d, autoEdit, previewDoc]);   // "Edit my profile" on Home opens the editor straight away
  if (missing) return <div className="plain view"><p className="empty">This profile does not exist, or it is not available to you.</p></div>;
  if (!d) return loadErr ? <ErrorState error={loadErr} onRetry={() => { setLoadErr(null); return load(); }} title="Could not load this profile" /> : <Boot />;
  const { profile, relationship: rel } = d; const own = rel.status === 'self';
  // The owner's saved layout is the default; a visitor's explicit per-device choice overrides it. On
  // the owner's own page the saved layout always wins, so the owner sees exactly what visitors see.
  const preset = phonePreset.preset && !own ? phonePreset.preset : ownerLayout;
  const remix = async () => { if (own || previewDoc) return;
    if (!(await ask({ title: 'Remix this profile?', message: `Your editor will open with ${name}'s theme and layout applied. Nothing changes until you press Save changes. Your bio, links, handle and avatar stay yours.`, confirmLabel: 'Remix' }))) return;
    pendingRemix = { theme: profile.theme, css: profile.custom_css || [], phone: profile.phone_theme || {} };
    go('profile', meName, null, true); };
  const startEdit = () => { if (previewDoc) return; setCollapsed(false); setDraft(makeDraft(d)); };   // a preview page never opens the editor
  const patch = (id, p) => setDraft((x) => ({ ...x, cards: x.cards.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const patchSticker = (id, p) => setDraft((x) => ({ ...x, cards: x.cards.map((c) => (c.id === id ? { ...c, ...withModel(c, x.theme, p) } : c)) }));
  const act = (fn, msg) => fn().then(() => { notify(msg); load(); }).catch((e) => notify(e.message, 'err'));
  const friendBtn = { none: ['Add friend', () => friends.sendRequest(profile.id), 'Request sent'], pending_sent: ['Cancel request', () => friends.removeFriend(profile.id), 'Request cancelled'],
    pending_received: ['Accept request', () => friends.acceptRequest(rel.id), 'You are now friends'], friends: ['Friends', () => friends.removeFriend(profile.id), 'Friend removed'] }[rel.status];
  const name = draft?.fields.display_name ?? profile.display_name; const headline = draft?.fields.headline ?? profile.headline;
  const items = d.photos.map((p) => ({ id: p.id, src: img[p.path], caption: p.caption, likes: p.like_count, liked: p.liked }));
  const likeCount = d.profileLikes?.count || 0; const liked = !!d.profileLikes?.liked;
  const likeProfile = async () => {
    if (own || likeBusy.current) return;             // no double-taps while a request is in flight
    const before = d.profileLikes; const on = !liked;
    likeBusy.current = true;
    setD((x) => ({ ...x, profileLikes: { liked: on, count: Math.max(0, likeCount + (on ? 1 : -1)) } }));   // optimistic
    clearTimeout(popTimer.current); setLikePop(false);   // restart the press + count animation even on a fast second tap
    popTimer.current = setTimeout(() => { setLikePop(true); popTimer.current = setTimeout(() => setLikePop(false), 500); }, 0);
    try { await profiles.setProfileLike(profile.id, on); }
    catch (e) { setD((x) => ({ ...x, profileLikes: before })); notify(e?.message === 'rate_limit' ? 'Slow down a little.' : 'Could not like this profile.', 'err'); }
    finally { likeBusy.current = false; }
  };
  // Stickers on the DESKTOP page are drawn inside the card (or avatar) they are pinned to. On the
  // PHONE page they are free: one layer over the page, each at its own % position (see PhoneSticker).
  const phoneLayout = (c) => {
    if (!phoneView) return null;
    const base = phoneDraft?.cards?.[c.id] ?? c.phone_layout;
    const over = phoneDrag[c.id];   // the position that was just dropped, drawn until the draft comes back
    const measured = c.type === 'sticker' ? phoneLegacy[c.id] : null;   // an old anchored layout, measured on this page
    const pl = { ...(measured || {}), ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}), ...(over || {}) };
    return Object.keys(pl).length ? pl : null;
  };
  // A phone sticker's free layout, ready to draw — or null while an old anchored one has not been measured yet.
  const phoneAt = (c) => {
    const pl = phoneLayout(c);
    if (!isFreeStickerLayout(pl) && !phoneLegacy[c.id]) return null;   // an old / empty layout, not measured yet
    return phoneStickerLayout(pl, c);
  };
  // Every phone change comes through here. This page owns the draft when it is edited on a phone-sized
  // screen; inside the customizer's preview it reports the layout instead, and the customizer (which
  // owns the draft) writes it. Either way the free model is written whole, so nothing old is kept.
  const phoneStickerDrop = (id, change) => {
    const card = shown.find((x) => x.id === id);
    if (!card || card.type !== 'sticker') return;
    const pl = phoneLayout(card) || {};
    const full = { ...phoneStickerLayout(pl, card), ...change };
    if (typeof pl.visible === 'boolean') full.visible = pl.visible;   // the phone-only hide survives a move
    const layout = cleanPhoneLayout(card, full);
    setPhoneDrag((cur) => ({ ...cur, [id]: layout }));   // drawn at once, without waiting for a round trip
    if (draft) { setDraft((x) => ({ ...x, cards: x.cards.map((c) => (c.id === id ? { ...c, phone_layout: layout } : c)) })); return; }
    if (window.parent !== window) window.parent.postMessage({ type: 'fiiyou:phone-sticker', id, phone_layout: layout }, window.location.origin);
  };
  const flowShown = shown.filter((c) => { if (c.type === 'music' || c.type === 'sticker') return false; const pl = phoneLayout(c); return pl && typeof pl.visible === 'boolean' ? pl.visible : c.visible; });
  const flowIds = new Set(flowShown.map((c) => c.id));
  // The order the phone draws them in. 'Media' pulls the gallery, then the top friends, to the front; the
  // other two keep the saved phone order. Only the drawn list changes — no card is rewritten.
  const flowOrdered = phoneView
    ? (() => { const by = new Map(flowShown.map((c) => [c.id, c])); return orderFlow(flowShown.map((c) => ({ id: c.id, type: c.type, order: phoneLayout(c)?.order })), preset).map((id) => by.get(id)).filter(Boolean); })()
    : flowShown;
  const stickerList = shown.filter((c) => c.type === 'sticker' && c.visible).map((c) => ({ c, m: stickerModel(c, theme) }));
  const hasPlayer = !!music.url;
  const rendered = new Set([...flowIds, 'avatar', 'nameplate', 'actions', 'frame', ...(hasPlayer ? ['player'] : [])]);   // anchors that exist on the page; stickers pinned to anything else sit at the top of the cards column
  const stickersOn = (cardId) => {
    if (phoneView) return null;   // the phone page draws every sticker in one free layer: phoneStickers, below
    return stickerList.filter(({ m }) => (cardId ? m.card === cardId : !rendered.has(m.card))).map(({ c, m }) => (
      <Sticker key={c.id} c={c} m={m} unit={units[m.card] || colW / 1000} edge={(m.x + m.w / 2 < 0) || (m.x + m.w / 2 > (spans[m.card] ?? 1000))} getRoot={() => frame.current} src={img[c.content.images?.[0]]} edit={!!draft} selected={sel === c.id} onSelect={setSel} onLoad={() => bump((n) => n + 1)} onChange={(p) => patchSticker(c.id, p)} />));
  };
  // The phone page's stickers: free position, own width, rotation and stacking order, all from the free model.
  const phoneStickers = phoneView ? shown.filter((c) => c.type === 'sticker' && c.visible).map((c) => {
    const pl = phoneLayout(c);
    if (pl && typeof pl.visible === 'boolean' && !pl.visible) return null;   // hidden on phone only
    const at = phoneAt(c);
    if (!at) return null;   // an old anchored layout, not measured yet: drawn one frame later, never at a made-up spot
    return <PhoneSticker key={c.id} c={c} at={at} page={frame} src={img[c.content.images?.[0]]} edit={!!draft || phoneEdit} selected={sel === c.id} onSelect={setSel} onDrop={phoneStickerDrop} onLoad={() => bump((n) => n + 1)} />;
  }).filter(Boolean) : null;
  const openShare = async () => { if (sharing) return; setSharing(true);
    try {
      const flowCards = shown.filter((c) => c.visible && c.type !== 'music' && c.type !== 'sticker');
      const stickers = shown.filter((c) => c.type === 'sticker' && c.visible).map((c) => { const m = stickerModel(c, theme); return { src: img[c.content.images?.[0]], card: m.card, v: m.v, x: m.x, y: m.y, w: m.w, h: m.h, rotation: c.rotation || 0, z: c.z || 0 }; });
      const gb = await wall.listWall(profile.id).catch(() => []);          // always loaded: the "Left on my wall" card needs it even if the guestbook card is hidden
      setShareData({
        slug: profile.username, shareOther: !own,
        profile: { username: profile.username, display_name: name, headline, locality: profile.locality?.name, verified: !!profile.is_official, friends: d.friendCount, views: d.views },
        theme, fontFamily, customCss: profile.custom_css || [], avatarSrc: img[profile.avatar_path], bgSrc: img[theme.bg_image],   // customCss = the saved Fine-tune rules, drawn on every share image
        music: (music.title || music.artist) ? { title: music.title, artist: music.artist, coverSrc: img[music.cover] } : null,
        cards: flowCards.map(({ id, type, title, content }) => ({ id, type, title, content })),
        photos: d.photos.map((p) => ({ src: img[p.path] })),
        topFriends: d.topFriends.map((f) => ({ name: f.display_name, username: f.username, src: img[f.avatar_path] })),
        guestbook: gb.slice(0, 10).map((r) => ({ name: r.author.display_name, username: r.author.username, body: r.body })),
        stickers });
    } catch (e) { notify('Could not open sharing', 'err'); } finally { setSharing(false); } };
  const likePhoto = async (it) => { const on = !it.liked; const upd = (liked, n) => setD((x) => ({ ...x, photos: x.photos.map((p) => (p.id === it.id ? { ...p, liked, like_count: p.like_count + n } : p)) }));
    upd(on, on ? 1 : -1); try { await social.setPhotoLike(it.id, on); } catch (e) { upd(!on, on ? -1 : 1); notify(e.message, 'err'); } };
  // Phone theme: only bg_image and font_size may differ (the accent is shared). {} falls back to the desktop theme.
  const phoneBg = phoneTheme?.bg_image ? img[phoneTheme.bg_image] : img[theme.bg_image];
  const effTheme = phoneTheme?.font_size ? { ...theme, font_size: phoneTheme.font_size } : theme;
  // Phone card geometry: w/h -> width/height in units (capped so a card never overflows the column width).
  // The ORDER is not set here: the drawn list is already sorted (see flowOrdered), so a phone preset can
  // reorder the same cards without rewriting any saved phone_layout.
  const phoneCard = (c) => {
    const pl = phoneLayout(c); if (!pl) return {};
    const style = {};
    if (pl.w != null) style.width = `min(100%, ${Math.round((colW * pl.w) / 1000)}px)`;
    if (pl.h != null) style.minHeight = `${Math.round((colW * pl.h) / 1000)}px`;
    const has = Object.keys(style).length > 0;
    return { cls: has ? 'ph-card' : '', style: has ? style : undefined };
  };
  // Avatar, name plate, headline and player, in one place so they can be a plain sidebar stack on a
  // desktop and one pinned band on a phone (`.sidehead`, see phoneProfile.css).
  const headParts = (<>
    <div className="avatar" ref={avRef} data-cid="avatar">{img[profile.avatar_path] ? <img src={img[profile.avatar_path]} alt="" /> : <i />}{stickersOn('avatar')}</div>
    <div className="nameplate" data-cid="nameplate"><h1>{name}{profile.is_official && <Verified />}</h1><ProfileBadges badges={d.badges || []} /><small>@{profile.username}{profile.locality ? ` · ${profile.locality.name}` : ''}</small>
      <div className="pstats"><small className="views">{d.friendCount} friend{d.friendCount === 1 ? '' : 's'} · {d.views} view{d.views === 1 ? '' : 's'}</small>
        {(!own || likeCount > 0) && <button type="button" className={`plike-stat${liked ? ' on' : ''}${likePop ? ' pop' : ''}`} aria-label={own ? 'See who liked your profile' : liked ? 'Unlike this profile' : 'Like this profile'} aria-pressed={own ? undefined : liked} title={own ? 'See who liked your profile' : liked ? 'Unlike this profile' : 'Like this profile'} onClick={own ? () => setProfileLikers(true) : likeProfile}><Heart size={13} weight={liked ? 'fill' : 'bold'} aria-hidden="true" /><b>{likeCount}</b><span>{own ? (likeCount === 1 ? 'like' : 'likes') : (liked ? 'liked' : 'like')}</span></button>}
        {!own && !draft && <button type="button" className="plike-stat remix" title="Remix: try this profile's look on yours" aria-label="Remix this profile's look" onClick={remix}><MagicWand size={13} weight="bold" aria-hidden="true" /><span>Remix</span></button>}</div>{headline && theme.layout === 'single' && <p className="headline in">{headline}</p>}{stickersOn('nameplate')}</div>
    {headline && theme.layout !== 'single' && <p className="headline">{headline}</p>}
    {music.url && <Player key={music.url} src={music.url} title={music.title} artist={music.artist} cover={img[phoneCover]} cid="player">{stickersOn('player')}</Player>}
  </>);

  return (
    <>
    {own && !draft && !previewDoc && <DraftRestoreBar userId={profile.id} buildFresh={() => makeDraft(d)} onRestore={(x) => { setCollapsed(false); setDraft(x); }} />}
    <div ref={pageRef} className={`page view${draft ? ' editing' : ''}${draft && collapsed ? ' collapsed' : ''}${phoneView ? ' phoneview' : ''}`} data-preset={phoneView ? preset : undefined} style={{ ...themeStyle(effTheme, phoneBg, fontFamily), '--u-cards': `${colW / 1000}px`, '--u-avatar': `${avW / 1000}px` }} onPointerDown={() => draft && setSel(null)}>
      <style>{toCss(draft ? draft.css : profile.custom_css)}</style>
      <div className="dim" />
      <main className="frame" ref={frame} data-cid="frame" data-layout={theme.layout || 'side-left'}>
        <aside className="side">
          {phoneView ? <div className="sidehead">{headParts}{!own && <PhonePresetPicker value={preset} onChange={choosePreset} notice={phonePreset.error} />}</div> : headParts}
          {own ? (!draft ? <div className="acw own" data-cid="actions"><button className="primary wide" onClick={startEdit}><PencilSimple size={18} weight="bold" aria-hidden="true" />Customize profile</button><button className="ghost wide" aria-busy={sharing || undefined} onClick={() => !sharing && openShare()}><ShareNetwork size={18} weight="bold" aria-hidden="true" />Share profile</button><button className="ghost wide" onClick={() => go('content')}><ListChecks size={18} weight="bold" aria-hidden="true" />Your posts</button>{stickersOn('actions')}</div>
            : <div className="acw" data-cid="actions"><div className="actions preview" aria-hidden="true"><div className="arow"><button className="primary" tabIndex={-1} disabled>Message</button><button className="ghost" tabIndex={-1} disabled>Friends</button></div>
              <div className="safe"><span>Report</span><span>·</span><span>Block</span></div></div>{stickersOn('actions')}</div>) : <div className="acw" data-cid="actions"><div className="actions">
            {rel.status === 'friends' ? <div className="arow">
              <button className="primary" onClick={() => go('messages', null, profile.id)}>Message</button>
              <button className="ghost" title="Click to remove this friend" onClick={async () => (await ask({ title: 'Remove this friend?', message: `${name} will be removed from your friends.`, confirmLabel: 'Remove', danger: true })) && act(friendBtn[1], friendBtn[2])}><Check size={16} weight="bold" aria-hidden="true" />{friendBtn[0]}</button></div>
              : friendBtn && <button className="primary wide" onClick={() => act(friendBtn[1], friendBtn[2])}>{friendBtn[0]}</button>}
            {staffRole === 'admin' && <button className="ghost wide" aria-busy={sharing || undefined} onClick={() => !sharing && openShare()}><ShareNetwork size={18} weight="bold" aria-hidden="true" />Share profile</button>}
            <div className="safe">
              <button className="link" onClick={() => setRep(true)}>Report</button><span aria-hidden="true">·</span>
              <button className="link" onClick={async () => (await ask({ title: 'Block this person?', message: `${name} will no longer be able to interact with you.`, confirmLabel: 'Block', danger: true })) && safety.blockUser(profile.id).then(() => go('people')).catch((e) => notify(e.message || 'Could not block', 'err'))}>Block</button></div></div>{stickersOn('actions')}</div>}
        </aside>
        <div className="divider" />
        <div className="cards" ref={cardsRef}>{flowOrdered.map((c) => { const ph = phoneCard(c); return <CardView key={c.id} c={c} d={d} img={img} go={go} openPhoto={setLb} own={own} meName={meName} notify={notify} phClass={ph.cls} phStyle={ph.style}>{stickersOn(c.id)}</CardView>; })}
          {profile.github_repo && <div className="cw"><GithubActivity repo={profile.github_repo} /></div>}
          {stickersOn(null)}</div>
      {stickersOn('frame')}
      {phoneView && <div className="ph-stickers">{phoneStickers}</div>}
      </main>
    </div>
    {draft && !previewDoc && <Suspense fallback={null}><Customizer draft={draft} setDraft={setDraft} onClose={() => { clearDraft(profile.id); setDraft(null); }} reload={async () => { await load(); refreshMe(); }} sel={sel} setSel={setSel} notify={notify} photos={d.photos} img={img} collapsed={collapsed} setCollapsed={setCollapsed} /></Suspense>}
    {rep && <ReportModal target={{ type: 'profile', id: profile.id }} onClose={() => setRep(false)} notify={notify} />}
    {shareData && <Suspense fallback={null}><ShareSheet data={shareData} onClose={() => setShareData(null)} /></Suspense>}
    {lb != null && <Lightbox items={items} index={lb} onClose={() => setLb(null)} onIndex={setLb} onLike={own ? undefined : likePhoto} onLikers={own ? (it) => setLikers(it) : undefined} />}
    {likers && <LikersModal load={() => social.listPhotoLikers(likers.id)} go={go} onClose={() => setLikers(null)} />}
    {profileLikers && <LikersModal load={() => profiles.listProfileLikers(profile.id)} go={go} onClose={() => setProfileLikers(false)} />}
    </>
  );
}

/** URL path -> which view to show.
 *  /  home | /map | /people | /admin | /chat | /chat/<peerId> | /post/<postId> | /settings | /settings/content | /settings/tuner
 *  /<username>  profile (yours or anyone's) | /<username>/edit  your profile with the editor open
 *  /me, /me/edit and /u/<username> are old links: they are accepted and rewritten to /<username>. */
function toRoute(path) {
  const r = parseRoute(path); const first = (r.rest || [])[0];
  const dec = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
  switch (r.page) {
    case 'map': case 'people': case 'admin': return { v: r.page };
    case 'notifications': return { v: r.page };
    case 'settings': return first === 'content' ? { v: 'content' } : first === 'tuner' || first === 'diy' ? { v: 'settings', tab: 'tuner' } : { v: 'settings' };   // /settings/tuner = Settings on the Feed Tuner tab (/settings/diy, the old address, still lands there)
    case 'search': return { v: 'search', q: new URLSearchParams(location.search).get('q') || '' };
    case 'tag': return { v: 'search', tag: first ? dec(first).toLowerCase().replace(/[^\p{L}\p{N}_]/gu, '').slice(0, 32) : '' };
    case 'chat': return { v: 'messages', peer: first };
    case 'post': return first ? { v: 'post', id: dec(first) } : { v: 'home' };
    case 'me': return { v: 'profile', legacyMe: true, edit: first === 'edit' };
    case 'u': return first ? { v: 'profile', username: dec(first).toLowerCase() } : { v: 'home' };
    case 'profile': return { v: 'profile', username: r.username.replace(/^@/, '').toLowerCase(), edit: first === 'edit' };   // /@dalin works like /dalin
    default: return { v: 'home' };
  }
}

export default function App() {
  const [session, setSession] = useState(undefined); const [me, setMe] = useState(null); const path = usePath(); const route = useMemo(() => toRoute(path), [path]);
  const [staffRole, setStaffRole] = useState(null); const [recovery, setRecovery] = useState(false);
  const [pending, setPending] = useState(() => getConfirmLink()); const [linkNotice] = useState(() => takeLinkError());   // what an email link left in the address (see lib/authLink.js)
  const [menu, setMenu] = useState(false); const { n: nCount, setN: setNCount, tick: nTick } = useNotifCount(me?.id); const [toast, setToast] = useState(null); const [paused, setPaused] = useState(false); const [unread, setUnread] = useState(0);
  const refreshMe = useCallback(() => profiles.getMyProfile().then(setMe).catch(() => {}), []);
  const [meErr, setMeErr] = useState(null); const [inviteOpen, setInviteOpen] = useState(false);
  const loadMe = useCallback(() => {
    setMeErr(null);
    return profiles.getMyProfile()
      .then((p) => { if (p) setMe(p); else auth.signOut().catch(() => {}); })   // stale session (user deleted/banned): drop it, onAuthChange then shows the sign-in screen
      .catch(setMeErr);
  }, []);
  const myImg = useImages([me?.avatar_path]);
  const refreshUnread = useCallback(() => social.unreadCount().then(setUnread).catch(() => {}), []);
  useEffect(() => {
    auth.getSession().then(setSession).catch(() => setSession(null));
    return auth.onAuthChange((sess, ev) => {
      // Keeps the last 30 auth events in localStorage so an unexpected logout leaves evidence (read: localStorage.getItem('auth_log')).
      try {
        const log = JSON.parse(localStorage.getItem('auth_log') || '[]');
        log.push({ t: new Date().toISOString(), ev, has: !!sess });
        localStorage.setItem('auth_log', JSON.stringify(log.slice(-30)));
      } catch {}
      setSession((cur) => (ev !== 'USER_UPDATED' && cur?.user?.id && cur.user.id === sess?.user?.id ? cur : sess));   // same person: keep the same object, so nothing reloads on tab refocus / token refresh
      if (ev === 'PASSWORD_RECOVERY') setRecovery(true);
    });
  }, []);
  useEffect(() => { registerSW(); return listenForOpen((to) => navigate(to)); }, []);
  useEffect(() => { if (me?.id) syncPush(); }, [me?.id]);   // keep this device's push address on the server in step with who is signed in
  // scheduled posts: publish the ones that are due when the app opens and then every minute (a database job does it too when pg_cron is available)
  useEffect(() => {
    if (!me?.id) return undefined;
    const tick = () => posts.publishDue().then((n) => { if (n > 0) window.dispatchEvent(new Event('fiiyou:published')); }).catch(() => {});
    tick(); return visiblePoll(tick, 300000);   // was every 60 s even in a hidden tab
  }, [me?.id]);   // service worker: installable app + push notifications
  useEffect(() => { const t = { home: 'Home', profile: route.username ? `@${route.username}` : 'Me', map: 'Map', messages: 'Chat', people: 'People', admin: 'Admin', post: 'Post', search: 'Search', tag: 'Tag', notifications: 'Notifications', settings: 'Settings' }[route.v]; const b = unread + nCount; document.title = `${b > 0 ? `(${b > 99 ? '99+' : b}) ` : ''}fiiyou · ${t}`; }, [route, unread, nCount]);
  useEffect(() => { if (route.legacyMe && me) navigate(`/${me.username.toLowerCase()}${route.edit ? '/edit' : ''}`, { replace: true }); }, [route.legacyMe, route.edit, me?.username]);   // old /me -> /<username>
  useEffect(() => { if (session && isConfirmed(session)) loadMe(); else { setMe(null); setMeErr(null); } }, [session, loadMe]);
  useEffect(() => { if (session && !isConfirmed(session)) auth.signOut().catch(() => {}); }, [session]);
  useEffect(() => { if (me?.id) refreshRestrictions(); else clearRestrictions(); }, [me?.id]);   // what this person may not do right now (0061); forgotten on sign-out
  useEffect(() => {   // someone who is already a member opened an invite link: take them to the person who sent it
    if (!me || me.onboarded_at === null) return; const u = getInvite(); if (!u) return; clearInvite(); if (u !== me.username.toLowerCase()) navigate(`/${u}`);
  }, [me?.id, me?.onboarded_at]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!me) return undefined; const soon = debounce(refreshUnread, 800); refreshUnread(); const stop = visiblePoll(refreshUnread, 300000); const off = social.onMessage(me.id, soon); return () => { stop(); soon.cancel(); off(); }; }, [me?.id]);
  useEffect(() => { if (me?.id) adminApi.role().then(setStaffRole).catch(() => setStaffRole(null)); else setStaffRole(null); }, [me?.id]);   // display only: the database re-checks every admin call
  useEffect(() => {   // at most once a day: it lists three storage folders and reads every post of mine
    if (!me?.id) return;
    try { const k = `fy:sweep:${me.id}`; if (Date.now() - Number(localStorage.getItem(k) || 0) < 864e5) return; localStorage.setItem(k, String(Date.now())); } catch { /* storage blocked: sweep as before */ }
    media.sweepOrphans().catch(() => {});
  }, [me?.id]);   // clears files nothing references any more
  useEffect(() => { applyAppTheme(me?.theme); }, [me?.theme]);   // the whole UI is coloured from the signed-in person's theme (Mono when signed out)
  useEffect(() => {   // "/" opens search from anywhere (not while typing in a field)
    if (!me?.id) return undefined;
    const key = (e) => { const t = e.target; if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || '')) return; e.preventDefault(); navigate('/search'); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [me?.id]);
  const menuRef = useRef(); const avRef = useRef(null); const panelRef = useRef(null);
  useEffect(() => { if (!menu) return undefined;   // account panel: a tap outside closes it (the dim layer closes it on click, so the tap never reaches the page behind), Escape closes it and hands focus back
    const out = (e) => { const t = e.target; if (!menuRef.current?.contains(t) && !t?.closest?.('.menuscrim')) setMenu(false); };
    const esc = (e) => { if (e.key === 'Escape') { setMenu(false); avRef.current?.focus(); } };
    addEventListener('pointerdown', out); addEventListener('keydown', esc);
    panelRef.current?.focus({ preventScroll: true });   // screen readers and keyboards land inside the panel
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); }; }, [menu]);
  useEffect(() => { setMenu(false); }, [route.v, route.username, route.peer, route.id]);   // moving to another page always closes the panel (back button, a link in a notification, a deep link)
  useEffect(() => { if (!toast || paused) return undefined; const t = setTimeout(() => setToast(null), toast.type === 'err' ? 6000 : 3200); return () => clearTimeout(t); }, [toast, paused]);   // errors stay longer; hovering a toast keeps it
  useEffect(() => {   // every time you are looking at the app, its notifications leave the phone's notification shade
    if (!me) return undefined;
    const clear = () => { if (!document.hidden) clearDeliveredNotifications(); };
    clear(); document.addEventListener('visibilitychange', clear); addEventListener('focus', clear);
    return () => { document.removeEventListener('visibilitychange', clear); removeEventListener('focus', clear); };
  }, [me?.id]);
  useEffect(() => {   // installed app: the number on the app icon (Android home screen) = unread messages + notifications
    const n = unread + nCount;
    try { if (n > 0) navigator.setAppBadge?.(n)?.catch?.(() => {}); else navigator.clearAppBadge?.()?.catch?.(() => {}); } catch { /* not supported */ }
  }, [unread, nCount]);
  const mainRef = useRef(null); const h1Ref = useRef(null);
  useEffect(() => {   // every page needs one level-one heading: a hidden one is added only when the page has none of its own
    const main = mainRef.current; if (!main) return undefined;
    const upd = () => { if (h1Ref.current) h1Ref.current.hidden = !!main.querySelector('h1:not(.pagetitle)'); };
    upd(); const mo = new MutationObserver(upd); mo.observe(main, { childList: true, subtree: true }); return () => mo.disconnect();
  }, [route.v, !!session, !!me]);   // main only exists once signed in and loaded
  if (pending) return <ConfirmLink link={pending} onDone={(reset) => { setPending(null); if (reset) setRecovery(true); navigate('/', { replace: true }); }} />;
  if (session === undefined) return <Boot />;
  if (recovery && session) return <NewPassword onDone={() => setRecovery(false)} />;
  if (!session || !isConfirmed(session)) return <Auth notice={linkNotice} />;
  if (!me) return meErr ? <div className="authwrap"><ErrorState error={meErr} onRetry={loadMe} title="Could not load your account" /></div> : <Boot />;
  const notify = (msg, type = 'ok') => setToast({ msg: type === 'err' ? friendlyError({ message: msg }) : msg, type });
  // first run after sign-up: the welcome steps (null = not done yet; undefined = the 0024 migration has not run, so nobody is sent through it).
  // A profile photo is mandatory too: anyone with no avatar_path is held here (on the photo step) until they upload one.
  if (me.onboarded_at === null || !me.avatar_path) return (<><Onboarding me={me} inviter={session.user?.user_metadata?.invited_by || getInvite()} onDone={async () => setMe(await profiles.getMyProfile())} notify={notify} />{toast && <div className={`toast ${toast.type}`} role="status">{toast.msg}</div>}</>);
  const go = (v, username, peer, edit) => {   // go('profile', username?, null, edit?) | go('messages', null, peerId) | go('post', postId)
    const mine = !username || username.toLowerCase() === me.username.toLowerCase();
    const to = v === 'profile' ? `/${encodeURIComponent((username || me.username).toLowerCase())}${mine && edit ? '/edit' : ''}`
      : v === 'messages' ? (peer ? `/chat/${peer}` : '/chat')
      : v === 'post' ? `/post/${encodeURIComponent(username)}`
      : v === 'tag' ? `/tag/${encodeURIComponent(username)}`
      : v === 'search' ? (username ? `/search?q=${encodeURIComponent(username)}` : '/search')
      : v === 'home' ? '/' : v === 'content' ? '/settings/content' : v === 'tuner' ? '/settings/tuner' : `/${v}`;   // go('tuner') = the Feed Tuner
    setMenu(false); navigate(to); };
  const top = (v) => { if (active(v) && !(v === 'profile' && route.edit)) { window.scrollTo({ top: 0, behavior: 'smooth' }); if (v === 'home') window.dispatchEvent(new Event('fiiyou:refresh')); } else go(v); };   // pressing the page you are on = back to the top (and a fresh feed on Home)
  const NAV = [['home', 'Home'], ['profile', 'Me'], ['map', 'Map'], ['messages', 'Chat'], ['people', 'People'], ...(staffRole ? [['admin', staffRole === 'admin' ? 'Admin' : 'Mod']] : [])];
  const active = (v) => (v === 'profile' ? route.v === 'profile' && (!route.username || route.username === me.username.toLowerCase()) : route.v === v);
  const PAGE = { home: 'Home', profile: 'Profile', map: 'Map', messages: 'Messages', people: 'People', search: 'Search', settings: 'Settings', content: 'Your posts', notifications: 'Notifications', post: 'Post', admin: 'Admin' };
  return (<div className="app">
    <button type="button" className="skip" onClick={() => { const m = document.getElementById('main'); m?.focus(); m?.scrollIntoView?.(); }}>Skip to content</button>
    {menu && <div className="menuscrim" onClick={() => setMenu(false)} aria-hidden="true" />}
    <nav className="nav" aria-label="Main"><button className="logo" onClick={() => top('home')}>fiiyou</button>
      <div className="navlinks">{NAV.map(([v, l]) => <button key={v} className={`nv-${v}${active(v) ? ' on' : ''}`} aria-label={l} title={l} aria-current={active(v) ? 'page' : undefined} onClick={() => top(v)}><span className="navicw"><NavIcon name={v} active={active(v)} />{v === 'messages' && unread > 0 && <em className="dotb">{unread > 99 ? '99+' : unread}</em>}</span></button>)}</div>
      <div className="navmusic" id="nav-music" />
      <div className="more" ref={menuRef}>
        <button ref={avRef} type="button" className={`avbtn${active('profile') || menu ? ' on' : ''}`} onClick={() => setMenu(!menu)} aria-haspopup="dialog" aria-expanded={menu} title="You, notifications and settings"
          aria-label={nCount > 0 ? `Account and notifications (${nCount} new)` : 'Account and notifications'}>
          <span className="navicw"><Avatar src={myImg[me.avatar_path]} size={34} name={me.display_name || me.username} />{nCount > 0 && <em className="avdot" aria-hidden="true">{nCount > 9 ? '9+' : nCount}</em>}</span>
        </button>
        {menu && <div className="menu" role="dialog" aria-label="Notifications and account" tabIndex={-1} ref={panelRef}>
          <section className="mcard mnotif" aria-labelledby="mn-h">
            <header className="mcardhead"><h2 id="mn-h">Notifications</h2></header>
            <NotificationList go={go} notify={notify} tick={nTick} onRead={setNCount} limit={4} />
          </section>
          <ProfileLink username={me.username} className="mcard mprof" onNavigate={() => setMenu(false)}>
            <Avatar src={myImg[me.avatar_path]} size={44} name={me.display_name || me.username} />
            <span className="mprofn"><b>{me.display_name || me.username}</b><small>@{me.username}</small></span>
            <CaretRight size={16} weight="bold" aria-hidden="true" />
          </ProfileLink>
          <div className="mcard mact">
            <button type="button" onClick={() => { setMenu(false); setInviteOpen(true); }}><UserPlus size={20} weight="bold" aria-hidden="true" />Invite friends</button>
            <button type="button" onClick={() => go('settings')}><GearSix size={20} weight="bold" aria-hidden="true" />Settings</button>
          </div>
          <button type="button" className="mcard mout danger" onClick={async () => { setMenu(false); await forgetDevice(); auth.signOut(); }}><SignOut size={20} weight="bold" aria-hidden="true" />Sign out</button>
        </div>}
      </div></nav>
    <main id="main" className="appmain" tabIndex={-1} ref={mainRef}>
    <h1 className="sronly pagetitle" ref={h1Ref}>{PAGE[route.v] || 'fiiyou'}</h1>
    {route.v === 'home' && <HomeView me={me} go={go} notify={notify} unread={unread} />}
    {route.v === 'map' && <Suspense fallback={<Boot />}><MapView me={me} go={go} notify={notify} /></Suspense>}
    {route.v === 'messages' && <MessagesView key="chat" me={me} peer={route.peer} go={go} notify={notify} refreshUnread={refreshUnread} />}
    {route.v === 'admin' && staffRole && <Suspense fallback={<Boot />}><AdminView go={go} notify={notify} role={staffRole} /></Suspense>}
    {route.v === 'search' && <Suspense fallback={<Boot />}><SearchView key={`${route.tag || ''}|${route.q || ''}`} me={me} go={go} notify={notify} initialQuery={route.q || ''} initialTag={route.tag || ''} /></Suspense>}
    {route.v === 'notifications' && <NotificationsView go={go} notify={notify} tick={nTick} onRead={setNCount} />}
    {route.v === 'settings' && <SettingsView me={me} notify={notify} go={go} tab={route.tab} />}
    {route.v === 'content' && <Suspense fallback={<Boot />}><ContentView me={me} go={go} notify={notify} /></Suspense>}
    {route.v === 'people' && <PeopleView me={me} go={go} notify={notify} onInvite={() => setInviteOpen(true)} />}
    {route.v === 'post' && <PostView key={route.id} id={route.id} me={me} go={go} notify={notify} />}
    {route.v === 'profile' && <ProfileView key={route.username || me.username} username={route.username || me.username} go={go} notify={notify} refreshMe={refreshMe} meName={me.username} meId={me.id} autoEdit={!!route.edit} staffRole={staffRole} />}
    </main>
    {inviteOpen && <Suspense fallback={null}><InviteModal me={me} onClose={() => setInviteOpen(false)} notify={notify} /></Suspense>}
    <FeedTunerSync userId={me.id} />   {/* keeps the account's feed choices in step across devices; draws nothing */}
    {toast && <button type="button" className={`toast ${toast.type}`} role={toast.type === 'err' ? 'alert' : 'status'} title="Dismiss" onClick={() => setToast(null)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>{toast.msg}</button>}
  </div>);
}
