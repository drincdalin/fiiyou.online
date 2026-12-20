import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Heart, ArrowBendUpLeft, CaretDown, CaretUp, Trash, PaperPlaneRight, X, Gif, Flag, Gavel, Prohibit } from '@phosphor-icons/react';
import { posts } from '../index.js';
import { Avatar, Rich, ago, useImages, Portal } from './shared.jsx';
import { ask } from './dialog.jsx';
import MentionInput from './MentionInput.jsx';
import { ErrorState } from './errors.jsx';
import { RowsSkeleton } from './states.jsx';
import GifPicker from './GifPicker.jsx';
import { decodeGif, encodeGif } from '../lib/gifs.js';
import { RestrictionBanner } from './useRestrictions.jsx';
import { DeleteContentModal, RestrictModal, useStaffRole } from './ModerationModals.jsx';
import { ProfileLink } from './router.jsx';

/** Comment thread of one post: likes, replies (one level deep) and @mentions. Used inside PostCard.
 *  Props: postId, postAuthorId (the post author may delete any comment), me, go(view, arg), notify, fail(err) (error toast),
 *  onDelta(n) (comment_count changed by n), onTag(tag), onReport(commentId) (opens the report form). Moderators and admins also get "Remove" (with a reason the author is emailed)
 *  and "Restrict" (stop the author from commenting for a while) on every comment that is not theirs. */
