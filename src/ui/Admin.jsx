import { useEffect, useState } from 'react';
import { admin } from '../index.js';
import { useImages, Avatar, ago } from './shared.jsx';
import { DeletePlaceModal, DeleteContentModal, AccountActionModal, RestrictModal } from './ModerationModals.jsx';
import { SCOPES } from '../lib/restrictions.js';
import { Flag, UsersThree, HardDrives, ClipboardText, EnvelopeSimple, Prohibit } from '@phosphor-icons/react';
import { PageLoading } from './states.jsx';

const TAB_ICONS = { reports: Flag, restrictions: Prohibit, users: UsersThree, emails: EnvelopeSimple, storage: HardDrives, log: ClipboardText };

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

function Reports({ go, notify, refresh, role }) {
  const [status, setStatus] = useState('open'); const [rows, setRows] = useState(null); const [dp, setDp] = useState(null); const [dc, setDc] = useState(null); const [da, setDa] = useState(null); const [rs, setRs] = useState(null);
  const load = () => admin.reports(status).then(setRows).catch((e) => { notify(e.message, 'err'); setRows([]); }); useEffect(() => { setRows(null); load(); }, [status]);
  const img = useImages((rows || []).flatMap((r) => [r.preview?.image_path, r.preview?.avatar_path]));
  const run = async (fn, msg) => { try { await fn(); notify(msg); await load(); refresh(); } catch (e) { notify(e.message || 'Failed', 'err'); } };
  return (<>
    <div className="tabs">{['open', 'reviewed', 'dismissed'].map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === 'open' ? 'pending' : s === 'reviewed' ? 'resolved' : s}</button>)}</div>
    {!rows ? <PageLoading /> : !rows.length ? <p className="empty">Nothing here.</p> : rows.map((r) => { const p = r.preview; return (
      <article className="panel arep" key={r.id}>
        <header><span className="badge">{r.target_type.replace('_', ' ')}</span>{r.category && <span className="badge">{r.category.replace('_', ' ')}</span>}<small>reported by @{r.reporter_username || '?'} · {ago(r.created_at)}</small></header>
        <p className="reason">“{r.details || r.reason}”</p>
        {!p ? <p className="muted">The reported item no longer exists.</p> : <div className="aprev">
          {p.avatar_path && img[p.avatar_path] && <Avatar src={img[p.avatar_path]} size={48} />}
          <div>{p.display_name && <b>{p.display_name}</b>} <span className="muted">@{p.author}</span>{p.body && <p className="pre">{p.title ? `${p.title}: ` : ''}{p.body}</p>}
            {p.image_path && img[p.image_path] && <img className="athumb" src={img[p.image_path]} alt="" />}</div></div>}
        <div className="acts">
          {p && <button className="ghost sm" onClick={() => go('profile', p.author)}>Open profile</button>}
          {p && r.target_type === 'place' && <button className="ghost sm danger" onClick={() => setDp({ id: r.target_id, name: p.title, creator: p.author })}>Delete place…</button>}
          {p && r.target_type !== 'profile' && r.target_type !== 'place' && <button className="ghost sm danger" onClick={() => setDc({ type: r.target_type, id: r.target_id, reportId: r.id, author: p.author })}>Delete content…</button>}
          {p && r.target_type !== 'place' && p.author_id && <button className="ghost sm danger" onClick={() => setRs({ id: p.author_id, username: p.author, preset: r.target_type === 'post_comment' || r.target_type === 'wall_comment' ? ['comments'] : r.target_type === 'post' ? ['posts'] : [] })}>Restrict author…</button>}
          {p && role === 'admin' && <button className="ghost sm danger" onClick={() => setDa({ mode: 'delete', id: p.author_id, username: p.author })}>Delete account…</button>}
          {p && role === 'admin' && <button className="ghost sm danger" onClick={() => setDa({ mode: 'ban', id: p.author_id, username: p.author, internal: r.reason })}>Ban &amp; delete…</button>}
          {status === 'open' && <><button className="primary sm" onClick={() => run(() => admin.setReport(r.id, 'reviewed'), 'Marked reviewed')}>Mark reviewed</button><button className="ghost sm" onClick={() => run(() => admin.setReport(r.id, 'dismissed'), 'Dismissed')}>Dismiss</button></>}
          {status !== 'open' && <button className="ghost sm" onClick={() => run(() => admin.setReport(r.id, 'open'), 'Reopened')}>Reopen</button>}
        </div></article>); })}
    {dp && <DeletePlaceModal place={dp} notify={notify} onClose={() => setDp(null)} onDone={() => { setDp(null); load(); refresh(); }} />}
    {da && <AccountActionModal target={da} notify={notify} onClose={() => setDa(null)} onDone={() => { setDa(null); load(); refresh(); }} />}
    {rs && <RestrictModal target={rs} preset={rs.preset} notify={notify} onClose={() => setRs(null)} onDone={() => setRs(null)} />}
    {dc && <DeleteContentModal target={dc} notify={notify} onClose={() => setDc(null)} onDone={() => { setDc(null); load(); refresh(); }} />}
  </>);
}

