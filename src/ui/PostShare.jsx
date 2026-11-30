import { useEffect, useMemo, useRef, useState } from 'react';
import { X, DownloadSimple, ShareNetwork, CopySimple, LinkSimple, PaperPlaneRight, Check, WarningCircle, ImageSquare, ChatCircle } from '@phosphor-icons/react';
import { friends, social } from '../index.js';
import { decodeGif } from '../lib/gifs.js';
import { Avatar, useImages } from './shared.jsx';
import './PostShare.css';
import { friendlyError } from './errors.jsx';
import { RowsSkeleton } from './states.jsx';
import { profileUrl, SHARE_ORIGIN } from './storyImage.js';

// ---------------------------------------------------------------------------------------------
// The only two calls this file makes to your backend (adjust the names here if yours differ):
//   friends.listFriends()           -> [{ id, username, display_name, avatar_path }]
//   social.sendMessage(peerId, text)-> sends a chat message to that friend
// ---------------------------------------------------------------------------------------------
const loadFriends = () => friends.listFriends();
const sendChat = (peerId, text) => social.sendMessage(peerId, text);

const SIZES = { story: { w: 1080, h: 1920 }, feed: { w: 1080, h: 1350 } };   // 9:16 story, 4:5 feed
const FORMATS = [
  { id: 'story', label: 'Story', ratio: '9:16' },
  { id: 'feed', label: 'Feed', ratio: '4:5' },
];

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Fetches an image as a bitmap. Going through fetch+blob avoids a "tainted canvas" with signed storage URLs. */
async function bitmap(url) {
  if (!url) return null;
  try { const r = await fetch(url); if (!r.ok) return null; return await createImageBitmap(await r.blob()); } catch { return null; }
}

function rrect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** Shortens text with an ellipsis so it fits `maxW`; fillText's own maxWidth would squash the glyphs instead. */
function ellipsize(ctx, text, maxW) {
  let s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  while (s && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

/** Word-wraps text to a width; keeps line breaks; hard-breaks very long words; truncates with an ellipsis after maxLines. */
function wrap(ctx, text, width, maxLines) {
  if (!(maxLines > 0)) return [];
  const out = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    if (!para.trim()) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (ctx.measureText(word).width > width && word.length > 1) {            // a single very long word: hard-break it
        let i = word.length; while (i > 1 && ctx.measureText(word.slice(0, i)).width > width) i--;
        if (line) { out.push(line); line = ''; }
        out.push(word.slice(0, i)); word = word.slice(i);
      }
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width <= width) line = t; else { if (line) out.push(line); line = word; }
    }
    if (line) out.push(line);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  if (out.length > maxLines) {
    out.length = maxLines;
    let last = out[maxLines - 1];
    while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    out[maxLines - 1] = `${last.trimEnd()}…`;
  }
  return out;
}

/**
 * Draws the post as a 1080x1920 story or a 1080x1350 feed card and resolves to a PNG blob.
 * Colours come from the person's app theme; the type uses the same weights as the page.
 */
