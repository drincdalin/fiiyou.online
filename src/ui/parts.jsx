import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { House, User, MapPin, ChatCircle, ShieldCheck, Heart, X, CaretLeft, CaretRight, Flag, PencilSimple, Trash, PaperPlaneRight, ImageSquare, CalendarBlank, ShareNetwork, DotsThree, Clock, ImageBroken, UsersThree, Link as LinkIcon, ArrowSquareOut, SlidersHorizontal } from '@phosphor-icons/react';
import PostShareModal from './PostShare.jsx';
import { SHARE_ORIGIN } from './storyImage.js';
import { posts, safety } from '../index.js';
import { friendlyError } from './errors.jsx';
import { Avatar, ago, Rich, useImages, FadeImg, fullDate, reducedMotion, useBackToClose, useDialog, useTouchScreen, fmtCount, Portal } from './shared.jsx';
import { ask } from './dialog.jsx';
import Comments from './Comments.jsx';
import MentionInput from './MentionInput.jsx';
import { loadPostDraft, savePostDraft, clearPostDraft } from '../lib/postDraft.js';
import { RowsSkeleton } from './states.jsx';
import PollView, { PollEditor } from './Poll.jsx';
import { restrictedMessage } from '../lib/restrictions.js';
import { RestrictionBanner, refreshRestrictions } from './useRestrictions.jsx';
import { blankOptions, optionsProblem, cleanOptions } from '../lib/pollForm.js';
import { ProfileLink } from './router.jsx';

/** Friendly text for the database's spam-guard and account-restriction errors (see spam_and_bans.sql, 0061_account_restrictions.sql). Returns null for any other error. */
export const spamMessage = (er) => {
  const r = restrictedMessage(er); if (r) { refreshRestrictions(); return r; }   // also asks again, so the notice appears at once
  const m = `${er?.message || ''} ${er?.details || ''} ${er?.hint || ''}`;
  if (m.includes('rate_limit')) return 'You are posting too fast. Wait a few minutes and try again.';
  if (m.includes('spam_duplicate')) return 'You already posted that. Try saying something new.';
  if (m.includes('spam_links')) return 'Too many links in one message. New accounts cannot post links during their first day.';
  return null;
};

/** Profile badges (assigned from the control room). Drawn as tiny pixel-art tags: the icons are 7-pixel grids rendered with crisp edges, so they match the page's pixel type. */
const PIXEL_ICONS = {
  og: ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'],      // star
  beta: ['..###..', '...#...', '...#...', '..###..', '.#.#.#.', '#######', '.#####.'],    // flask
  founder: ['#..#..#', '##.#.##', '#######', '#######', '#######', '.......', '.......'], // crown
  donor: ['.##.##.', '#######', '#######', '#######', '.#####.', '..###..', '...#...'],   // heart
};
export const BADGE_META = {
  beta: ['BETA', 'Beta tester'],
  og: ['OG', 'OG: one of the first 100 members'],
  founder: ['FOUNDER', 'Founding member'],
  donor: ['DONOR', 'Supporter'],
};
// the rarest badges lead the row
const BADGE_ORDER = ['og', 'founder', 'donor', 'beta'];
function PixelIcon({ kind }) {
  const rows = PIXEL_ICONS[kind];
  return <svg className="pb-px" viewBox="0 0 7 7" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    {rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null)))}
  </svg>;
}
export function ProfileBadges({ badges = [] }) {
  const list = BADGE_ORDER.filter((k) => (badges || []).includes(k));
  if (!list.length) return null;
  return <span className="pbadges">{list.map((k) => {
    const [label, title] = BADGE_META[k];
    return <span key={k} className={`profile-badge ${k}`} role="img" title={title} aria-label={title}><PixelIcon kind={k} /><span className="pb-txt" aria-hidden="true">{label}</span></span>;
  })}</span>;
}

