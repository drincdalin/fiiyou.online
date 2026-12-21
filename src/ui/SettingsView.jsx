import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Article, LockKey, SlidersHorizontal, Trash, DeviceMobile, DownloadSimple, Snowflake } from '@phosphor-icons/react';
import { auth, safety } from '../index.js';
import { useImages, Avatar } from './shared.jsx';
import { ask, tell } from './dialog.jsx';
import { ErrorState, friendlyError } from './errors.jsx';
import PushToggle from './PushToggle.jsx';
import { useInstallState, promptInstall, installGuideText } from './install.js';
import { ChangePasswordModal } from './PasswordMeter.jsx';
import { RowsSkeleton } from './states.jsx';
import { useFeedAlgo } from './FeedTuner.jsx';
import { useXmasChoice } from './Xmas.jsx';
import { isXmas } from '../lib/season.js';
const FeedTunerBuilder = lazy(() => import('./FeedTunerBuilder.jsx'));   // the tuner is only downloaded when this tab is opened

/** People you blocked. Unblocking does not bring a friendship back (blocking removed it). */
function Blocked({ notify, go }) {
  const [rows, setRows] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(null);
  const load = useCallback(() => { setErr(null); return safety.listBlocked().then((r) => setRows(r || [])).catch((e) => { setErr(e); setRows([]); }); }, []);
  useEffect(() => { load(); }, [load]);
  const img = useImages((rows || []).map((r) => r.user?.avatar_path));
  const unblock = async (u) => {
    if (!(await ask({ title: `Unblock ${u.display_name}?`, message: 'They will be able to see your profile and interact with you again. You will not be friends again automatically.', confirmLabel: 'Unblock' }))) return;
    setBusy(u.id);
    try { await safety.unblockUser(u.id); setRows((r) => r.filter((x) => x.user.id !== u.id)); notify('Unblocked'); }
    catch (e) { notify(friendlyError(e), 'err'); }
    setBusy(null);
  };
  if (err) return <ErrorState error={err} onRetry={load} title="Could not load your blocked list" />;
  if (rows === null) return <RowsSkeleton n={2} label="Loading blocked people" />;
  if (!rows.length) return <div className="empty"><p>You have not blocked anyone.</p><small>People you block can no longer see or contact you. Block someone from their profile.</small></div>;
  return (<>{rows.map(({ user: u }) => (<div className="row" key={u.id}><Avatar src={img[u.avatar_path]} size={44} />
    <span className="link" style={{ textAlign: 'left' }}>{u.display_name}<small>@{u.username}</small></span>
    <button type="button" className="ghost sm" aria-busy={busy === u.id || undefined} onClick={() => busy !== u.id && unblock(u)}>Unblock</button></div>))}</>);
}

/** Install fiiyou as an app. Browsers that allow it (Chrome, Edge, Brave, Opera, Vivaldi, Samsung Internet) install with one click.
 *  Safari and a few others do not let a website install itself, so the same button opens a short card with the exact steps. */
function InstallRow({ notify }) {
  const st = useInstallState(); const [busy, setBusy] = useState(false);
  const install = async () => {
    if (st === 'ready') {
      setBusy(true); const r = await promptInstall(); setBusy(false);
      if (r === 'accepted') notify('Installing fiiyou…');
      else if (r === 'unavailable') tell(installGuideText('manual'));
      return;   // 'dismissed': they said no, nothing more to say
    }
    tell(installGuideText(st));
  };
  const text = st === 'installed' ? 'You are using fiiyou as an installed app.' : 'Give fiiyou its own window and an icon on your home screen or desktop. It opens faster and feels like any other app.';
  return (<div className="srow"><span className="sico"><DeviceMobile size={20} weight="bold" aria-hidden="true" /></span><div><b>Install the app</b><small>{text}</small></div>
    {st !== 'installed' && <button type="button" className="primary sm" aria-busy={busy || undefined} onClick={() => !busy && install()}><DownloadSimple size={16} weight="bold" aria-hidden="true" />Install</button>}</div>);
}

