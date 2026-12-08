import { useEffect, useMemo, useRef, useState } from 'react';
import { X, DownloadSimple, ShareNetwork, CopySimple, LinkSimple, PaperPlaneRight, Check, WarningCircle, ImageSquare, ChatCircle, MagnifyingGlass } from '@phosphor-icons/react';
import { friends, social } from '../index.js';
import { decodeGif } from '../lib/gifs.js';
import { Avatar, useImages } from './shared.jsx';
import './PostShare.css';
import { friendlyError } from './errors.jsx';
import { RowsSkeleton } from './states.jsx';
import { profileUrl, SHARE_ORIGIN } from './storyImage.js';
import { renderPostCard, POST_BACKGROUND_MODES, POST_MONO_TINTS } from './shareCards/post.js';

// ---------------------------------------------------------------------------------------------
// The only two calls this file makes to your backend (adjust the names here if yours differ):
//   friends.listFriends()           -> [{ id, username, display_name, avatar_path }]
//   social.sendMessage(peerId, text)-> sends a chat message to that friend
// ---------------------------------------------------------------------------------------------
const loadFriends = () => friends.listFriends();
const sendChat = (peerId, text) => social.sendMessage(peerId, text);

const FORMATS = [
  { id: 'story', label: 'Story', ratio: '9:16', ar: '9 / 16', w: 9, h: 16 },
  { id: 'feed', label: 'Feed', ratio: '4:5', ar: '4 / 5', w: 4, h: 5 },
];

/** The names of the six mono tints, keyed by the colours themselves so the picker
 *  and the card cannot drift: a tint the card adds without a name falls back to
 *  "Tint 7". (The names are the card's own, from POST_MONO_TINTS in post.js.) */
const POST_TINT_NAMES = Object.freeze({
  '#1b1e24': 'Ink',
  '#2f5d8a': 'Deep blue',
  '#6e1f2b': 'Oxblood',
  '#24503a': 'Forest',
  '#3a4450': 'Slate',
  '#4a2a45': 'Aubergine',
});

/** How each of the card's two fields is offered here. The list of modes is the
 *  card's (POST_BACKGROUND_MODES); only the words are the sheet's. */
const POST_MODE_LABELS = Object.freeze({ accent: 'Accent', mono: 'Mono' });

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Nothing the sheet waits for may hold it longer than this: a fetch, a font or a
 *  toBlob that never answers falls back to what we have, or to a clear error. */
const WAIT_LIMIT = 4000;

/** `work`, but resolved as null after `ms`: a request that never answers must not
 *  leave the panel on "Making the image…". */
function ceiling(work, ms = WAIT_LIMIT) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    work.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(null); });
  });
}

/** Fetches an image as a bitmap. Going through fetch+blob avoids a "tainted canvas" with signed storage URLs.
 *  A slow, dead or missing picture is a text-only card, never a sheet that waits forever. */
async function bitmap(url, ms = WAIT_LIMIT) {
  if (!url) return null;
  return ceiling((async () => {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();
    if (typeof createImageBitmap === 'function') return await createImageBitmap(blob);
    return URL.createObjectURL(blob);   // no createImageBitmap (old Safari): load it as an <img> instead
  })(), ms);
}

/**
 * Draws the post as the owner's lab post card (src/ui/shareCards/post.js) and resolves to a PNG blob.
 * The sheet takes the app's own theme: the accent field, the card colour as paper, the text colour as ink.
 * The field can instead be one of the card's six mono tints (POST_MONO_TINTS), and then the accent leaves
 * the card completely. The post's picture fills the photo block; with no picture the card is text-only.
 * The author's face fills the header disc, and the card falls back to their initial when the avatar cannot
 * be loaded. The same drawing has two poses: 9:16 for a Story and 4:5 for the Feed.
 *
 * Nothing here may throw for a missing or broken photo or avatar: both are simply absent. A picture that cannot
 * be drawn is the text-only card. Only a failure of the card itself (or a toBlob that never answers) is an error.
 */