/** Verified checkmark (Instagram style), coloured by the theme accent. */
export function Verified() {
  return (<svg className="vcheck" viewBox="0 0 24 24" role="img" aria-label="Verified" width="1em" height="1em"><title>Verified</title>
    <circle cx="12" cy="12" r="11" fill="#1d9bf0" />
    <path fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M7 12.4l3.4 3.4L17 8.8" /></svg>);
}

/** A photo whose file is gone (deleted, or never uploaded): said plainly, instead of a spinner that never ends. */
function Unavailable({ big = false }) {
  return (<span className="imgbad" role="img" aria-label="Photo unavailable"><ImageBroken size={big ? 44 : 30} weight="duotone" aria-hidden="true" /><b>Photo unavailable</b>{big && <small>It may have been removed.</small>}</span>);
}

/** Pop-up viewer. items: [{id, src, caption, likes, liked}]. Pass onLike to show the like button.
 *  Arrow keys, the side buttons, the thumbnails or a swipe move between photos; Esc, a tap outside or a swipe down closes;
 *  a double-click (or double-tap) likes; the next photos are preloaded; focus stays inside and goes back to where it was on close. */
export function Lightbox({ items, index, onClose, onIndex, onLike, onLikers }) {
  const n = items.length; const it = items[index];
  const root = useRef(null); const start = useRef(null); const strip = useRef(null); const opener = useRef(typeof document !== 'undefined' ? document.activeElement : null);
  useBackToClose(onClose);
  const [dy, setDy] = useState(0); const [dir, setDir] = useState(0); const [more, setMore] = useState(false); const [burst, setBurst] = useState(0);
  const step = (d) => { if (n < 2) return; setDir(d); setMore(false); onIndex((index + d + n) % n); };
  const jump = (k) => { if (k === index || k < 0 || k >= n) return; setDir(k > index ? 1 : -1); setMore(false); onIndex(k); };
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'Home' && n > 1) { e.preventDefault(); jump(0); } else if (e.key === 'End' && n > 1) { e.preventDefault(); jump(n - 1); }
      else if (e.key === 'Tab' && root.current) {   // keep Tab inside the viewer
        const a = document.activeElement; if (a !== document.body && !root.current.contains(a)) return;
        const f = [...root.current.querySelectorAll('button:not([disabled])')]; if (!f.length) return;
        if (e.shiftKey && (a === f[0] || a === document.body)) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [index, n]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // lock the page behind, move focus in, and give it back on close
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'; const op = opener.current;
    root.current?.querySelector('.lbx')?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = prev; if (op && document.contains(op)) op.focus?.({ preventScroll: true }); };
  }, []);
  const srcKey = items.map((x) => x.src || '').join('|');
  useEffect(() => {   // preload the photos you are most likely to open next
    if (n < 2) return; [1, -1, 2].forEach((d) => { const s = items[(index + d + n) % n]?.src; if (s) { const im = new Image(); im.decoding = 'async'; im.src = s; } });
  }, [index, n, srcKey]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // keep the active thumbnail in view
    const el = strip.current?.children[index]; if (el?.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [index]);
  const pdown = (e) => { if (e.target.closest('button')) return; start.current = { x: e.clientX, y: e.clientY, t: e.pointerType }; };
  const pmove = (e) => { const s = start.current; if (!s || s.t === 'mouse') return; const d = e.clientY - s.y; if (d > 8 && d > Math.abs(e.clientX - s.x)) setDy(d); };
  const pend = (e) => {
    const s = start.current; start.current = null; if (!s) return; const dx = e.clientX - s.x; const d = e.clientY - s.y;
    if (s.t !== 'mouse' && d > 110 && d > Math.abs(dx)) { onClose(); return; }
    setDy(0); if (n > 1 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(d)) step(dx < 0 ? 1 : -1);
  };
  const pcancel = () => { start.current = null; setDy(0); };
  const dbl = () => { if (!onLike || !it) return; if (!it.liked) setBurst((b) => b + 1); onLike(it); };   // double-click / double-tap toggles the like, the heart flies when it becomes liked
  if (!it) return null;
  const cap = it.caption || ''; const long = cap.length > 140 || cap.split('\n').length > 2;
  return (<div className="lb" ref={root} onClick={onClose} role="dialog" aria-modal="true" aria-label={n > 1 ? `Photo ${index + 1} of ${n}` : 'Photo'}>
    <div className="lbin" onClick={(e) => e.stopPropagation()} style={dy ? { transform: `translateY(${dy}px)`, opacity: 1 - Math.min(0.6, dy / 420), transition: 'none' } : undefined}>
      <button className="lbx ghost" onClick={onClose} aria-label="Close"><X size={18} weight="bold" aria-hidden="true" /></button>
      <div className="lbimg" onPointerDown={pdown} onPointerMove={pmove} onPointerUp={pend} onPointerCancel={pcancel} onDoubleClick={dbl} title={onLike ? (it.liked ? 'Double-click to remove your like' : 'Double-click to like') : undefined}>
        {n > 1 && <button className="arrow l" onClick={() => step(-1)} aria-label="Previous photo"><CaretLeft size={22} weight="bold" aria-hidden="true" /></button>}
        {it.src ? <FadeImg key={it.id} className={`lbpic${dir > 0 ? ' fromr' : dir < 0 ? ' froml' : ''}`} src={it.src} alt={n > 1 ? `Photo ${index + 1} of ${n}` : 'Photo'} draggable="false" />
          : it.src === null ? <div className="lbbad"><Unavailable big /></div> : <div className="lbspin" role="status" aria-label="Loading photo" />}
        {burst > 0 && <Heart key={burst} className="lbheart" size={96} weight="fill" aria-hidden="true" />}
        {n > 1 && <button className="arrow r" onClick={() => step(1)} aria-label="Next photo"><CaretRight size={22} weight="bold" aria-hidden="true" /></button>}</div>
      {n > 1 && n <= 12 && <div className="lbthumbs" ref={strip} role="group" aria-label="All photos">{items.map((x, k) => <button key={x.id} type="button" className={k === index ? 'on' : ''} aria-label={`Photo ${k + 1} of ${n}`} aria-current={k === index ? 'true' : undefined} onClick={() => jump(k)}>{x.src ? <img src={x.src} alt="" draggable="false" /> : <i className={x.src === null ? 'bad' : ''} />}</button>)}</div>}
      <div className="lbfoot">{cap && <p className={`lbcap${long && !more ? ' clamp' : ''}`}>{cap}</p>}{cap && long && <button type="button" className="lbmore" onClick={() => setMore(!more)} aria-expanded={more}>{more ? 'Show less' : 'Show more'}</button>}
        <div className="lbbar">{onLike && <button className={`like${it.liked ? ' on' : ''}`} onClick={() => onLike(it)} aria-pressed={!!it.liked} aria-label={`${it.likes} ${it.likes === 1 ? 'like' : 'likes'}`}><Heart size={16} weight={it.liked ? 'fill' : 'bold'} aria-hidden="true" /><span className="cnt">{fmtCount(it.likes)}</span></button>}{!onLike && onLikers && it.likes > 0 && <button className="like" onClick={() => onLikers(it)} aria-label={`See who liked (${it.likes})`}><Heart size={16} weight="fill" aria-hidden="true" />{it.likes}</button>}<small>{index + 1} / {n}</small></div></div>
      <span className="sronly" aria-live="polite">{n > 1 ? `Photo ${index + 1} of ${n}` : ''}</span>
    </div></div>);
}

/** Several photos of one post. Desktop: previous / next buttons appear when you hover (or focus) the photos, the mouse can drag, arrow keys work.
 *  Touch and trackpads swipe natively. Dots jump to a photo. A tap on a photo opens the big viewer. Ends do not wrap, so the buttons simply hide there. */