export async function renderPostImage(p, { avatarUrl, imageUrl, format = 'story' } = {}) {
  const { w: W, h: H } = SIZES[format] || SIZES.story;
  const [av, pic] = await Promise.all([bitmap(avatarUrl), bitmap(imageUrl)]);
  try { await document.fonts?.ready; } catch {}
  const bg = css('--t-bg') || '#000', card = css('--t-card') || '#111', border = css('--t-border') || '#2f2f2f';
  const ink = css('--t-text') || '#f2f2f2', accent = css('--accent') || '#fff', onAccent = css('--on-accent') || '#000';
  const muted = `color-mix(in srgb, ${ink} 60%, ${bg})`;
  const font = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';

  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);

  /* ---- page grid and type scale (1080 wide; a feed card is the same width, just shorter) ---- */
  const M = 72, CW = W - M * 2, PAD = 48, IW = CW - PAD * 2;
  const NAME = 44, HANDLE = 31, TITLE = 56, BODY = 45, LH = 62, STATS = 32, META = 30;
  const HEAD = 112, GAP = 40, FOOT = 68, BRAND = 124;         // BRAND = room for "fiiyou" above and the link below the card
  const maxCard = Math.min(1500, H - M * 2 - BRAND);
  const isEvent = p.kind === 'event';
  const meta = isEvent && p.event_at
    ? new Date(p.event_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + (p.event_place ? ` · ${p.event_place}` : '')
    : '';
  const when = p.created_at ? new Date(p.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

  ctx.font = `800 ${TITLE}px ${font}`;
  const titleLines = p.title ? wrap(ctx, p.title, IW, 2) : [];
  const titleH = titleLines.length * Math.round(TITLE * 1.2);

  let mediaH = pic ? Math.min(640, Math.round(IW * pic.height / pic.width)) : 0;
  const fixedHeight = (mh) => PAD * 2 + HEAD + GAP + (meta ? 56 : 0) + titleH + (mh ? GAP - 12 + mh : 0) + GAP + FOOT;
  while (mediaH > 0 && fixedHeight(mediaH) + LH > maxCard) mediaH = Math.floor(mediaH * 0.8);   // a picture never pushes the text off the card
  if (mediaH > 0 && fixedHeight(mediaH) + LH > maxCard) mediaH = 0;
  const fixed = fixedHeight(mediaH);
  const maxBody = Math.max(1, Math.min(pic ? 8 : 18, Math.floor((maxCard - fixed) / LH)));

  ctx.font = `500 ${BODY}px ${font}`;
  const body = wrap(ctx, p.body, IW, maxBody);
  const cardH = Math.min(maxCard, fixed + body.length * LH);
  const CY = Math.round((H - cardH) / 2);
  const X = M + PAD;

  // card
  ctx.fillStyle = card; rrect(ctx, M, CY, CW, cardH, 48); ctx.fill();
  ctx.strokeStyle = border; ctx.lineWidth = 3; rrect(ctx, M, CY, CW, cardH, 48); ctx.stroke();

  // header: avatar + name + handle and date
  let y = CY + PAD;
  const AV = 88, acx = X + AV / 2, acy = y + AV / 2;
  ctx.save(); ctx.beginPath(); ctx.arc(acx, acy, AV / 2, 0, Math.PI * 2); ctx.clip();
  if (av) { const s = Math.max(AV / av.width, AV / av.height); ctx.drawImage(av, acx - (av.width * s) / 2, acy - (av.height * s) / 2, av.width * s, av.height * s); }
  else { ctx.fillStyle = border; ctx.fillRect(X, y, AV, AV); }
  ctx.restore();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const TX = X + AV + 20, TW = M + CW - PAD - TX;
  ctx.fillStyle = ink; ctx.font = `800 ${NAME}px ${font}`;
  ctx.fillText(ellipsize(ctx, p.author_display_name || p.author_username || 'Someone', TW), TX, y + 40);
  ctx.fillStyle = muted; ctx.font = `500 ${HANDLE}px ${font}`;
  const handle = `@${p.author_username}${when ? ` · ${when}` : ''}`;
  ctx.fillText(ellipsize(ctx, handle, TW), TX, y + 82);
  y += HEAD + GAP;

  if (meta) {   // event chip
    ctx.font = `700 ${META}px ${font}`;
    const label = ellipsize(ctx, meta, IW - 40), tw = ctx.measureText(label).width;
    ctx.fillStyle = accent; rrect(ctx, X, y - 6, tw + 40, 52, 26); ctx.fill();
    ctx.fillStyle = onAccent; ctx.fillText(label, X + 20, y + 30); y += 56;
  }
  if (titleLines.length) {
    ctx.fillStyle = ink; ctx.font = `800 ${TITLE}px ${font}`;
    for (const l of titleLines) { ctx.fillText(l, X, y + Math.round(TITLE * 0.9)); y += Math.round(TITLE * 1.2); }
  }
  ctx.fillStyle = ink; ctx.font = `500 ${BODY}px ${font}`;
  for (const l of body) { ctx.fillText(l, X, y + BODY); y += LH; }

  if (mediaH) {
    y += GAP - 12;
    const w = Math.min(IW, Math.round(mediaH * pic.width / pic.height)), x = X + (IW - w) / 2;
    ctx.save(); rrect(ctx, x, y, w, mediaH, 28); ctx.clip(); ctx.drawImage(pic, x, y, w, mediaH); ctx.restore(); y += mediaH;
  }

  y += GAP;
  ctx.fillStyle = muted; ctx.font = `600 ${STATS}px ${font}`;
  ctx.fillText(`${p.like_count || 0} ${p.like_count === 1 ? 'like' : 'likes'}   ·   ${p.comment_count || 0} ${p.comment_count === 1 ? 'comment' : 'comments'}`, X, y + 34);

  // brand above the card, fiiyou link below it
  const link = profileUrl(p.author_username).replace(/^https?:\/\//, '');
  ctx.textAlign = 'center';
  ctx.fillStyle = ink; ctx.font = `800 64px ${font}`; ctx.fillText('fiiyou', W / 2, CY - 74);
  ctx.fillStyle = muted; ctx.font = `600 36px ${font}`; ctx.fillText(ellipsize(ctx, link, W - 200), W / 2, CY + cardH + 96);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the image'))), 'image/png'));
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

/** Story or feed: remembered while the tab is open (not stored). */
let sessionFormat = 'story';

export default function PostShareModal({ p, img, onClose, notify }) {
  const [tab, setTab] = useState('chat');
  const [format, setFormatState] = useState(sessionFormat);
  const [blob, setBlob] = useState(null); const [url, setUrl] = useState(null); const [err, setErr] = useState('');
  const [list, setList] = useState(null); const [q, setQ] = useState(''); const [note, setNote] = useState(''); const [sent, setSent] = useState({}); const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);   // { text, bad } — what the last image action did
  const [building, setBuilding] = useState(true);
  const urlRef = useRef(null);
  const fileName = `fiiyou-${p.author_username}-${String(p.id).slice(0, 6)}-${format}.png`;

  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);

  useEffect(() => {   // build the image once per format; the old one stays up until the new one is ready
    let on = true;
    setErr(''); setResult(null); setBuilding(true);
    renderPostImage(p, { avatarUrl: img[p.author_avatar_path], imageUrl: img[p.image_path], format })
      .then((b) => {
        if (!on) return;
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(b); setBlob(b); setUrl(urlRef.current);
      })
      .catch((e) => on && setErr(friendlyError(e, 'Could not create the image.')))
      .finally(() => { if (on) setBuilding(false); });
    return () => { on = false; };
  }, [p.id, format]);   // eslint-disable-line react-hooks/exhaustive-deps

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

  const send = async (f) => {
    setBusy(f.id);
    try { await sendChat(f.id, encodeSharedPost(p, note)); setSent((s) => ({ ...s, [f.id]: true })); notify(`Sent to ${f.display_name || f.username}`); }
    catch (e) { notify(friendlyError(e, 'Could not send.'), 'err'); }
    setBusy(null);
  };

  const pickFormat = (id) => { sessionFormat = id; setFormatState(id); };

  return (<div className="modal" onClick={onClose}><div className="panel mform pshare" role="dialog" aria-modal="true" aria-label="Share post" onClick={(e) => e.stopPropagation()}>
    <header className="pshead"><h3>Share post</h3><button className="ghost" onClick={onClose} aria-label="Close"><X size={16} weight="bold" aria-hidden="true" /></button></header>
    <div className="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'chat'} className={tab === 'chat' ? 'on' : ''} onClick={() => setTab('chat')}><ChatCircle size={16} weight="bold" aria-hidden="true" />Send in chat</button>
      <button role="tab" aria-selected={tab === 'image'} className={tab === 'image' ? 'on' : ''} onClick={() => setTab('image')}><ImageSquare size={16} weight="bold" aria-hidden="true" />Story image</button></div>

    {tab === 'image' && <>
      <div className="psformat" role="group" aria-label="Image format">
        {FORMATS.map((f) => (
          <button key={f.id} type="button" className={format === f.id ? 'on' : ''} aria-pressed={format === f.id} onClick={() => pickFormat(f.id)}>
            <b>{f.label}</b><small>{f.ratio}</small>
          </button>
        ))}
      </div>
      <div className="psprev" style={{ '--ps-ar': format === 'feed' ? '4 / 5' : '9 / 16' }} aria-busy={building}>
        {err ? <p className="err" role="alert">{err}</p>
          : url ? <img src={url} alt="Preview of the share image" className={building ? 'dim' : ''} />
            : <div className="boot" role="status">Making the image…</div>}
      </div>
      <div className="acts pswrap">
        <button className="primary" onClick={share} disabled={!url}><ShareNetwork size={16} weight="bold" aria-hidden="true" />Share…</button>
        <button className="ghost" onClick={download} disabled={!url}><DownloadSimple size={16} weight="bold" aria-hidden="true" />Download</button>
        <button className="ghost" onClick={copyImage} disabled={!url}><CopySimple size={16} weight="bold" aria-hidden="true" />Copy image</button>
        <button className="ghost" onClick={copyLink}><LinkSimple size={16} weight="bold" aria-hidden="true" />Copy link</button>
      </div>
      <small className={`psnote${result?.bad ? ' bad' : ''}`} role="status" aria-live="polite">
        {result
          ? <>{result.bad ? <WarningCircle size={14} weight="bold" aria-hidden="true" /> : <Check size={14} weight="bold" aria-hidden="true" />}{result.text}</>
          : canShareFile
            ? 'Share opens your phone’s share sheet: pick Instagram, then Story or Feed.'
            : 'Download or copy the image, then add it to Instagram (or any app) from your gallery.'}
      </small>
    </>}

    {tab === 'chat' && <>
      <input value={note} maxLength={200} placeholder="Add a message (optional)" onChange={(e) => setNote(e.target.value)} aria-label="Message" />
      <input value={q} placeholder="Search friends…" onChange={(e) => setQ(e.target.value)} aria-label="Search friends" />
      <div className="pslist">
        {!list ? <RowsSkeleton n={3} label="Loading friends" /> : !shown.length ? <p className="empty">{list.length ? 'No match.' : 'Add some friends to send posts to.'}</p>
          : shown.map((f) => (<div className="row" key={f.id}><Avatar src={av[f.avatar_path]} size={40} />
            <span className="link"><b>{f.display_name || f.username}</b><small>@{f.username}</small></span>
            <button className={sent[f.id] ? 'ghost sm' : 'primary sm'} disabled={busy === f.id || sent[f.id]} onClick={() => send(f)}>
              {sent[f.id] ? <><Check size={14} weight="bold" aria-hidden="true" />Sent</> : <><PaperPlaneRight size={14} weight="bold" aria-hidden="true" />Send</>}</button></div>))}
      </div>
    </>}
  </div></div>);
}