/** /settings: this device and this account, split into the same pill tabs the rest of the app uses. /settings/tuner opens on the Feed Tuner tab (routeTab). */
export default function SettingsView({ me, notify, go, tab: routeTab }) {
  const [tab, setTab] = useState(routeTab || 'account'); const [pw, setPw] = useState(false); const tuner = useFeedAlgo(me?.id); const [xmas, setXmas] = useXmasChoice();
  useEffect(() => { setTab((t) => routeTab || (t === 'tuner' ? 'account' : t)); }, [routeTab]);   // Back / Forward and links follow the address
  const open = (k) => { setTab(k); if (k === 'tuner') go('tuner'); else if (routeTab === 'tuner') go('settings'); };   // the Feed Tuner tab has its own address, so it can be linked to and survives a refresh
  const del = async () => {
    if (!(await ask({ title: 'Delete your account?', message: 'Your account and everything in it will be deleted. This cannot be undone.', confirmLabel: 'Delete account', danger: true }))) return;
    try { await auth.deleteAccount(); } catch (e) { notify(friendlyError(e, 'Could not delete the account. Nothing was lost, try again.'), 'err'); }
  };
  return (<div className="plain view settings"><h2>Settings</h2>
    <div className="tabs" role="tablist" aria-label="Settings">
      {[['account', 'Account'], ['tuner', 'Feed Tuner'], ['notifications', 'Notifications'], ['blocked', 'Blocked']].map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => open(k)}>{l}</button>)}</div>
    {tab === 'account' && <>
      <div className="panel sgroup"><div className="srow"><span className="sico"><SlidersHorizontal size={20} weight="bold" aria-hidden="true" /></span><div><b>Feed Tuner</b><small>{tuner.algo.chrono ? 'Your feed is newest first, with no algorithm. Turn the tuner back on any time.' : tuner.hasChosen ? `Your feed follows ${tuner.name}. Change what rises to the top, add topics, mute words.` : 'Tune your feed: choose what matters to you and sort your posts your way.'}</small></div><button type="button" className={tuner.hasChosen ? 'ghost sm' : 'primary sm'} onClick={() => open('tuner')}>{tuner.hasChosen ? 'Edit' : 'Set up'}</button></div></div>
      <div className="panel sgroup"><div className="srow"><span className="sico"><Article size={20} weight="bold" aria-hidden="true" /></span><div><b>Your posts</b><small>Find, open or delete everything you have posted, and see what is scheduled.</small></div><button type="button" className="ghost sm" onClick={() => go('content')}>Open</button></div></div>
      {isXmas() && <div className="panel sgroup"><div className="srow"><span className="sico"><Snowflake size={20} weight="bold" aria-hidden="true" /></span><div><b>Christmas decorations</b><small>Lights, snow and Santa hats on this device, until 6 January.</small></div><button type="button" className={xmas ? 'ghost sm' : 'primary sm'} onClick={() => setXmas(!xmas)}>{xmas ? 'Turn off' : 'Turn on'}</button></div></div>}
      <div className="panel sgroup"><InstallRow notify={notify} /></div>
      <div className="panel sgroup"><div className="srow"><span className="sico"><LockKey size={20} weight="bold" aria-hidden="true" /></span><div><b>Password</b><small>Choose a new password for signing in.</small></div><button type="button" className="ghost sm" onClick={() => setPw(true)}>Change</button></div></div>
      <div className="panel sgroup sdanger"><div className="srow"><span className="sico"><Trash size={20} weight="bold" aria-hidden="true" /></span><div><b>Delete account</b><small>Removes your profile, posts, photos and messages for good.</small></div><button type="button" className="ghost sm danger" onClick={del}>Delete</button></div></div></>}
    {tab === 'tuner' && <Suspense fallback={<RowsSkeleton n={3} label="Loading Feed Tuner" />}><FeedTunerBuilder me={me} notify={notify} go={go} /></Suspense>}
    {tab === 'notifications' && <div className="panel sgroup"><PushToggle notify={notify} /></div>}
    {tab === 'blocked' && <Blocked notify={notify} go={go} />}
    {pw && <ChangePasswordModal onClose={() => setPw(false)} notify={notify} />}
  </div>);
}