function Users({ go, notify, refresh }) {
  const [rs, setRs] = useState(null);
  const [q, setQ] = useState(''); const [rows, setRows] = useState([]); const [da, setDa] = useState(null);
  const [ex, setEx] = useState(null);   // people whose photo limit is lifted: null = loading, false = not available (migration 0059 not run yet)
  const loadEx = () => admin.photoExemptList().then(setEx).catch(() => setEx(false)); useEffect(() => { loadEx(); }, []);
  const exIds = new Set(Array.isArray(ex) ? ex.map((x) => x.id) : []);
  const load = () => admin.searchUsers(q).then(setRows).catch((e) => notify(e.message, 'err')); useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]);
  const img = useImages([...rows.map((u) => u.avatar_path), ...(Array.isArray(ex) ? ex.map((x) => x.avatar_path) : [])]);
  const verify = async (u) => { try { await admin.setVerified(u.id, !u.verified); notify(u.verified ? 'Verification removed' : 'Profile verified'); load(); refresh(); } catch (e) { notify(e.message, 'err'); } };
  // The change is made by the database (admin only, written to the log); the list is read again so the screen shows what is really stored.
  const setExempt = async (u, on) => { try { await admin.setPhotoExempt(u.id, on); notify(on ? `Photo limit lifted for @${u.username}` : `Photo limit restored for @${u.username}`); loadEx(); } catch (e) { notify(e.message, 'err'); } };
  return (<><div className="panel exgroup"><div className="phead"><h3>Photo limit lifted</h3><small>{ex === false ? 'Not available yet' : ex ? `${ex.length} ${ex.length === 1 ? 'person' : 'people'}` : ''}</small></div>
      {ex === false ? <p className="muted">Run supabase/migrations/0059_photo_limit_exempt.sql to use this.</p>
        : ex && !ex.length ? <p className="muted">Nobody yet. Everyone can have up to 15 photos. Use “Lift photo limit” on a person below to let them add more (up to 200).</p>
        : ex && ex.map((x) => (<div className="row" key={x.id}><Avatar src={img[x.avatar_path]} size={44} />
          <button className="link" onClick={() => go('profile', x.username)}><span>{x.display_name}</span><small>@{x.username} · since {new Date(x.granted_at).toLocaleDateString('ro-RO')}</small></button>
          <span className="acts"><button className="ghost sm" onClick={() => setExempt(x, false)}>Restore limit</button></span></div>))}</div>
    <input placeholder="Search username or display name (empty = newest)" value={q} onChange={(e) => setQ(e.target.value)} />
    {rows.map((u) => (<div className="row" key={u.id}><Avatar src={img[u.avatar_path]} size={44} />
      <button className="link" onClick={() => go('profile', u.username)}><span>{u.display_name}{u.verified && <em className="badge vb">Verified</em>}{exIds.has(u.id) && <em className="badge">No photo limit</em>}</span><small>@{u.username} · joined {new Date(u.created_at).toLocaleDateString('ro-RO')} · {u.post_count} posts{u.open_reports > 0 ? ` · ${u.open_reports} open reports` : ''}</small></button>
      <span className="acts"><button className={u.verified ? 'ghost sm' : 'primary sm'} onClick={() => verify(u)}>{u.verified ? 'Unverify' : 'Verify'}</button>{ex !== false && <button className="ghost sm" onClick={() => setExempt(u, !exIds.has(u.id))}>{exIds.has(u.id) ? 'Restore photo limit' : 'Lift photo limit'}</button>}<button className="ghost sm danger" onClick={() => setRs({ id: u.id, username: u.username })}>Restrict…</button><button className="ghost sm danger" onClick={() => setDa({ mode: 'delete', id: u.id, username: u.username })}>Delete…</button><button className="ghost sm danger" onClick={() => setDa({ mode: 'ban', id: u.id, username: u.username })}>Ban &amp; delete…</button></span></div>))}
    {rs && <RestrictModal target={rs} notify={notify} onClose={() => setRs(null)} onDone={() => setRs(null)} />}
    {da && <AccountActionModal target={da} notify={notify} onClose={() => setDa(null)} onDone={() => { setDa(null); load(); refresh(); }} />}</>);
}