function PostImages({ srcs, onOpen }) {
  const box = useRef(null); const down = useRef(null); const dragged = useRef(false); const raf = useRef(0); const [i, setI] = useState(0); const iRef = useRef(0); const n = srcs.length; iRef.current = i;
  const to = (k) => { const el = box.current; if (el) el.scrollTo({ left: el.clientWidth * Math.max(0, Math.min(n - 1, k)), behavior: reducedMotion() ? 'auto' : 'smooth' }); };
  const onScroll = () => { cancelAnimationFrame(raf.current); raf.current = requestAnimationFrame(() => { const el = box.current; if (el && el.clientWidth) setI(Math.round(el.scrollLeft / el.clientWidth)); }); };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {   // a resized window or a rotated phone keeps the same photo in view
    const el = box.current; if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => { if (iRef.current) el.scrollTo({ left: el.clientWidth * iRef.current, behavior: 'auto' }); }); ro.observe(el); return () => ro.disconnect();
  }, []);
  const key = (e) => { if (e.key === 'ArrowRight') { e.preventDefault(); to(i + 1); } else if (e.key === 'ArrowLeft') { e.preventDefault(); to(i - 1); } else if (e.key === 'Home') { e.preventDefault(); to(0); } else if (e.key === 'End') { e.preventDefault(); to(n - 1); } };
  // a mouse cannot swipe, so a drag with the mouse turns the page; touch and trackpads scroll natively
  const pdown = (e) => { dragged.current = false; down.current = e.pointerType === 'mouse' && e.button === 0 ? e.clientX : null; };
  const pup = (e) => { if (down.current == null) return; const dx = e.clientX - down.current; down.current = null; if (Math.abs(dx) > 40) { dragged.current = true; to(dx < 0 ? i + 1 : i - 1); } };
  return (<div className="pimgs">
    <div className="pslides" ref={box} onScroll={onScroll} onKeyDown={key} onPointerDown={pdown} onPointerUp={pup} onPointerCancel={() => { down.current = null; }} onClickCapture={(e) => { if (dragged.current) { e.stopPropagation(); e.preventDefault(); dragged.current = false; } }}
      tabIndex={0} role="group" aria-roledescription="carousel" aria-label={`Photo ${i + 1} of ${n}. Use the left and right arrow keys to browse.`}>
      {srcs.map((u, k) => <button key={k} type="button" tabIndex={k === i ? 0 : -1} className="pimg pslide" style={u ? { '--bgimg': `url("${u}")` } : undefined} onClick={() => onOpen(k)} aria-label={`Open photo ${k + 1} of ${n}`}>
        {u ? <FadeImg src={u} alt="" loading={k <= i + 1 ? undefined : 'lazy'} draggable="false" /> : u === null ? <span className="pslideph"><Unavailable /></span> : <span className="pslideph" />}</button>)}
    </div>
    {i > 0 && <button type="button" className="arrow pnav l" onClick={() => to(i - 1)} aria-label="Previous photo"><CaretLeft size={22} weight="bold" aria-hidden="true" /></button>}
    {i < n - 1 && <button type="button" className="arrow pnav r" onClick={() => to(i + 1)} aria-label="Next photo"><CaretRight size={22} weight="bold" aria-hidden="true" /></button>}
    <span className="pcount" aria-hidden="true">{i + 1}/{n}</span>
    <div className="pdots">{srcs.map((_, k) => <button type="button" key={k} tabIndex={-1} className={k === i ? 'on' : ''} onClick={() => to(k)} aria-label={`Go to photo ${k + 1}`} aria-current={k === i ? 'true' : undefined}><i /></button>)}</div>
  </div>);
}

/** Right-click menu on a post (mouse). Keyboard and touch people use the normal like button; this is a shortcut, not the only way. */
function PostContextMenu({ x, y, liked, onLike, onCopy, onOpen, onClose }) {
  const box = useRef(null); const [pos, setPos] = useState(null);
  useLayoutEffect(() => { const el = box.current; if (!el) return; setPos({ left: Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)) }); }, [x, y]);
  useEffect(() => {
    const items = () => [...(box.current?.querySelectorAll('[role="menuitem"]') || [])]; items()[0]?.focus();
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = items(); const at = l.indexOf(document.activeElement); e.preventDefault(); l[(at + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); }
    };
    const away = (e) => { if (!box.current?.contains(e.target)) onClose(); };
    addEventListener('keydown', key); addEventListener('pointerdown', away, true); addEventListener('scroll', onClose, true); addEventListener('blur', onClose);
    return () => { removeEventListener('keydown', key); removeEventListener('pointerdown', away, true); removeEventListener('scroll', onClose, true); removeEventListener('blur', onClose); };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (fn) => () => { onClose(); fn(); };
  return (<div className="pctx" role="menu" aria-label="Post options" ref={box} style={pos || { left: x, top: y, visibility: 'hidden' }} onContextMenu={(e) => e.preventDefault()}>
    <button type="button" role="menuitem" onClick={pick(onLike)}><Heart size={18} weight={liked ? 'regular' : 'fill'} aria-hidden="true" />{liked ? 'Remove like' : 'Like post'}</button>
    <button type="button" role="menuitem" onClick={pick(onCopy)}><LinkIcon size={18} weight="bold" aria-hidden="true" />Copy link to post</button>
    <button type="button" role="menuitem" onClick={pick(onOpen)}><ArrowSquareOut size={18} weight="bold" aria-hidden="true" />Open post</button>
  </div>);
}