export async function renderPostImage(p, { avatarUrl, imageUrl, format = 'story', background = POST_BACKGROUND_MODES[0], tint } = {}) {
  const [pic, face] = await Promise.all([bitmap(imageUrl), bitmap(avatarUrl)]);
  const sheet = {
    theme: { accent_color: css('--accent'), card_color: css('--t-card'), text_color: css('--t-text') },
    post: { body: p.body, title: p.title, created_at: p.created_at, date: p.date, likes: p.like_count, comments: p.comment_count },
    author: { handle: p.author_username, displayName: p.author_display_name },
    avatarSrc: face,
    background,
    tint,
  };
  let canvas;
  try { canvas = await renderPostCard({ ...sheet, photoSrc: pic, format }); }
  catch {
    if (!pic) throw new Error('The image could not be drawn. Try again.');
    canvas = await renderPostCard({ ...sheet, photoSrc: null, format });   // the picture failed: a text-only card still shares
  }

  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('The image took too long to make. Try again.')), WAIT_LIMIT);
    try {
      canvas.toBlob((b) => {
        clearTimeout(t);
        if (b) res(b); else rej(new Error('The image could not be made. Try again.'));
      }, 'image/png');
    } catch (e) { clearTimeout(t); rej(e); }
  });
}

// ---------------------------------------------------------------------------------------------
// A shared post travels as an ordinary chat message (messages.body, max 1000 chars):
//   fiiyou:post:{"v":1,...compact post data...}\n<optional note>
// The chat (views.jsx) recognises the prefix and draws a card instead of text. Anything else is a normal message.
// ---------------------------------------------------------------------------------------------
const PREFIX = 'fiiyou:post:';
const PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|gif)$/i;   // only real media paths are ever turned into image URLs
const okPath = (s) => (typeof s === 'string' && PATH.test(s) ? s : null);

export function encodeSharedPost(p, note = '') {
  const n = String(note || '').trim().slice(0, 200);
  const base = { v: 1, id: p.id, u: p.author_username, n: p.author_display_name || p.author_username, a: p.author_avatar_path || null,
    t: p.title || null, i: p.image_path || null, k: p.kind };
  if (p.kind === 'event' && p.event_at) { base.e = p.event_at; if (p.event_place) base.ep = p.event_place; }
  const full = String(p.body || '');
  for (let len = 300; ; len -= 20) {   // shrink the excerpt until the whole message fits the 1000 character limit
    const b = full.length > len ? `${full.slice(0, Math.max(0, len - 1)).trimEnd()}…` : full;
    const s = PREFIX + JSON.stringify({ ...base, b }) + (n ? `\n${n}` : '');
    if (s.length <= 1000 || len <= 0) return s;
  }
}

/** { data, note } for a shared-post message, or null for any other message. */
export function decodeSharedPost(body) {
  if (typeof body !== 'string' || !body.startsWith(PREFIX)) return null;
  const nl = body.indexOf('\n');
  try {
    const d = JSON.parse(nl < 0 ? body.slice(PREFIX.length) : body.slice(PREFIX.length, nl));
    if (!d || d.v !== 1 || typeof d.u !== 'string') return null;
    return { data: d, note: nl < 0 ? '' : body.slice(nl + 1).trim() };
  } catch { return null; }
}

/** Short text for places that cannot draw a card (conversation list, reply quotes). */
export const previewText = (body) => { if (body === social.DELETED_BODY) return 'Message deleted'; const s = decodeSharedPost(body); if (s) return `Shared a post by @${s.data.u}`; const g = decodeGif(body); return g ? (g.note ? `GIF · ${g.note}` : 'GIF') : body; };

/** The card shown inside a chat bubble. Everything in `data` is untrusted text from another user: it is only ever rendered as text. */
export function SharedPostCard({ data, go }) {
  const img = useImages([okPath(data.a), okPath(data.i)]);
  const src = img[data.i], av = img[data.a];
  const when = data.e ? new Date(data.e).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + (data.ep ? ` · ${data.ep}` : '') : '';
  const open = () => (/^[0-9a-f-]{36}$/i.test(data.id || '') ? go('post', data.id.toLowerCase()) : go('profile', data.u));   // bad or missing id: fall back to the author's profile
  return (<button type="button" className="sp" onClick={open} aria-label={`Shared post by @${data.u}. Open post`}>
    <span className="sphead"><Avatar src={av} size={30} /><span className="spname"><b>{data.n}</b><small>@{data.u}</small></span></span>
    {when && <small className="spev">{when}</small>}
    {data.t && <b className="sptitle">{data.t}</b>}
    {data.b && <span className="spbody">{data.b}</span>}
    {src && <img className="spimg" src={src} alt="" loading="lazy" />}
    <small className="spcta">Open post</small></button>);
}