const SCOPE_LABEL = Object.fromEntries(SCOPES.map(([k, l]) => [k, l]));
const left = (iso) => { const m = Math.max(0, Math.round((new Date(iso) - Date.now()) / 60000)); return m < 60 ? `${m} min left` : m < 2880 ? `${Math.round(m / 60)} h left` : `${Math.round(m / 1440)} days left`; };

/** Everyone who is restricted right now (moderators and admins), a way to find a member and restrict them, and a way to lift one early. */
function Restrictions({ go, notify }) {
  const [rows, setRows] = useState(null); const [all, setAll] = useState(false); const [q, setQ] = useState(''); const [found, setFound] = useState([]); const [rs, setRs] = useState(null);
  const load = () => admin.restrictions({ all }).then(setRows).catch((e) => { notify(e.message, 'err'); setRows([]); }); useEffect(() => { setRows(null); load(); }, [all]);
  useEffect(() => { if (q.trim().length < 2) { setFound([]); return undefined; } const t = setTimeout(() => admin.staffSearchUsers(q).then(setFound).catch(() => setFound([])), 250); return () => clearTimeout(t); }, [q]);
  const img = useImages(found.map((u) => u.avatar_path));
  const lift = async (r) => { try { await admin.liftRestriction(r.id); notify(`Restriction lifted for @${r.username}`); load(); } catch (e) { notify(e.message || 'Could not lift it', 'err'); } };
  return (<>
    <div className="panel"><h3>Restrict a member</h3>
      <p className="muted">Stops an account from posting, commenting or messaging for a set time. The person is told what, until when and why.</p>
      <input placeholder="Search username or name" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a member" />
      {found.map((u) => (<div className="row" key={u.id}><Avatar src={img[u.avatar_path]} size={40} /><button className="link" onClick={() => go('profile', u.username)}><span>{u.display_name}{u.restricted && <em className="badge vb">Restricted</em>}</span><small>@{u.username}</small></button>
        <span className="acts"><button className="ghost sm danger" onClick={() => setRs({ id: u.id, username: u.username })}>Restrict…</button></span></div>))}</div>
    <div className="tabs">{[[false, 'active'], [true, 'history']].map(([v, l]) => <button key={l} className={all === v ? 'on' : ''} onClick={() => setAll(v)}>{l}</button>)}</div>
    {!rows ? <PageLoading /> : !rows.length ? <p className="empty">{all ? 'No restrictions yet.' : 'Nobody is restricted right now.'}</p> : rows.map((r) => (
      <article className="panel arep" key={r.id}>
        <header><button className="link" onClick={() => go('profile', r.username)}><b>{r.display_name || r.username}</b> <span className="muted">@{r.username}</span></button>
          <span className={`badge${r.active ? ' vb' : ''}`}>{r.active ? left(r.expires_at) : r.lifted_at ? 'lifted' : 'ended'}</span></header>
        <p>{r.scopes.map((s) => SCOPE_LABEL[s] || s).join(' · ')}</p>
        <p className="muted"><small>Until {new Date(r.expires_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })} · by @{r.by_username || '?'} · {ago(r.created_at)}</small></p>
        <p className="reason">The person was told: “{r.user_message}”</p>
        {r.reason && <p className="muted"><small>Internal note: {r.reason}</small></p>}
        {r.active && <div className="acts"><button className="ghost sm" onClick={() => lift(r)}>Lift now</button></div>}</article>))}
    {rs && <RestrictModal target={rs} notify={notify} onClose={() => setRs(null)} onDone={() => { setRs(null); load(); }} />}
  </>);
}

const MAIL_KINDS = { account_banned: 'Ban notice', account_restricted: 'Restriction notice', account_deleted: 'Account deleted notice', post_removed: 'Post removed', comment_removed: 'Comment removed', content_removed: 'Place removed' };
const MAIL_STATUS = { pending: 'waiting', sending: 'stuck', failed: 'failed', sent: 'sent' };

function Emails({ notify }) {
  const [rows, setRows] = useState(null);
  const load = () => admin.outbox().then(setRows).catch((e) => { notify(e.message, 'err'); setRows([]); }); useEffect(() => { load(); }, []);
  const requeue = async (id) => { try { await admin.requeueEmail(id); notify('Queued again. It goes out on the next retry call.'); load(); } catch (e) { notify(e.message, 'err'); } };
  return (<div className="panel"><h3>Emails to members</h3>
    <p className="muted">Notices sent when content is removed or an account is banned. “failed” or “stuck” means the person did not get the mail; check the error, fix it, put the mail back in the queue, then call the send-moderation-email function with {'{"retry":true}'}.</p>
    <div className="acts"><button className="ghost sm" onClick={() => { setRows(null); load(); }}>Refresh</button></div>
    {!rows ? <PageLoading /> : !rows.length ? <p className="empty">No emails yet.</p> : <div className="alog">{rows.map((r) => (
      <p key={r.id}><small>{ago(r.created_at)}</small> <span className={`badge${r.status === 'sent' ? '' : ' vb'}`}>{MAIL_STATUS[r.status] || r.status}</span> <b>{MAIL_KINDS[r.kind] || r.kind}</b>{r.username ? <span className="muted"> · @{r.username}</span> : null}{r.attempts > 0 ? <span className="muted"> · {r.attempts} attempt{r.attempts > 1 ? 's' : ''}</span> : null}
        {r.last_error && r.status !== 'sent' ? <span className="muted"> · {r.last_error}</span> : null}
        {(r.status === 'failed' || r.status === 'sending') && <> <button className="ghost sm" onClick={() => requeue(r.id)}>Queue again</button></>}</p>))}</div>}</div>);
}