export default function Comments({ postId, postAuthorId, me, go, notify, fail, onDelta, onTag, onReport }) {
  const staff = !!useStaffRole(); const [mod, setMod] = useState(null); const [rs, setRs] = useState(null);
  const [rows, setRows] = useState(null); const [text, setText] = useState(''); const [reply, setReply] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null); const [gif, setGif] = useState(null); const [gifOpen, setGifOpen] = useState(false);
  const [openT, setOpenT] = useState(() => new Set());   // threads with more than 2 replies start collapsed
  const field = useRef(null);
  const load = useCallback(() => { setErr(null); return posts.listComments(postId).then(setRows).catch((e) => { setErr(e); setRows((x) => x || []); }); }, [postId]);   // a failed load says so (it used to look like "no comments yet")
  useEffect(() => { load(); }, [load]);
  const img = useImages((rows || []).map((c) => c.author?.avatar_path));

  const { roots, kids } = useMemo(() => {
    const k = {}; const r = [];
    for (const c of rows || []) { if (c.parent_id) (k[c.parent_id] ||= []).push(c); else r.push(c); }
    return { roots: r, kids: k };
  }, [rows]);
  const byId = useMemo(() => new Map((rows || []).map((c) => [c.id, c])), [rows]);

  const patch = (id, p) => setRows((x) => x.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const like = async (c) => {
    const on = !c.liked; patch(c.id, { liked: on, like_count: Math.max(0, c.like_count + (on ? 1 : -1)) });
    try { await posts.setCommentLike(c.id, on); } catch (e) { patch(c.id, { liked: c.liked, like_count: c.like_count }); fail(e); }
  };
  const startReply = (c) => {
    setReply({ id: c.id, username: c.author.username });
    setText((t) => (t.trim() ? t : `@${c.author.username} `));
    requestAnimationFrame(() => field.current?.focus());
  };
  const send = async (e) => {
    e.preventDefault(); const body = gif ? encodeGif(gif, text) : text.trim(); if (!body || busy) return;
    if (body.length > 500) return fail(new Error('That caption is too long for a GIF comment.'));
    setBusy(true);
    try {
      await posts.addComment(postId, body, reply?.id);
      if (reply) { const root = byId.get(reply.id)?.parent_id || reply.id; setOpenT((x) => new Set(x).add(root)); }   // show the reply that was just sent
      setText(''); setGif(null); setReply(null); await load(); onDelta?.(1); }
    catch (er) { fail(er); } finally { setBusy(false); }
  };
  const del = async (c) => {
    if (!(await ask({ title: 'Delete this comment?', message: (kids[c.id]?.length ? 'Its replies will be deleted too. ' : '') + 'This cannot be undone.', confirmLabel: 'Delete', danger: true }))) return;
    const gone = 1 + (kids[c.id]?.length || 0);   // deleting a thread root removes its replies
    try { await posts.deleteComment(c.id); if (reply?.id === c.id) setReply(null); await load(); onDelta?.(-gone); notify('Comment deleted'); } catch (e) { fail(e); }
  };

  const item = (c, isReply) => {
    const to = isReply && c.reply_to && c.reply_to !== c.parent_id ? byId.get(c.reply_to)?.author : null;   // answered another reply: name them
    const canDel = c.author.id === me.id || postAuthorId === me.id; const theirs = c.author.id !== me.id;
    const n = kids[c.id]?.length || 0; const shown = n <= 2 || openT.has(c.id);
    return (<li key={c.id} className="cm">
      <ProfileLink username={c.author.username} className="cmav" aria-label={`Open ${c.author.display_name}'s profile`}><Avatar src={img[c.author.avatar_path]} size={isReply ? 26 : 32} /></ProfileLink>
      <div className="cmmain">
        <div className="cmbubble">
          <div className="cmhead">
            <ProfileLink username={c.author.username} className="ulink cmname"><b>{c.author.display_name}</b></ProfileLink>
            {c.author.id === postAuthorId && <span className="cmop">Author</span>}
            <small className="cmmeta">@{c.author.username} · {ago(c.created_at)}</small>
            {canDel && <button type="button" className="cmdel" aria-label="Delete comment" title="Delete comment" onClick={() => del(c)}><Trash size={14} weight="bold" aria-hidden="true" /></button>}
            {theirs && !staff && onReport && <button type="button" className="cmdel" aria-label="Report comment" title="Report comment" onClick={() => onReport(c.id)}><Flag size={14} weight="bold" aria-hidden="true" /></button>}
            {theirs && staff && <><button type="button" className="cmdel" aria-label="Remove comment as moderator" title="Remove as moderator (the author is emailed the reason)" onClick={() => setMod({ type: 'post_comment', id: c.id, author: c.author.username, gone: 1 + (kids[c.id]?.length || 0) })}><Gavel size={14} weight="bold" aria-hidden="true" /></button>
              <button type="button" className="cmdel" aria-label={`Restrict @${c.author.username}`} title={`Restrict @${c.author.username} for a while`} onClick={() => setRs({ id: c.author.id, username: c.author.username })}><Prohibit size={14} weight="bold" aria-hidden="true" /></button></>}
          </div>
          {(() => { const g = decodeGif(c.body); return g
            ? <div className="cmgif"><img src={g.gif.url} width={g.gif.width} height={g.gif.height} alt="GIF" loading="lazy" decoding="async" referrerPolicy="no-referrer" />{g.note && <p className="cmtext"><Rich text={g.note} onUser={(u) => go('profile', u)} onTag={onTag} /></p>}</div>
            : <p className="cmtext"><Rich text={c.body} onUser={(u) => go('profile', u)} onTag={onTag} /></p>; })()}
        </div>
        <div className="cmactions">
          <button type="button" className={c.liked ? 'on' : ''} aria-pressed={c.liked} aria-label={c.liked ? 'Unlike comment' : 'Like comment'} onClick={() => like(c)}>
            <Heart size={15} weight={c.liked ? 'fill' : 'bold'} aria-hidden="true" />{c.like_count > 0 ? c.like_count : 'Like'}</button>
          <button type="button" onClick={() => startReply(c)}><ArrowBendUpLeft size={15} weight="bold" aria-hidden="true" />Reply</button>
          {to && <small className="cmto">to @{to.username}</small>}
        </div>
        {!isReply && n > 2 && <button type="button" className="cmmore" aria-expanded={shown}
          onClick={() => setOpenT((x) => { const y = new Set(x); if (y.has(c.id)) y.delete(c.id); else y.add(c.id); return y; })}>
          {shown ? <CaretUp size={12} weight="bold" aria-hidden="true" /> : <CaretDown size={12} weight="bold" aria-hidden="true" />}{shown ? 'Hide replies' : `View ${n} replies`}</button>}
        {!isReply && n > 0 && shown && <ul className="cmreplies">{kids[c.id].map((r) => item(r, true))}</ul>}
      </div>
    </li>);
  };

  return (<div className="comments">
    <div className="cmtop"><b>Comments</b><span className="cmcount">{rows ? rows.length : '…'}</span></div>
    {rows === null ? <RowsSkeleton n={2} label="Loading comments" /> : err && !rows.length ? <ErrorState error={err} onRetry={load} title="Could not load comments" /> : !rows.length ? <p className="cmempty">No comments yet. Start the conversation.</p>
      : <ul className="cmlist">{roots.map((c) => item(c, false))}</ul>}
    {reply && <div className="cmreplying"><span>Replying to @{reply.username}</span>
      <button type="button" aria-label="Cancel reply" onClick={() => setReply(null)}><X size={14} weight="bold" aria-hidden="true" /></button></div>}
    {gif && <div className="cmgifpick"><img src={gif.url} alt="Selected GIF" width={gif.width} height={gif.height} loading="lazy" /><span>GIF selected. Add a caption or send it.</span>
      <button type="button" aria-label="Remove GIF" onClick={() => setGif(null)}><X size={16} weight="bold" aria-hidden="true" /></button></div>}
    <RestrictionBanner scopes={['comments']} />
    <form className="inline cmform" onSubmit={send}>
      <button type="button" className="gifbtn" aria-label="Add a GIF" title="Add a GIF" aria-expanded={gifOpen} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => setGifOpen(true)}><Gif size={17} weight="bold" aria-hidden="true" /></button>
      <MentionInput inputRef={field} name="fiiyou-comment" aria-label="Comment" autoComplete="off" enterKeyHint="send" data-lpignore="true" data-1p-ignore="true" data-form-type="other" value={text} maxLength={500} placeholder="Write a comment… use @ to mention" onChange={(e) => setText(e.target.value)} />
      <button className="primary sm sendbtn" aria-label="Send comment" title="Send comment" disabled={busy || (!text.trim() && !gif)} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}><PaperPlaneRight size={16} weight="bold" aria-hidden="true" /></button>
    </form>
    {mod && <Portal><DeleteContentModal target={mod} notify={notify} onClose={() => setMod(null)} onDone={async () => { const g = mod.gone; setMod(null); if (reply?.id === mod.id) setReply(null); await load(); onDelta?.(-g); }} /></Portal>}
    {rs && <Portal><RestrictModal target={rs} preset={['comments']} notify={notify} onClose={() => setRs(null)} onDone={() => setRs(null)} /></Portal>}
    {gifOpen && <GifPicker onPick={(g) => { setGif(g); setGifOpen(false); requestAnimationFrame(() => field.current?.focus()); }} onClose={() => setGifOpen(false)} />}
  </div>);
}