export function PostCard({ p, me, img, go, onChange, onDelete, notify, expanded = false }) {
  const [edit, setEdit] = useState(false); const [body, setBody] = useState(p.body); const [title, setTitle] = useState(p.title || '');
  const [open, setOpen] = useState(expanded); const [zoom, setZoom] = useState(false); const [rep, setRep] = useState(false); const [repC, setRepC] = useState(null); const [shr, setShr] = useState(false); const [menu, setMenu] = useState(false); const [zi, setZi] = useState(0); const touch = useTouchScreen(); const tapT = useRef(0); const cardTap = useRef({ t: 0, x: 0, y: 0 }); const [burst, setBurst] = useState(0); const [ctx, setCtx] = useState(null); const [pop, setPop] = useState(false); const [menuPos, setMenuPos] = useState(null); const [full, setFull] = useState(expanded); const moreBtn = useRef(null); const menuBox = useRef(null);
  useEffect(() => {   // the post menu: Esc closes it and hands focus back, arrows move between items, the first item is focused on open
    if (!menu) return undefined; const items = () => [...(menuBox.current?.querySelectorAll('[role="menuitem"]') || [])]; requestAnimationFrame(() => items()[0]?.focus({ preventScroll: true }));
    const wide = () => window.matchMedia('(min-width: 701px)').matches; const away = () => { if (wide()) setMenu(false); };   // the desktop popover is pinned to the button, so it closes when the page moves under it
    const k = (e) => { if (e.key === 'Escape') { e.preventDefault(); setMenu(false); moreBtn.current?.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const l = items(); if (!l.length) return; e.preventDefault(); const at = l.indexOf(document.activeElement); l[(at + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } };
    addEventListener('keydown', k); addEventListener('scroll', away, true); addEventListener('resize', away);
    return () => { removeEventListener('keydown', k); removeEventListener('scroll', away, true); removeEventListener('resize', away); };
  }, [menu]);
  const openMenu = () => {   // desktop: the popover opens under the button (or above it when there is no room); phones draw a bottom sheet and ignore these numbers
    if (menu) { setMenu(false); return; }
    const r = moreBtn.current?.getBoundingClientRect(); const h = 3 * 46 + 16;
    if (r) setMenuPos({ '--mr': `${Math.max(12, window.innerWidth - r.right)}px`, '--mt': `${r.bottom + 8 + h > window.innerHeight - 8 ? Math.max(8, r.top - 8 - h) : r.bottom + 8}px` });
    setMenu(true);
  };
  const extra = p.extra_images || []; const xi = useImages(extra); const own = p.author_id === me.id; const fail = (e) => notify(spamMessage(e) || e.message || 'Something went wrong', 'err');
  const like = async () => { const on = !p.liked; if (on) { setPop(true); setTimeout(() => setPop(false), 600); } onChange({ ...p, liked: on, like_count: p.like_count + (on ? 1 : -1) }); try { await posts.setLike(p.id, on); } catch (e) { onChange(p); fail(e); } };
  const likeNow = () => { like(); if (!p.liked) setBurst((b) => b + 1); };   // toggles; the heart only flies when the post becomes liked
  // Touch: a single tap opens the photo (after a short wait to see whether a second tap follows), a double tap likes / unlikes. Mouse: a click opens at once.
  const imgTap = (k) => {
    if (!touch) { setZi(k); setZoom(true); return; }
    if (tapT.current) { clearTimeout(tapT.current); tapT.current = 0; likeNow(); return; }
    tapT.current = setTimeout(() => { tapT.current = 0; setZi(k); setZoom(true); }, 260);
  };
  useEffect(() => () => clearTimeout(tapT.current), []);
  const copyLink = async () => { try { await navigator.clipboard.writeText(`${SHARE_ORIGIN}/post/${p.id}`); notify('Link copied'); } catch { notify('Could not copy the link', 'err'); } };
  const save = async () => { try { const r = await posts.updatePost(p.id, { body, title: p.kind === 'event' ? title : undefined }); onChange({ ...p, body: r.body, title: r.title, edited_at: r.edited_at }); setEdit(false); notify('Post updated'); } catch (e) { fail(e); } };
  const dropImg = async () => { try { await posts.updatePost(p.id, { body: p.body }, { removeImage: true, oldImage: p.image_path, oldExtras: extra }); onChange({ ...p, image_path: null, extra_images: [] }); } catch (e) { fail(e); } };
  const del = async () => { if (!(await ask({ title: 'Delete this post?', message: 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return; try { await posts.deletePost(p.id, p.image_path, extra); window.dispatchEvent(new CustomEvent('fiiyou:postgone', { detail: p.id })); onDelete(p.id); notify('Post deleted'); } catch (e) { fail(e); } };
  const src = img[p.image_path]; const longText = (p.body || '').length > 360 || (p.body || '').split('\n').length > 7;
  return (<article data-pid={p.id} className={`post${p.author_official ? ' official' : ''}`}
    onClick={touch ? (e) => {   // double-tap on the card itself (photos have their own handler above); done by timing because phones do not all send a double-click event
      if (!e.currentTarget.contains(e.target) || e.target.closest('a, button, input, textarea, select, .pimgs, .pimg, .pmenu')) return;
      const now = Date.now(); const l = cardTap.current;
      if (now - l.t < 320 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 40) { cardTap.current = { t: 0, x: 0, y: 0 }; likeNow(); } else cardTap.current = { t: now, x: e.clientX, y: e.clientY };
    } : undefined}
    onContextMenu={touch ? undefined : (e) => { if (!e.currentTarget.contains(e.target) || e.target.closest('a, input, textarea, select') || window.getSelection()?.toString()) return; e.preventDefault(); setCtx({ x: e.clientX, y: e.clientY }); }}>
    <header><ProfileLink username={p.author_username} className="who"><Avatar src={img[p.author_avatar_path]} />
      <span><b>{p.author_display_name}{p.author_official && <Verified />}</b><small>@{p.author_username} · <time dateTime={p.created_at} title={fullDate(p.created_at)}>{ago(p.created_at)}</time>{p.edited_at && ' · edited'}</small></span></ProfileLink>
      {!edit && <div className="pmenuwrap"><button ref={moreBtn} className="ghost pmore" onClick={openMenu} aria-label="More options" aria-haspopup="menu" aria-expanded={menu}><DotsThree size={22} weight="bold" aria-hidden="true" /></button></div>}</header>
    {menu && <Portal><div className="pmenuback" onClick={() => setMenu(false)} /><div className="pmenu" role="menu" aria-label="Post options" ref={menuBox} style={menuPos || undefined}>
      <button role="menuitem" onClick={() => { setMenu(false); copyLink(); }}><LinkIcon size={19} weight="bold" aria-hidden="true" />Copy link</button>
      {own ? <><button role="menuitem" onClick={() => { setMenu(false); setEdit(true); }}><PencilSimple size={19} weight="bold" aria-hidden="true" />Edit post</button>
        <button role="menuitem" className="danger" onClick={() => { setMenu(false); del(); }}><Trash size={19} weight="bold" aria-hidden="true" />Delete post</button></>
        : <button role="menuitem" className="danger" onClick={() => { setMenu(false); setRep(true); }}><Flag size={19} weight="bold" aria-hidden="true" />Report post</button>}</div></Portal>}
    <div className={`pmain${p.image_path && src ? ' has' : ''}`}>
      {p.image_path && (extra.length ? <PostImages srcs={[src, ...extra.map((x) => xi[x])]} onOpen={imgTap} />
        : src === undefined ? <div className="pimg pimgph" aria-hidden="true" />   // still fetching the link
        : src === null ? <div className="pimg pimgbad"><Unavailable big /></div>    // the file is gone
        : <button className="pimg" style={{ '--bgimg': `url("${src}")` }} onClick={() => imgTap(0)} aria-label="Open photo"><FadeImg src={src} alt="" loading="lazy" /></button>)}
      {burst > 0 && <Heart key={burst} className="pburst" size={88} weight="fill" aria-hidden="true" />}
      <div className="ptext">
        {p.kind === 'event' && <div className="evmeta"><CalendarBlank size={14} weight="bold" aria-hidden="true" />{new Date(p.event_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{p.event_place && ` · ${p.event_place}`}</div>}
        {p.place_name && <div className="chipline"><MapPin size={14} weight="bold" aria-hidden="true" />At {p.place_name}</div>}
        {edit ? (<div className="editbox">{p.kind === 'event' && <input value={title} maxLength={100} placeholder="Title" onChange={(e) => setTitle(e.target.value)} />}
          <MentionInput as="textarea" rows="3" maxLength={1000} autoFocus value={body} onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && body.trim()) { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); setEdit(false); setBody(p.body); setTitle(p.title || ''); } }} />
          <small className="hint">Ctrl + Enter saves, Esc cancels</small>
          <div className="acts"><button className="primary sm" disabled={!body.trim()} onClick={save}>Save</button><button className="ghost sm" onClick={() => { setEdit(false); setBody(p.body); setTitle(p.title || ''); }}>Cancel</button>
            {p.image_path && <button className="ghost sm" onClick={dropImg}>{extra.length ? 'Remove images' : 'Remove image'}</button>}</div></div>)
          : <>{p.title && <h2 className="ptl">{p.title}</h2>}<p className={`pre${longText && !full ? ' clamp' : ''}`}><Rich plain text={p.body} onUser={(u) => go('profile', u)} onTag={(t) => go('tag', t)} /></p>
            {longText && <button type="button" className="pmorebtn" onClick={() => setFull(!full)} aria-expanded={full}>{full ? 'Show less' : 'Show more'}</button>}</>}
      </div>
    </div>
    {p.kind === 'ask' && p.poll && <PollView p={p} me={me} onChange={onChange} fail={fail} />}
    <footer><button className={`like${p.liked ? ' on' : ''}${pop ? ' pop' : ''}`} onClick={like} aria-pressed={!!p.liked} aria-label={`${p.like_count} ${p.like_count === 1 ? 'like' : 'likes'}`}><Heart size={16} weight={p.liked ? 'fill' : 'bold'} aria-hidden="true" /><span className="cnt">{fmtCount(p.like_count)}</span></button>
      <button className="ghost sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${p.comment_count} ${p.comment_count === 1 ? 'comment' : 'comments'}`}><ChatCircle size={16} weight="bold" aria-hidden="true" /><span className="lbl">Comments</span><span className="cnt">{fmtCount(p.comment_count)}</span></button>
      {p.visibility !== 'friends' && <button className="ghost sm pshare" onClick={() => setShr(true)} aria-label="Share"><ShareNetwork size={16} weight="bold" aria-hidden="true" /><span className="lbl">Share</span></button>}</footer>
    {open && <Comments postId={p.id} postAuthorId={p.author_id} me={me} go={go} notify={notify} fail={fail} onTag={(t) => go('tag', t)} onReport={setRepC}
      onDelta={(d) => onChange({ ...p, comment_count: Math.max(0, p.comment_count + d) })} />}
    {zoom && <Portal><Lightbox items={[{ id: p.id, src, caption: p.body, likes: p.like_count, liked: p.liked }, ...extra.map((x) => ({ id: `${p.id}:${x}`, src: xi[x], caption: p.body, likes: p.like_count, liked: p.liked }))]} index={zi} onClose={() => setZoom(false)} onIndex={setZi} onLike={() => like()} /></Portal>}
    {rep && <Portal><ReportModal target={{ type: 'post', id: p.id }} onClose={() => setRep(false)} notify={notify} /></Portal>}
    {repC && <Portal><ReportModal target={{ type: 'post_comment', id: repC }} onClose={() => setRepC(null)} notify={notify} /></Portal>}
    {ctx && <Portal><PostContextMenu x={ctx.x} y={ctx.y} liked={!!p.liked} onLike={likeNow} onCopy={copyLink} onOpen={() => go('post', p.id)} onClose={() => setCtx(null)} /></Portal>}
    {shr && <Portal><PostShareModal p={p} img={img} photos={[p.image_path, ...(p.extra_images || [])]} onClose={() => setShr(false)} notify={notify} /></Portal>}
  </article>);
}

/** Likes list: a bottom sheet on phones (swipe down or tap outside to close), a small centred card on desktop.
 *  load() -> [{ id, username, display_name, avatar_path, is_official }], newest like first. Only the owner of the content gets to open it. */
export function LikersModal({ load, go, onClose }) {
  const [rows, setRows] = useState(null); const [err, setErr] = useState(''); const [dy, setDy] = useState(0); const y0 = useRef(null);
  useEffect(() => { let on = true; load().then((r) => on && setRows(r || [])).catch((e) => on && setErr(friendlyError(e, 'Could not load the list.'))); return () => { on = false; }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {   // Esc closes only this sheet (not the photo viewer behind it); the viewer's arrow keys are paused while it is open
    const key = (e) => { if (e.key === 'Escape') onClose(); if (['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) { e.stopImmediatePropagation(); e.preventDefault(); } };
    const prev = document.body.style.overflow; addEventListener('keydown', key, true); document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', key, true); document.body.style.overflow = prev; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const img = useImages((rows || []).map((r) => r.avatar_path));
  const down = (e) => { y0.current = e.touches[0].clientY; };
  const move = (e) => { if (y0.current != null) setDy(Math.max(0, e.touches[0].clientY - y0.current)); };
  const up = () => { y0.current = null; if (dy > 90) onClose(); else setDy(0); };
  return (<div className="modal likesheet" onClick={onClose}><div className="panel likepanel" role="dialog" aria-modal="true" aria-label="Likes" onClick={(e) => e.stopPropagation()} style={dy ? { transform: `translateY(${dy}px)`, transition: 'none' } : undefined}>
    <div className="likehead" onTouchStart={down} onTouchMove={move} onTouchEnd={up}><i className="grab" aria-hidden="true" />
      <h3>Likes{rows && rows.length > 0 && <small>{rows.length}</small>}</h3>
      <button className="ghost likex" onClick={onClose} aria-label="Close"><X size={18} weight="bold" aria-hidden="true" /></button></div>
    {err ? <p className="err likemsg">{err}</p> : !rows ? <RowsSkeleton n={3} label="Loading likes" /> : !rows.length ? <p className="muted likemsg">No likes yet.</p>
      : <ul className="likelist">{rows.map((r) => (<li key={r.id}><ProfileLink username={r.username} className="likerow" onNavigate={onClose}><Avatar src={img[r.avatar_path]} size={44} />
        <span><b>{r.display_name}{r.is_official && <Verified />}</b><small>@{r.username}</small></span></ProfileLink></li>))}</ul>}
  </div></div>);
}

export function ReportModal({ target, onClose, notify }) {
  const dlg = useRef(null); useDialog(dlg, onClose);
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [cat, setCat] = useState('spam');
  const place = target.type === 'place';           // places use a category + optional details (submit_report); everything else keeps the free-text report
  const send = async (e) => { e.preventDefault(); setBusy(true);
    try { if (place) await safety.reportContent('place', target.id, cat, reason.trim()); else await safety.report(target.type, target.id, reason.trim()); notify('Report sent. Thank you.'); onClose(); }
    catch (er) { const m = `${er?.message || ''}`; notify(m.includes('rate_limit') ? 'Too many reports. Try again later.' : er?.code === '23505' ? 'You already reported this. We will review it.' : m.includes('cannot_report_own') ? 'This is your own place.' : 'Could not send the report.', 'err'); setBusy(false); } };
  return (<div className="modal" onClick={onClose}><form className="panel mform" role="dialog" aria-modal="true" aria-label="Report" ref={dlg} onClick={(e) => e.stopPropagation()} onSubmit={send}>
    <h3>Report</h3><p className="muted">Tell us what is wrong. Reports are reviewed by the operator.</p>
    {place && <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Reason">{safety.REPORT_CATEGORIES.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</select>}
    <textarea autoFocus required={!place || cat === 'other'} rows="3" maxLength={500} placeholder={place ? 'Details (optional unless “Something else”)' : 'What is the problem?'} value={reason} onChange={(e) => setReason(e.target.value)} />
    <div className="acts"><button className="primary" disabled={busy || (place ? cat === 'other' && !reason.trim() : !reason.trim())}>Send report</button><button type="button" className="ghost" onClick={onClose}>Cancel</button></div></form></div>);
}

/** One composer for posts, questions and events. Stays one line until you focus it. fixedPlace = place id when posting from a map place.
 *  Up to 4 photos. The text is kept as a draft in this browser while you type, and "Publish later" schedules the post. */
export function Composer({ me, places = [], fixedPlace = null, onPosted, notify }) {
  const blank = { body: '', kind: 'status', visibility: 'public', place: fixedPlace || '', title: '', when: '', where: '', poll: false, options: blankOptions(), multi: false, hours: '' };
  const scope = fixedPlace ? `place:${fixedPlace}` : 'home';
  const [f, setF] = useState(blank); const [files, setFiles] = useState([]); const [later, setLater] = useState(''); const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false); const [open, setOpen] = useState(false); const [more, setMore] = useState(false); const [restored, setRestored] = useState(false); const [schedVer, setSchedVer] = useState(0);
  const ev = f.kind === 'event'; const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const formRef = useRef(null); const uid = useId(); const optId = `${uid}-opt`; const laterId = `${uid}-later`; const whenId = `${uid}-when`; const whereId = `${uid}-where`;
  const pristine = !f.body.trim() && !f.title.trim() && !files.length && !later && !cleanOptions(f.options).length;   // nothing typed or chosen yet
  const expanded = open || !pristine;                                              // so an empty composer can fold back up, whatever was clicked inside it
  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);
  useEffect(() => {   // bring back an unfinished draft of this composer
    const d = loadPostDraft(me.id, scope); if (!d) return;
    setF((x) => { const kind = fixedPlace && d.kind === 'event' ? 'status' : d.kind || x.kind; return { ...x, ...d, kind, poll: kind === 'ask', place: fixedPlace || d.place || '' }; }); setRestored(true); setOpen(true);
  }, [me.id, scope]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => savePostDraft(me.id, scope, f), 400); return () => clearTimeout(t); }, [f, me.id, scope]);
  const take = (list) => {   // from the picker, a drop or a paste
    const all = Array.from(list || []); const add = all.filter((x) => x.type.startsWith('image/'));
    if (!add.length) { if (all.length) notify('Only photos can be attached.', 'err'); return; }
    if (files.length + add.length > posts.MAX_IMAGES) notify(`Up to ${posts.MAX_IMAGES} photos per post.`, 'err');
    setFiles((cur) => [...cur, ...add].slice(0, posts.MAX_IMAGES)); setOpen(true);
  };
  const addFiles = (e) => { const l = Array.from(e.target.files || []); e.target.value = ''; take(l); };
  const hasFiles = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const discard = () => { clearPostDraft(me.id, scope); setF({ ...blank, kind: f.kind, visibility: f.visibility, poll: f.kind === 'ask' }); setRestored(false); };
  /** Back to the one-line box. Only ever called when nothing has been written, so nothing is lost. The Post / Question / Event choice goes back to Post. */
  const fold = () => { setOpen(false); setMore(false); setLater(''); setRestored(false); setF((x) => ({ ...x, body: '', title: '', when: '', where: '', kind: 'status', poll: false, options: blankOptions(), multi: false, hours: '' })); };
  useEffect(() => {   // a click or tap anywhere else folds an empty composer
    if (!open || !pristine) return undefined;
    const away = (e) => { if (formRef.current && !formRef.current.contains(e.target)) fold(); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [open, pristine]);   // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = [['status', 'Post'], ['ask', 'Question'], ...(fixedPlace ? [] : [['event', 'Event']])];
  const kindKeys = (e) => { const n = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (!n) return; e.preventDefault(); const at = kinds.findIndex(([k]) => k === f.kind); const next = kinds[(at + n + kinds.length) % kinds.length][0]; setF({ ...f, kind: next, poll: next === 'ask' }); requestAnimationFrame(() => e.currentTarget.querySelector('[aria-checked="true"]')?.focus()); };
  const minLater = () => { const d = new Date(Date.now() + 2 * 60000); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const submit = async (e) => { e.preventDefault(); if (busy) return;
    const when = later ? new Date(later) : null;
    if (when && (Number.isNaN(+when) || +when < Date.now() + 60000)) return notify('Pick a time in the future.', 'err');
    if (when && ev && +when > +new Date(f.when)) return notify('The post should go out before the event starts.', 'err');
    const withPoll = f.kind === 'ask' && f.poll;
    if (withPoll) { const bad = optionsProblem(f.options); if (bad) return notify(bad, 'err'); }
    setBusy(true);
    try { const data = { body: f.body, kind: f.kind, title: ev ? f.title : null, eventAt: ev ? new Date(f.when).toISOString() : null, eventPlace: ev ? f.where || null : null,
        visibility: f.visibility, placeId: fixedPlace || f.place || null, localityId: me.locality_id, imageFiles: files,
        poll: withPoll ? { options: cleanOptions(f.options), multi: f.multi, hours: f.hours || null } : null };
      if (when) await posts.schedulePost({ ...data, publishAt: when }); else await posts.createPost(data);
      clearPostDraft(me.id, scope); setRestored(false);
      setF({ ...blank, kind: f.kind, visibility: f.visibility, poll: f.kind === 'ask' }); setFiles([]); setLater(''); setOpen(false);
      if (when) { setSchedVer((v) => v + 1); notify(`Scheduled for ${when.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`); } else { onPosted(); notify(ev ? 'Event published' : 'Posted'); }
    } catch (er) { notify(er.message === 'too_many_scheduled' ? 'You can have up to 20 scheduled posts.' : spamMessage(er) || er.message || 'Could not post', 'err'); } setBusy(false); };
  return (<>
    <form ref={formRef} className={`composer panel${expanded ? ' open' : ''}${drag ? ' drag' : ''}`} onSubmit={submit}
      onKeyDown={(e) => { if (e.key === 'Escape' && pristine && open) { e.preventDefault(); fold(); document.activeElement?.blur?.(); } }}
      onBlur={(e) => { const next = e.relatedTarget; if (pristine && open && next && !e.currentTarget.contains(next)) fold(); }}
      onDragOver={(e) => { if (hasFiles(e)) { e.preventDefault(); setDrag(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
      onDrop={(e) => { if (hasFiles(e)) { e.preventDefault(); setDrag(false); take(e.dataTransfer.files); } }}
      onPaste={(e) => { const fl = Array.from(e.clipboardData?.files || []); if (fl.length) { e.preventDefault(); take(fl); } }}>
      <RestrictionBanner scopes={['posts']} />
      {drag && <div className="dropnote" aria-hidden="true"><ImageSquare size={28} weight="bold" />Drop photos to attach</div>}
      {expanded && <div className="ckind" role="radiogroup" aria-label="What are you posting?" onKeyDown={kindKeys}>
        {kinds.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} tabIndex={f.kind === k ? 0 : -1} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k, poll: k === 'ask' })}>{l}</button>)}</div>}
      {ev && <input className="ctitle" placeholder="Event title" aria-label="Event title" maxLength={100} required value={f.title} onChange={set('title')} />}
      <MentionInput as="textarea" rows={expanded ? 3 : 1} maxLength={1000} required placeholder={ev ? 'Details' : f.kind === 'ask' ? 'Ask your neighbours…' : "What's happening?"} aria-label={ev ? 'Event details' : f.kind === 'ask' ? 'Your question' : 'Write a post'} value={f.body} onFocus={() => setOpen(true)} onChange={set('body')}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); if (f.body.trim() && !busy) e.currentTarget.form?.requestSubmit(); } }} />
      {restored && <small className="draftnote">Draft restored. <button type="button" className="link" onClick={discard}>Discard</button></small>}
      {expanded && <>
        {f.kind === 'ask' && (f.poll ? <><PollEditor value={f} onChange={(v) => setF({ ...f, options: v.options, multi: v.multi, hours: v.hours })} />
          <button type="button" className="link pollswitch" onClick={() => setF({ ...f, poll: false })}>Ask an open question instead (no answers)</button></>
          : <button type="button" className="ghost sm pollswitch" onClick={() => setF({ ...f, poll: true })}>Add answers to vote on</button>)}
        {ev && <div className="cgrid">
          <div className="cf"><label htmlFor={whenId}>Starts</label><input id={whenId} type="datetime-local" required value={f.when} onChange={set('when')} /></div>
          <div className="cf"><label htmlFor={whereId}>Where</label><input id={whereId} placeholder="Where is it?" maxLength={120} value={f.where} onChange={set('where')} /></div></div>}
        {previews.length > 0 && <div className="cthumbs">{previews.map((u, i) => <span key={u} className="cthumb"><img src={u} alt="" /><button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X size={12} weight="bold" aria-hidden="true" /></button></span>)}</div>}
        {more && <div className="cgrid copts" id={optId}>
          <div className="cf"><label htmlFor={`${uid}-vis`}>Who can see it</label><select id={`${uid}-vis`} value={f.visibility} onChange={set('visibility')}><option value="public">Everyone</option><option value="friends">Friends only</option></select></div>
          {!fixedPlace && !ev && places.length > 0 && <div className="cf"><label htmlFor={`${uid}-place`}>Place</label><select id={`${uid}-place`} value={f.place} onChange={set('place')}><option value="">No place</option>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
          <div className="cf cf-wide"><label htmlFor={laterId}>Publish later</label>
            <div className="cf-inline"><input id={laterId} type="datetime-local" min={minLater()} value={later} onChange={(e) => setLater(e.target.value)} />{later && <button type="button" className="ghost sm" onClick={() => setLater('')}>Post now</button>}</div>
            <small>Leave it empty to post right away.</small></div></div>}
        <div className="cfoot">
          <div className="cfoot-l">
            <label className={`filebtn cbtn${files.length >= posts.MAX_IMAGES ? ' off' : ''}`}><ImageSquare size={18} weight="bold" aria-hidden="true" />{files.length ? `Photos ${files.length}/${posts.MAX_IMAGES}` : 'Photo'}<input type="file" accept="image/*" multiple disabled={files.length >= posts.MAX_IMAGES} onChange={addFiles} /></label>
            <button type="button" className="ghost cbtn" aria-expanded={more} aria-controls={more ? optId : undefined} onClick={() => setMore(!more)}><SlidersHorizontal size={18} weight="bold" aria-hidden="true" />Options</button></div>
          <div className="cfoot-r">
            {f.body.length > 800 && <small className={`ccount${f.body.length >= 980 ? ' hot' : ''}`} aria-live="polite">{f.body.length}/1000</small>}
            <button className="primary cpost" title="Ctrl + Enter" disabled={!f.body.trim() || (f.kind === 'ask' && f.poll && !!optionsProblem(f.options))} aria-busy={busy || undefined}>{later ? 'Schedule' : ev ? 'Publish' : 'Post'}</button></div></div></>}
    </form>
    {!fixedPlace && <ScheduledList version={schedVer} notify={notify} />}
  </>);
}

/** "Scheduled (2)": the posts waiting for their time, with a way to cancel each. Only the author ever sees this. */
function ScheduledList({ version, notify }) {
  const [rows, setRows] = useState([]); const [open, setOpen] = useState(false);
  const load = () => posts.listScheduled().then(setRows).catch(() => {});
  useEffect(() => { load(); }, [version]);
  useEffect(() => { addEventListener('fiiyou:published', load); return () => removeEventListener('fiiyou:published', load); }, []);
  if (!rows.length) return null;
  const cancel = async (r) => { if (!(await ask({ title: 'Cancel this scheduled post?', message: 'It will not be published and is deleted.', confirmLabel: 'Cancel post', danger: true }))) return;
    try { await posts.cancelScheduled(r); load(); notify('Scheduled post cancelled'); } catch (e) { notify(e.message || 'Could not cancel', 'err'); } };
  return (<div className="panel schedlist"><button type="button" className="ghost sm" aria-expanded={open} onClick={() => setOpen(!open)}><Clock size={16} weight="bold" aria-hidden="true" />Scheduled ({rows.length})</button>
    {open && <ul>{rows.map((r) => <li key={r.id}><span><b>{new Date(r.publish_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</b>{(r.image_path ? ' · 📷' : '')}<br /><small>{r.title || r.body.slice(0, 80)}</small></span>
      <button type="button" className="ghost sm danger" onClick={() => cancel(r)}>Cancel</button></li>)}</ul>}</div>);
}

/** Navbar icons (Phosphor; they use currentColor so active/hover colours just work). */
const NAV_ICONS = { home: House, profile: User, map: MapPin, messages: ChatCircle, people: UsersThree, admin: ShieldCheck };
export function NavIcon({ name, active }) {
  const Icon = NAV_ICONS[name];
  return <Icon className={`navic navic-${name}`} size="1.4em" weight={active ? 'fill' : 'regular'} aria-hidden="true" />;
}