export default function PostShareModal({ p, img, photos, onClose, notify }) {
  const [tab, setTab] = useState('link');   // the plain link comes first: it is what most people want
  const [blob, setBlob] = useState(null); const [url, setUrl] = useState(null); const [err, setErr] = useState('');
  const [list, setList] = useState(null); const [q, setQ] = useState(''); const [note, setNote] = useState(''); const [sent, setSent] = useState({}); const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);   // { text, bad } — what the last image action did
  const [building, setBuilding] = useState(true);
  const [pick, setPick] = useState(0);          // which of the post's photos goes on the card
  const [attempt, setAttempt] = useState(0);    // "Try again" after a failed build: one more run of the same card
  const [format, setFormat] = useState('story');   // 'story' (9:16) or 'feed' (4:5): the preview and the file follow it
  const [background, setBackground] = useState(POST_BACKGROUND_MODES[0]);   // 'accent' (the app's colour) or 'mono': the card's field
  const [tint, setTint] = useState(POST_MONO_TINTS[0]);   // the mono field, chosen per share and never saved to the profile
  const urlRef = useRef(null);
  const pose = FORMATS.find((f) => f.id === format) || FORMATS[0];
  const fileName = `fiiyou-${p.author_username}-${String(p.id).slice(0, 6)}-${format}.png`;

  // The post's photos, in the order the card shows them: the main one, then the extras.
  // A single-photo post has no picker. The signed URLs are fetched here too, so a post
  // opened from the feed shows its photo even when the outer map has not caught up.
  const paths = useMemo(() => [...new Set((photos || [p.image_path, ...(p.extra_images || [])]).filter(Boolean))], [p.id]);   // eslint-disable-line react-hooks/exhaustive-deps
  const own = useImages(paths);
  const srcFor = (path) => own[path] || img[path] || null;
  const chosen = paths[Math.min(pick, paths.length - 1)] || null;
  const chosenUrl = chosen ? srcFor(chosen) : null;
  const avatarUrl = img[p.author_avatar_path] || null;

  useEffect(() => { setResult(null); }, [tab]);   // a message about one tab does not follow you to the next

  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);

  useEffect(() => {   // build the image for the chosen photo and format; the old one stays up until the new one is ready
    let on = true;
    setErr(''); setResult(null); setBuilding(true);
    renderPostImage(p, { avatarUrl, imageUrl: chosenUrl, format, background, tint })
      .then((b) => {
        if (!on) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(b); setBlob(b); setUrl(urlRef.current);
      })
      .catch((e) => on && setErr(friendlyError(e, 'Could not create the image.')))
      .finally(() => { if (on) setBuilding(false); });
    return () => { on = false; };
  }, [p.id, chosen, chosenUrl, avatarUrl, attempt, format, background, tint]);   // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  useEffect(() => { if (tab === 'chat' && !list) loadFriends().then(setList).catch(() => { setList([]); notify('Could not load your friends', 'err'); }); }, [tab]);   // eslint-disable-line react-hooks/exhaustive-deps
  const av = useImages((list || []).map((f) => f.avatar_path));
  const shown = useMemo(() => (list || []).filter((f) => `${f.display_name} ${f.username}`.toLowerCase().includes(q.trim().toLowerCase())), [list, q]);

  const file = useMemo(() => (blob ? new File([blob], fileName, { type: 'image/png' }) : null), [blob, fileName]);
  const canShareFile = !!(file && navigator.canShare?.({ files: [file] }));
  const postUrl = /^[0-9a-f-]{36}$/i.test(String(p.id)) ? `${SHARE_ORIGIN}/post/${p.id}` : profileUrl(p.author_username);
  const say = (text) => setResult({ text, bad: false });
  const oops = (text) => setResult({ text, bad: true });

  const download = () => {
    if (!url) { oops('There is no image to save yet.'); return; }
    try {
      const a = document.createElement('a'); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove();
      say('Image saved to your device.');
    } catch { oops('Could not save the image. Try Share instead.'); }
  };

  const copyImage = async () => {
    if (!blob) { oops('There is no image to copy yet.'); return; }
    if (!navigator.clipboard?.write || typeof window.ClipboardItem === 'undefined') {
      oops('This browser cannot copy images. Download the image instead.'); return;
    }
    try { await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]); say('Image copied. Paste it into your post or chat.'); }
    catch { oops('Could not copy the image. Download it instead.'); }
  };

  const share = async () => {   // on a phone this opens the system sheet, which lists Instagram (Story / Feed), WhatsApp, Messenger, ...
    if (!file) { oops('There is no image to share yet.'); return; }
    if (typeof navigator.share !== 'function' || !navigator.canShare?.({ files: [file] })) {
      oops('This browser cannot share images. Download or copy the image instead.'); return;
    }
    try { await navigator.share({ files: [file], text: `@${p.author_username} on fiiyou` }); say('Shared.'); }
    catch (e) { if (e?.name !== 'AbortError') oops('Sharing did not finish. Download or copy the image instead.'); }
  };

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(postUrl); say('Link copied.'); return; } catch { /* fall through to the old way */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = postUrl; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      if (ok) say('Link copied.'); else oops(`Could not copy the link. It is ${postUrl}`);
    } catch { oops(`Could not copy the link. It is ${postUrl}`); }
  };

  const canShareLink = typeof navigator.share === 'function';
  const shareLink = async () => {   // phones: the system share sheet with the link; anything else: copy it
    if (!canShareLink) { await copyLink(); return; }
    const excerpt = String(p.title || p.body || '').replace(/\s+/g, ' ').trim();
    try {
      await navigator.share({ title: `@${p.author_username} on fiiyou`, text: excerpt.length > 120 ? `${excerpt.slice(0, 119).trimEnd()}…` : excerpt, url: postUrl });
      say('Shared.');
    } catch (e) { if (e?.name !== 'AbortError') await copyLink(); }   // the sheet failed to open: the link is copied instead
  };

  const send = async (f) => {
    setBusy(f.id);
    try { await sendChat(f.id, encodeSharedPost(p, note)); setSent((s) => ({ ...s, [f.id]: true })); notify(`Sent to ${f.display_name || f.username}`); }
    catch (e) { notify(friendlyError(e, 'Could not send.'), 'err'); }
    setBusy(null);
  };

  return (<div className="modal" onClick={onClose}><div className={`panel mform pshare${tab === 'chat' ? ' pschat' : ''}`} role="dialog" aria-modal="true" aria-label="Share post" onClick={(e) => e.stopPropagation()}>
    <header className="pshead"><h3>Share post</h3><button type="button" className="ghost" onClick={onClose} aria-label="Close"><X size={16} weight="bold" aria-hidden="true" /></button></header>
    <div className="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'link'} className={tab === 'link' ? 'on' : ''} onClick={() => setTab('link')}><LinkSimple size={16} weight="bold" aria-hidden="true" />Link</button>
      <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><ChatCircle size={16} weight="bold" aria-hidden="true" />Chat</button>
      <button role="tab" aria-selected={tab === 'image'} className={tab === 'image' ? 'on' : ''} onClick={() => setTab('image')}><ImageSquare size={16} weight="bold" aria-hidden="true" />Image</button></div>

    {tab === 'link' && <>
      {/* A plain link to the post. "Share link" opens the phone's own share sheet (Instagram DMs, WhatsApp, Messenger, SMS, ...); where there is none it copies. */}
      <div className="pslink">
        <input readOnly value={postUrl} aria-label="Post link" onFocus={(e) => e.target.select()} onClick={(e) => e.target.select()} />
      </div>
      <div className="pslinkbar">
        <button type="button" className="primary pssharebtn" onClick={shareLink}><ShareNetwork size={18} weight="bold" aria-hidden="true" />{canShareLink ? 'Share link' : 'Copy link'}</button>
        {canShareLink && <button type="button" className="ghost" onClick={copyLink} aria-label="Copy link" title="Copy link"><CopySimple size={20} weight="bold" aria-hidden="true" /></button>}
      </div>
      <small className={`psnote${result?.bad ? ' bad' : ''}`} role="status" aria-live="polite">
        {result
          ? <>{result.bad ? <WarningCircle size={14} weight="bold" aria-hidden="true" /> : <Check size={14} weight="bold" aria-hidden="true" />}{result.text}</>
          : 'Anyone signed in to fiiyou can open it. For an Instagram Story, use the Image tab.'}
      </small>
    </>}

    {tab === 'image' && <>
      {/* The card first: it is what you are making. The controls sit under it, close enough to use with one thumb. */}
      <div className="psprev" style={{ '--ps-ar': pose.ar, '--ps-ratio': pose.w / pose.h }} aria-busy={building}>
        {err ? <div className="pserr">
          <p className="err" role="alert">{err}</p>
          <button type="button" className="ghost" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
        </div>
          : url ? <img src={url} alt="Preview of the share image" className={building ? 'dim' : ''} />
            : building ? <div className="boot" role="status">Making the image…</div>
              : <p className="err" role="alert">The image could not be made. Try again.</p>}
      </div>
      <div className="pscontrols">
        {/* Story or Feed: the preview frame, the card and the saved file all follow the choice. */}
        <div className="psformat" role="group" aria-label="Image format">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" className={format === f.id ? 'on' : ''} aria-pressed={format === f.id}
              onClick={() => setFormat(f.id)} title={f.id === 'story' ? '9:16 story' : '4:5 feed'}>
              {f.label}<small>{f.ratio}</small>
            </button>
          ))}
        </div>
        {/* The card's field, one row: your app colour, then the six tints. The choice is this share's only; it is never written to the profile. */}
        <div className="psswatches" role="group" aria-label="Background colour">
          <button type="button" className={`psswatch${background === 'accent' ? ' on' : ''}`} style={{ background: css('--accent') }}
            aria-label="Your app colour" aria-pressed={background === 'accent'} title="Your app colour" onClick={() => setBackground('accent')} />
          {POST_MONO_TINTS.map((hex, i) => {
            const name = POST_TINT_NAMES[hex] || `Tint ${i + 1}`;
            const on = background === 'mono' && tint === hex;
            return (
              <button key={hex} type="button" className={`psswatch${on ? ' on' : ''}`} style={{ background: hex }}
                aria-label={name} aria-pressed={on} title={name} onClick={() => { setBackground('mono'); setTint(hex); }} />
            );
          })}
        </div>
      </div>
      {/* Multi-photo posts only: thumbnails, one per photo, and the chosen one is the card. */}
      {paths.length > 1 && <div className="pspick" role="group" aria-label="Choose the photo to share">
        {paths.map((path, k) => (
          <button key={path} type="button" className={k === pick ? 'on' : ''} aria-pressed={k === pick}
            aria-label={`Photo ${k + 1} of ${paths.length}`} onClick={() => setPick(k)}>
            {srcFor(path) ? <img src={srcFor(path)} alt="" /> : <span className="pspickph" aria-hidden="true" />}
          </button>
        ))}
      </div>}
      <div className="psbar">
        <button type="button" className="primary pssharebtn" onClick={share} disabled={!url}><ShareNetwork size={18} weight="bold" aria-hidden="true" />Share</button>
        <div className="psicons">
          <button type="button" className="ghost" onClick={download} disabled={!url} aria-label="Download image" title="Download"><DownloadSimple size={20} weight="bold" aria-hidden="true" /></button>
          <button type="button" className="ghost" onClick={copyImage} disabled={!url} aria-label="Copy image" title="Copy image"><CopySimple size={20} weight="bold" aria-hidden="true" /></button>
          <button type="button" className="ghost" onClick={copyLink} aria-label="Copy link" title="Copy link"><LinkSimple size={20} weight="bold" aria-hidden="true" /></button>
        </div>
      </div>
      <small className={`psnote${result?.bad ? ' bad' : ''}`} role="status" aria-live="polite">
        {result
          ? <>{result.bad ? <WarningCircle size={14} weight="bold" aria-hidden="true" /> : <Check size={14} weight="bold" aria-hidden="true" />}{result.text}</>
          : canShareFile
            ? 'Share opens your phone’s share sheet: pick Instagram, then Story.'
            : 'Download or copy the image, then add it to Instagram (or any app) from your gallery.'}
      </small>
    </>}

    {tab === 'chat' && <>
      {/* Who first, then the words that travel with the post: the search and the list are the job, the note is the footer. */}
      <label className="pssearch">
        <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
        <input value={q} placeholder="Search friends…" onChange={(e) => setQ(e.target.value)} aria-label="Search friends" autoComplete="off" />
      </label>
      <div className="pslist">
        {!list ? <RowsSkeleton n={3} label="Loading friends" /> : !shown.length ? <p className="empty">{list.length ? 'No friend matches that.' : 'Add some friends to send posts to.'}</p>
          : shown.map((f) => (<div className="row" key={f.id}><Avatar src={av[f.avatar_path]} size={40} />
            <span className="link"><b>{f.display_name || f.username}</b><small>@{f.username}</small></span>
            <button type="button" className={`${sent[f.id] ? 'ghost' : 'primary'} sm pssend`} disabled={busy === f.id || sent[f.id]} onClick={() => send(f)}>
              {sent[f.id] ? <><Check size={14} weight="bold" aria-hidden="true" />Sent</> : <><PaperPlaneRight size={14} weight="bold" aria-hidden="true" />Send</>}</button></div>))}
      </div>
      <div className="psnotebar">
        <input value={note} maxLength={200} placeholder="Add a message (optional)" onChange={(e) => setNote(e.target.value)} aria-label="Message to send with the post" />
        <small>Goes with the post to whoever you tap Send on.</small>
      </div>
    </>}
  </div></div>);
}