function Storage({ notify }) {
  const [found, setFound] = useState(null); const [busy, setBusy] = useState(false);
  const scan = async () => { setBusy(true); try { setFound(await admin.findOrphans()); } catch (e) { notify(e.message, 'err'); } setBusy(false); };
  const total = found ? found.media.length + found.audio.length : 0; const size = found ? [...found.media, ...found.audio].reduce((a, f) => a + f.size, 0) : 0;
  const clean = async () => { if (!confirm(`Delete ${total} unreferenced files (${mb(size)})? This cannot be undone.`)) return; setBusy(true); try { await admin.removeOrphans(found); notify('Storage cleaned'); setFound(null); } catch (e) { notify(e.message, 'err'); } setBusy(false); };
  return (<div className="panel"><h3>Storage clean-up</h3><p className="muted">Finds files that no profile, post, photo or card refers to any more (older than 2 hours). Deleting rows in SQL never frees storage, so this is the safety net.</p>
    <div className="acts"><button className="primary" disabled={busy} onClick={scan}>{busy ? 'Working…' : 'Scan for orphans'}</button>{found && total > 0 && <button className="ghost danger" disabled={busy} onClick={clean}>Delete {total} files ({mb(size)})</button>}</div>
    {found && <p className={total ? 'note' : 'okmsg'}>{total ? `${found.media.length} images and ${found.audio.length} audio files are unreferenced (${mb(size)}).` : 'Nothing to clean up.'}</p>}</div>);
}

function Log() {
  const [rows, setRows] = useState(null); useEffect(() => { admin.log().then(setRows).catch(() => setRows([])); }, []);
  return !rows ? <PageLoading /> : !rows.length ? <p className="empty">No admin actions yet.</p> : (<div className="panel alog">{rows.map((r, i) => <p key={i}><small>{new Date(r.created_at).toLocaleString('ro-RO')}</small> <b>{r.action.replace(/_/g, ' ')}</b> <span className="muted">{r.details?.place ? `“${r.details.place}”${r.details.reason_code ? ` · ${r.details.reason_code}` : ''}` : r.details?.username ? `@${r.details.username}` : r.target}</span></p>)}</div>);
}

export default function AdminView({ go, notify, role }) {
  const [tab, setTab] = useState('reports'); const [stats, setStats] = useState(null);
  const tabs = role === 'admin' ? ['reports', 'restrictions', 'users', 'emails', 'storage', 'log'] : ['reports', 'restrictions', 'log'];     // moderators: reports, restrictions + log only (display; the database enforces it)
  const refresh = () => { if (role === 'admin') admin.stats().then(setStats).catch(() => {}); }; useEffect(() => { refresh(); }, [role]);
  return (<div className="plain wide view"><div className="phead"><h2 className="ptitle">Admin</h2><small>Signed in as {role === 'admin' ? 'an administrator' : 'a moderator'}. Every action is logged.</small></div>
    {stats && <div className="stats4">{Object.entries(stats).map(([k, v]) => <div key={k} className={k === 'open_reports' && v > 0 ? 'hot' : ''}><b>{v}</b><small>{k.replace(/_/g, ' ')}</small></div>)}</div>}
    <div className="tabs">{tabs.map((t) => { const Ic = TAB_ICONS[t]; return <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}><Ic size={16} weight={tab === t ? 'fill' : 'bold'} aria-hidden="true" />{t}</button>; })}</div>
    {tab === 'reports' && <Reports go={go} notify={notify} refresh={refresh} role={role} />}{tab === 'restrictions' && <Restrictions go={go} notify={notify} />}{tab === 'users' && role === 'admin' && <Users go={go} notify={notify} refresh={refresh} />}{tab === 'emails' && role === 'admin' && <Emails notify={notify} />}{tab === 'storage' && role === 'admin' && <Storage notify={notify} />}{tab === 'log' && <Log />}</div>);
}
