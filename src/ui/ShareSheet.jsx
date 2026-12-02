import { useSheetDrag } from './shared.jsx';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ShareNetwork, DownloadSimple, LinkSimple, CopySimple, X, Check, WarningCircle } from '@phosphor-icons/react';
import { renderPromo, availablePromos, promoShareText } from './promoImage.js';
import {
  renderSayHiCard, sayHiPalette, SAY_HI_CARD, DEFAULT_SAY_HI_BACKGROUND,
} from './shareCards/sayHi.js';
import {
  SAY_FONTS, resolveSayFont, normaliseSayFont, saveSayFont, profileTypeface,
} from './shareCards/sayHiFont.js';
import { MUSIC_BACKGROUND_MODES, MUSIC_MONO_TINTS } from './shareCards/music.js';
import {
  reduceStickerEdits, sayHiStickerState, selectedSticker, stickerHeight, nudgeFor,
} from './shareCards/sayHiStickerEdits.js';
import { updateTheme } from '../api/profiles.js';
import { profileUrl, renderStory, SHARE_FORMATS } from './storyImage.js';
import { cleanPhoneLayout, cleanPhoneTheme } from '../lib/phoneLayout.js';
import { stickerModel } from './stickerAnchor.js';
import { supabase } from '../lib/client.js';
import { signedUrls } from '../api/media.js';
import './ShareSheet.css';
import { friendlyError } from './errors.jsx';

/**
 * Share sheet: pick a card style and a format, see it, then share, copy or save it.
 *
 * <ShareSheet
 *   data={{ profile, theme, avatarSrc, bgSrc, music, interests, cards, photos, topFriends, guestbook, stickers, slug, fontFamily }}
 *   onClose={() => setShareOpen(false)} />
 *
 * `data` is exactly what you already pass to renderStory().
 * Colours come from the app theme variables (--g1, --ink, --accent ...), so it matches whatever theme the person uses.
 */

/** Keeps the same `data` object while its fields are unchanged, so an inline `data={{...}}` in the parent does not re-render the image on every parent render. */
function useStableData(data) {
  const ref = useRef(data);
  const prev = ref.current;
  const a = Object.keys(data), b = Object.keys(prev);
  if (a.length !== b.length || a.some((k) => prev[k] !== data[k])) ref.current = data;
  return ref.current;
}

const FOCUSABLE = 'button:not(:disabled), select:not(:disabled), [href], [tabindex]:not([tabindex="-1"])';

/** The names of the six mono tints, keyed by the colours themselves so the picker
 *  and the card cannot drift: a tint the card adds without a name falls back to
 *  "Tint 7". (The names are the card's own, from MUSIC_MONO_TINTS in music.js.) */
const MUSIC_TINT_NAMES = Object.freeze({
  '#1b1e24': 'Ink',
  '#2f5d8a': 'Deep blue',
  '#b8792b': 'Warm amber',
  '#6e1f2b': 'Oxblood',
  '#24503a': 'Forest',
  '#3a4450': 'Slate',
});

/** How each of the card's two fields is offered here. The list of modes is the
 *  card's (MUSIC_BACKGROUND_MODES); only the words are the sheet's. */
const MUSIC_MODE_COPY = Object.freeze({
  cover: ['Cover', 'The cover', 'The album cover, blurred, behind the track.'],
  mono: ['Mono', 'One colour', 'The cover in grey, tinted with one of six colours.'],
});

export default function ShareSheet({ data: incoming, onClose }) {
  const data = useStableData(incoming);
  const slug = data.slug || data.profile.username;

  const options = useMemo(
    () => [
      ...availablePromos({ music: data.music, topFriends: data.topFriends || [], guestbook: data.guestbook || [] }),
      { id: 'phone', label: 'Phone', hint: 'Your profile as it looks on a phone.' },
    ],
    [data.music, data.topFriends, data.guestbook],
  );

  // Derived, so a selection that stops being available (e.g. the last guestbook message is deleted) falls back by itself.
  const [picked, setPicked] = useState(null);
  const template = options.some((o) => o.id === picked) ? picked : options[0]?.id || 'card';
  const [guestIndex, setGuestIndex] = useState(0);
  const guestCount = data.guestbook?.length || 0;
  const safeGuest = guestIndex < guestCount ? guestIndex : 0;

  // Share cards are Stories only for now: the 4:5 feed option stays visible but disabled,
  // so a remembered choice can never build a format that does not exist yet. The full
  // profile export is as tall as the page itself, so it has no 4:5 version either.
  const feedable = template !== 'full';
  const fmt = 'story';

  // The "say hi" face, kept in profiles.theme (migration 0065) and read from this device only for a
  // profile saved before it. The "@handle" line has no control: it prints the profile's own font.
  const [sayFont, setSayFont] = useState(() => resolveSayFont(data.theme, slug).font);
  const typeface = useMemo(() => profileTypeface(data.theme, data.fontFamily), [data.theme, data.fontFamily]);

  // The field of this share: accent, the person's card colour, or both (the profile's two colours).
  // Per share, not saved: the card is the only thing it changes.
  const [background, setBackground] = useState(DEFAULT_SAY_HI_BACKGROUND);

  // The track card's field, the same way: the cover's own blur, or one of the six mono tints.
  // Per share, not saved: music.js owns both lists, so the sheet cannot drift from the card.
  const [musicMode, setMusicMode] = useState(MUSIC_BACKGROUND_MODES[0]);
  const [musicTint, setMusicTint] = useState(MUSIC_MONO_TINTS[0]);

  // The stickers as this share will print them: a copy the owner can arrange here, never written back
  // to their profile. Coordinates are sheet pixels; see shareCards/sayHiStickerEdits.js.
  const [stickers, editStickers] = useReducer(reduceStickerEdits, data.stickers, sayHiStickerState);
  const profileLayout = useRef(null);       // the items as the sheet received them, for Reset
  if (!profileLayout.current) profileLayout.current = sayHiStickerState(data.stickers).items;
  const selected = selectedSticker(stickers);
  const dragging = useRef(null);            // { id, mode, x, y, sx, sy, sw, scale } while a pointer is down
  const measured = useRef(new Set());       // sticker ids whose picture's aspect ratio is known

  // Guestbook authors' pictures: the buckets are private, so a path has to become a signed URL before a canvas can draw it.
  // Works whatever the parent passes: a ready `src`, an `avatar_path` (or author.avatar_path), or just a username (looked up here).
  const [avatars, setAvatars] = useState({});     // username -> signed url
  const [avatarsReady, setAvatarsReady] = useState(false);
  useEffect(() => {
    let stale = false;
    (async () => {
      try {
        const list = data.guestbook || [];
        const paths = {};                         // username -> storage path
        const unknown = [];
        for (const e of list) {
          if (!e || e.src || !e.username) continue;
          const p = e.avatar_path || e.author?.avatar_path;
          if (p) paths[e.username] = p; else unknown.push(e.username);
        }
        const ask = [...new Set(unknown)].filter((u) => !paths[u]);
        if (ask.length) {
          const { data: rows } = await supabase.from('profiles').select('username, avatar_path').in('username', ask);
          for (const r of rows || []) if (r.avatar_path) paths[r.username] = r.avatar_path;
        }
        const urls = Object.keys(paths).length ? await signedUrls(Object.values(paths)) : {};
        if (stale) return;
        setAvatars(Object.fromEntries(Object.entries(paths).map(([u, p]) => [u, urls[p]]).filter(([, v]) => v)));
      } catch { /* the card falls back to the initial */ }
      if (!stale) setAvatarsReady(true);
    })();
    return () => { stale = true; };
  }, [data.guestbook]);
  const guestbook = useMemo(
    () => (data.guestbook || []).map((e) => (e.src || !e.username || !avatars[e.username] ? e : { ...e, src: avatars[e.username] })),
    [data.guestbook, avatars],
  );

  // The saved phone data (phone_theme + per-card phone_layout). The sheet is only opened from the owner's own
  // profile, and openShare() sends the desktop card list, so the phone values are read here.
  const [phone, setPhone] = useState(null); // { cards, font_size, bgSrc, stickers } or null while loading
  const [phoneReady, setPhoneReady] = useState(false);
  useEffect(() => {
    let stale = false;
    const fallback = { cards: {}, font_size: null, bgSrc: null, stickers: data.stickers || [] };
    (async () => {
      try {
        const { data: prof } = await supabase.from('profiles').select('id, phone_theme').eq('username', String(slug).toLowerCase()).maybeSingle();
        if (!prof) throw new Error('no profile');
        const { data: rows } = await supabase.from('profile_cards')
          .select('id, type, visible, phone_layout, x, y, w, h, rotation, z, content')
          .eq('profile_id', prof.id).eq('visible', true);
        const theme = data.theme || {};
        const pt = cleanPhoneTheme(prof.phone_theme);
        const cards = {}, stickers = [], paths = [];
        for (const row of rows || []) {
          const layout = cleanPhoneLayout(row, row.phone_layout);
          cards[row.id] = layout;
          if (row.type !== 'sticker' || layout.visible === false) continue;
          const m = stickerModel(row, theme);                                   // same model the live page starts from
          // 0064: a free sticker's x / y / w are % of the phone page, not anchor units. This image draws
          // stickers on their desktop anchor, so those values are not read here (an old anchored layout is).
          const free = typeof layout.w === 'number';
          if (!free && layout.pin) { m.card = layout.pin.card; m.v = layout.pin.v; }
          if (!free && typeof layout.y === 'number') m.y = layout.y;
          if (!free && typeof layout.scale === 'number') { m.w *= layout.scale; m.h *= layout.scale; }
          const path = row.content?.images?.[0] || null;
          if (path) paths.push(path);
          stickers.push({ path, card: m.card, v: m.v, x: m.x, y: m.y, w: m.w, h: m.h, rotation: row.rotation || 0, z: row.z || 0 });
        }
        if (pt.bg_image) paths.push(pt.bg_image);
        const urls = paths.length ? await signedUrls(paths) : {};
        if (stale) return;
        setPhone({
          cards, font_size: pt.font_size || null,
          bgSrc: pt.bg_image ? urls[pt.bg_image] || null : null,
          stickers: stickers.map((s) => ({ ...s, src: s.path ? urls[s.path] || null : null })).filter((s) => s.src),
        });
      } catch {
        if (!stale) setPhone(fallback);   // unreadable phone data: render the desktop content, never an empty image
      }
      if (!stale) setPhoneReady(true);
    })();
    return () => { stale = true; };
  }, [slug, data.theme, data.stickers]);

  // Only the Phone tab reacts to the phone data, so the desktop previews are not rebuilt when it arrives.
  const phoneKey = template === 'phone' ? (phoneReady ? `ready:${JSON.stringify(phone)}` : 'loading') : 'off';

  const [preview, setPreview] = useState(null); // { url, ratio }
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [note, setNote] = useState(null);       // { text, bad } — the result of the last action
  const built = useRef(null); // { file, blob, url }: the current image, ready to share synchronously
  const sheetRef = useRef(null); useSheetDrag(sheetRef, () => onClose?.());
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const say = (text) => setNote({ text, bad: false });
  const oops = (text) => setNote({ text, bad: true });

  // Re-render the preview whenever the style, the format (or the featured guestbook message) changes. `stale` drops outdated results.
  useEffect(() => {
    if (!avatarsReady) return undefined;          // wait for the pictures so the card is drawn once, with them
    if (template === 'phone' && !phoneReady) return undefined;   // the phone image needs the saved phone layout first
    let stale = false;
    setBusy(true); setError(''); setNote(null);
    // A drag edits the arrangement many times a second; a short wait keeps the preview live without
    // rebuilding the whole 1080 x 1920 sheet on every pointer event.
    const timer = setTimeout(() => (async () => {
      try {
        const canvas = template === 'phone'
          ? await renderStory({
              profile: data.profile, theme: data.theme, avatarSrc: data.avatarSrc, bgSrc: data.bgSrc,
              music: data.music, interests: data.interests || [], cards: data.cards || [], photos: data.photos || [],
              topFriends: data.topFriends || [], guestbook, slug, fontFamily: data.fontFamily,
              stickers: phone?.stickers || [], format: fmt,
              phone: { cards: phone?.cards || {}, font_size: phone?.font_size || null, bgSrc: phone?.bgSrc || null },
            })
          : template === 'card'
            ? await renderSayHiCard({
                person: {
                  name: data.profile?.display_name || data.profile?.username || slug,
                  handle: slug,
                  photoSrc: data.avatarSrc,
                  ...sayHiPalette(data.theme),
                  stickers: stickers.items.map(({ src, x, y, w, h, rot }) => ({ src, x, y, w, h, rot })),
                },
                url: `app.fiiyou.online/${slug}`,
                sayFont,
                typeface,
                background,
              })
            : await renderPromo({ ...data, guestbook, template, guestIndex: safeGuest, slug, format: fmt, musicMode, musicTint });
        const blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not create the image.'))), 'image/png'));
        if (stale) return;
        const file = new File([blob], `fiiyou-${template}-${fmt}-${slug}.png`, { type: 'image/png' });
        const url = URL.createObjectURL(blob);
        // The old image stays on screen (dimmed) until this one is ready, so only now is it safe to release it.
        if (built.current) URL.revokeObjectURL(built.current.url);
        built.current = { file, blob, url };
        setPreview({ url, ratio: canvas.width / canvas.height });
        setBusy(false);
      } catch (e) {
        if (!stale) { setError(friendlyError(e, 'Could not build this image.')); setBusy(false); }
      }
    })(), 70);
    return () => { stale = true; clearTimeout(timer); };
  }, [data, guestbook, avatarsReady, template, safeGuest, slug, phoneKey, fmt, sayFont, typeface, background, musicMode, musicTint, stickers.items]);

  useEffect(() => () => { if (built.current) URL.revokeObjectURL(built.current.url); }, []);

  // Each sticker's picture gives the aspect ratio the corner grip resizes along. The card measures the
  // same picture when it draws it, so the hotspot and the print stay the same shape.
  useEffect(() => {
    if (template !== 'card') return undefined;
    let stale = false;
    for (const s of stickers.items) {
      if (measured.current.has(s.id) || typeof s.src !== 'string') continue;
      measured.current.add(s.id);
      const img = new Image();
      img.onload = () => {
        if (!stale && img.naturalWidth > 0) {
          editStickers({ type: 'measure', id: s.id, width: img.naturalWidth, height: img.naturalHeight });
        }
      };
      img.src = s.src;
    }
    return () => { stale = true; };
  }, [template, stickers.items]);

  // Dialog behaviour: Escape closes, Tab stays inside, focus moves in and is handed back, the page behind does not scroll.
  useEffect(() => {
    const opener = document.activeElement;
    const sheet = sheetRef.current;
    sheet?.querySelector('.ss-x')?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { closeRef.current?.(); return; }
      if (e.key !== 'Tab' || !sheet) return;
      const items = [...sheet.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !sheet.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);

  /* ---- actions: every one of them says what happened, and a failure says why in plain words ---- */

  const download = () => {
    const shot = built.current;
    if (!shot) { oops('There is no image to save yet.'); return; }
    try {
      const a = document.createElement('a'); a.href = shot.url; a.download = shot.file.name;
      document.body.appendChild(a); a.click(); a.remove();
      say('Image saved to your device.');
    } catch { oops('Could not save the image. Try Share instead.'); }
  };

  const copyImage = async () => {
    const shot = built.current;
    if (!shot) { oops('There is no image to copy yet.'); return; }
    if (!navigator.clipboard?.write || typeof window.ClipboardItem === 'undefined') {
      oops('This browser cannot copy images. Download the image instead.'); return;
    }
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': shot.blob })]);
      say('Image copied. Paste it into your post or chat.');
    } catch { oops('Could not copy the image. Download it instead.'); }
  };

  // No `await` before navigator.share: Safari/iOS only allows it directly inside the tap, which is why the file is prepared ahead of time.
  const share = async () => {
    const shot = built.current;
    if (!shot) { oops('There is no image to share yet.'); return; }
    const payload = {
      files: [shot.file],
      text: template === 'phone' ? `${data.shareOther ? `@${slug} on fiiyou` : 'My fiiyou profile'} → ${profileUrl(slug)}` : promoShareText(template, slug),
    };
    if (typeof navigator.share !== 'function' || !navigator.canShare?.(payload)) {
      oops('This browser cannot share images. Download or copy the image instead.'); return;
    }
    try { await navigator.share(payload); say('Shared.'); }
    catch (e) { if (e?.name !== 'AbortError') oops('Sharing did not finish. Download or copy the image instead.'); }
  };

  // The fallback that always works: the link itself.
  const copyLink = async () => {
    const url = profileUrl(slug);
    try { await navigator.clipboard.writeText(url); say('Link copied.'); return; } catch { /* fall through to the old way */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = url; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove();
      if (ok) say('Link copied.'); else oops(`Could not copy the link. It is ${url}`);
    } catch { oops(`Could not copy the link. It is ${url}`); }
  };

  // Picking the face applies at once, is kept in profiles.theme (0065) and, as the fallback for a
  // profile saved before it, on this device too. A failed profile write still applies and says so.
  const pickSayFont = async (id) => {
    const value = normaliseSayFont(id);
    setSayFont(value);
    const device = saveSayFont(slug, value);
    if (device.error) { oops(device.error); return; }
    try {
      await updateTheme({ ...(data.theme || {}), say_font: value });
      say('Your “say hi” font is saved to your profile.');
    } catch (e) {
      oops(friendlyError(e, 'That font could not be saved to your profile. It still applies to this card.'));
    }
  };

  /* ---- the stickers on this card, arranged by hand before the image is made ---- */

  const startStickerDrag = (e, sticker, mode) => {
    const el = e.currentTarget.closest('.ss-stick');
    const stage = el?.closest('.ss-stage');
    if (!el || !stage) return;
    e.preventDefault(); e.stopPropagation();
    try { el.setPointerCapture(e.pointerId); } catch { /* a browser may refuse; the drag still works */ }
    const rect = stage.getBoundingClientRect();
    dragging.current = {
      id: sticker.id, mode, x: e.clientX, y: e.clientY,
      sx: sticker.x, sy: sticker.y, sw: sticker.w, sh: stickerHeight(sticker),
      scale: SAY_HI_CARD.w / Math.max(1, rect.width),
    };
    editStickers({ type: 'select', id: sticker.id });
    el.focus();
  };

  const onStickerDrag = (e) => {
    const d = dragging.current;
    if (!d) return;
    const dx = (e.clientX - d.x) * d.scale;
    const dy = (e.clientY - d.y) * d.scale;
    editStickers(d.mode === 'resize'
      ? { type: 'resize', id: d.id, w: d.sw + dx, h: d.sh + dy, keepRatio: e.shiftKey }
      : { type: 'set', id: d.id, x: d.sx + dx, y: d.sy + dy });
  };

  const endStickerDrag = (e) => {
    dragging.current = null;
    try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* already released */ }
  };

  // Delete / Backspace, or the panel's Remove button, takes it off this share only. The profile's
  // sticker stays where it is: nothing here writes to it.
  const removeSticker = (sticker, index) => {
    const rest = stickers.items.filter((s) => s.id !== sticker.id);
    editStickers({ type: 'delete', id: sticker.id });
    const next = rest[Math.min(index, rest.length - 1)];
    requestAnimationFrame(() => {
      if (next) document.querySelector(`.ss-stick[data-sid="${next.id}"]`)?.focus();
      else document.querySelector('.ss-stickers [data-reset]')?.focus();
    });
  };

  // Put the profile's layout back for this share (the one the sheet opened with).
  const resetStickers = () => {
    measured.current.clear();
    editStickers({ type: 'reset', items: profileLayout.current });
  };

  const onStickerKey = (e, sticker, index) => {
    const nudge = nudgeFor(e.key, e.shiftKey);
    if (nudge) { e.preventDefault(); editStickers({ type: 'nudge', id: sticker.id, dx: nudge[0], dy: nudge[1] }); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSticker(sticker, index); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); editStickers({ type: 'resize', id: sticker.id, w: sticker.w * 1.1, keepRatio: true }); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); editStickers({ type: 'resize', id: sticker.id, w: sticker.w * 0.9, keepRatio: true }); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); editStickers({ type: 'select', id: sticker.id }); }
  };

  const onTabKey = (e) => {
    const keys = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (!(e.key in keys) && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const i = options.findIndex((o) => o.id === template);
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? options.length - 1 : (i + keys[e.key] + options.length) % options.length;
    setPicked(options[next].id);
    requestAnimationFrame(() => e.currentTarget.querySelectorAll('[role="tab"]')[next]?.focus());
  };

  const wall = template === 'wall';
  const current = options.find((o) => o.id === template);
  const disabled = busy || !!error || !preview;
  const showImg = preview && !error;
  // One shape only for now: a 9:16 story. The full profile card is as tall as the page, so
  // its stage keeps the preview's own ratio instead of squashing the page into a story.
  const stageRatio = feedable ? 9 / 16 : (preview ? preview.ratio : 9 / 16);
  return (
    <div className="ss-backdrop" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="ss-sheet" ref={sheetRef} role="dialog" aria-modal="true" aria-label="Share your profile">
        <header className="ss-head">
          <div>
            <h2>Share your profile</h2>
            <p>Pick a card, then post it to your story.</p>
          </div>
          <button className="ss-x" onClick={onClose} aria-label="Close"><X size={18} weight="bold" aria-hidden="true" /></button>
        </header>

        <div className="ss-body">
          <div className="ss-preview">
            <div className="ss-stage" style={{ '--ss-ar': stageRatio }} aria-busy={busy}>
              {showImg && <img src={preview.url} alt="Preview of your share image" className={busy ? 'dim' : ''} />}
              {showImg && template === 'card' && stickers.items.length > 0 && (
                <div className="ss-stick-layer" role="group" aria-label="Stickers on this card" data-nodrag>
                  {stickers.items.map((s, i) => {
                    const on = selected?.id === s.id;
                    return (
                      <button key={s.id} type="button" data-sid={s.id}
                        className={`ss-stick${on ? ' on' : ''}`}
                        style={{
                          left: `${(s.x / SAY_HI_CARD.w) * 100}%`, top: `${(s.y / SAY_HI_CARD.h) * 100}%`,
                          width: `${(s.w / SAY_HI_CARD.w) * 100}%`, height: `${(stickerHeight(s) / SAY_HI_CARD.h) * 100}%`,
                          transform: s.rot ? `rotate(${s.rot}deg)` : undefined,
                        }}
                        aria-label={`Sticker ${i + 1} of ${stickers.items.length}`}
                        aria-pressed={on}
                        title={`Sticker ${i + 1}: drag to move, corner to resize, Delete to remove`}
                        onPointerDown={(e) => startStickerDrag(e, s, 'move')}
                        onPointerMove={onStickerDrag}
                        onPointerUp={endStickerDrag}
                        onPointerCancel={endStickerDrag}
                        onKeyDown={(e) => onStickerKey(e, s, i)}>
                        <span className="ss-stick-grip" aria-hidden="true" onPointerDown={(e) => startStickerDrag(e, s, 'resize')} />
                      </button>
                    );
                  })}
                </div>
              )}
              {busy && <div className="ss-state" role="status"><span className="ss-spin" aria-hidden="true" />Building your image…</div>}
              {error && !busy && <div className="ss-state err" role="alert">{error}</div>}
            </div>
          </div>

          <div className="ss-side">
            <div className="ss-tabs" role="tablist" aria-label="Card style" aria-orientation="vertical" onKeyDown={onTabKey}>
              {options.map((o) => (
                <button key={o.id} role="tab" aria-selected={template === o.id} tabIndex={template === o.id ? 0 : -1} className={`ss-tab${template === o.id ? ' on' : ''}`} onClick={() => setPicked(o.id)}>
                  <b>{o.label}</b><small>{o.hint}</small>
                </button>
              ))}
            </div>
            {current && <p className="ss-hint">{current.hint}</p>}

            <div className="ss-format" role="group" aria-label="Image format">
              {SHARE_FORMATS.map((f) => (
                <button key={f.id} type="button" className={`ss-fmt${fmt === f.id ? ' on' : ''}`} aria-pressed={fmt === f.id}
                  disabled={f.id !== 'story'}
                  title={f.id === 'story' ? f.hint : !feedable ? 'The full profile card is as tall as your page.' : 'The 4:5 feed card is not ready yet.'}>
                  <b>{f.label}</b><small>{f.ratio}</small>
                </button>
              ))}
            </div>

            {template === 'vibe' && (
              <div className="ss-fonts">
                <p className="ss-fonts-label" aria-hidden="true">Background</p>
                <div className="ss-bgs ss-bgs-2" role="group" aria-label="Background">
                  {MUSIC_BACKGROUND_MODES.map((id) => {
                    const [label, hint, title] = MUSIC_MODE_COPY[id] || [id, '', ''];
                    return (
                      <button key={id} type="button" className={`ss-bg${musicMode === id ? ' on' : ''}`}
                        aria-pressed={musicMode === id} title={title} onClick={() => setMusicMode(id)}>
                        <b>{label}</b><small>{hint}</small>
                      </button>
                    );
                  })}
                </div>
                {musicMode === 'mono' && (
                  <div className="ss-tints">
                    <p className="ss-fonts-label" aria-hidden="true">Tint</p>
                    <div className="ss-tints-row" role="group" aria-label="Tint">
                      {MUSIC_MONO_TINTS.map((tint, i) => {
                        const name = MUSIC_TINT_NAMES[tint] || `Tint ${i + 1}`;
                        return (
                          <button key={tint} type="button" className={`ss-tint${musicTint === tint ? ' on' : ''}`}
                            style={{ background: tint }} aria-label={name} aria-pressed={musicTint === tint}
                            title={name} onClick={() => setMusicTint(tint)} />
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {template === 'card' && (
              <>
                <div className="ss-fonts">
                  <p className="ss-fonts-label" aria-hidden="true">The “say hi” font</p>
                  <div className="ss-fonts-row" role="group" aria-label="The “say hi” font">
                    {SAY_FONTS.map((f) => (
                      <button key={f.id} type="button" className={`ss-font${sayFont === f.id ? ' on' : ''}`}
                        aria-pressed={sayFont === f.id} onClick={() => pickSayFont(f.id)}>
                        <span className="ss-font-sample" style={{ fontFamily: f.stack }} aria-hidden="true">say hi</span>
                        <span className="ss-font-name">{f.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ss-fonts">
                  <p className="ss-fonts-label" aria-hidden="true">Background</p>
                  <div className="ss-bgs" role="group" aria-label="Background">
                    {[
                      ['accent', 'Accent', 'Accent colour', 'The accent colour fills the background.'],
                      ['paper', 'Background', 'Card colour', 'Your card colour fills the background.'],
                      ['profile', 'Profile', 'Both colours', 'Your card colour with an accent plate behind the print.'],
                    ].map(([id, label, hint, title]) => (
                      <button key={id} type="button" className={`ss-bg${background === id ? ' on' : ''}`}
                        aria-pressed={background === id} title={title} onClick={() => setBackground(id)}>
                        <b>{label}</b><small>{hint}</small>
                      </button>
                    ))}
                  </div>
                </div>
                {stickers.items.length > 0 && (
                  <div className="ss-stickers">
                    <div className="ss-stickers-row">
                      <p className="ss-stickers-label">
                        {selected ? `Sticker ${stickers.items.findIndex((s) => s.id === selected.id) + 1} of ${stickers.items.length}` : 'Stickers'}
                      </p>
                      <div className="ss-stickers-actions">
                        {selected && (
                          <button type="button" className="ss-mini"
                            onClick={() => removeSticker(selected, stickers.items.findIndex((s) => s.id === selected.id))}>
                            Remove
                          </button>
                        )}
                        <button type="button" className="ss-mini" data-reset disabled={!stickers.touched} onClick={resetStickers}>Reset</button>
                      </div>
                    </div>
                    <p className="ss-stickers-note">
                      Click a sticker to select it; drag to move it, pull the corner to resize (hold Shift for the same shape).
                      Removed here, it only leaves this card. Reset puts your profile’s layout back.
                    </p>
                  </div>
                )}
              </>
            )}

            {wall && guestCount > 1 && (
              <label className="ss-pick">
                <span>Which message?</span>
                <select aria-label="Which message?" value={safeGuest} onChange={(e) => setGuestIndex(Number(e.target.value))}>
                  {data.guestbook.map((m, i) => (
                    <option key={i} value={i}>{(m.name || m.username || 'Someone')}: {String(m.body || '').slice(0, 48)}</option>
                  ))}
                </select>
              </label>
            )}

            <div className="ss-actions">
              <button className="ss-btn primary" onClick={share} disabled={disabled}><ShareNetwork size={18} weight="bold" aria-hidden="true" />Share</button>
              <button className="ss-btn" onClick={download} disabled={disabled}><DownloadSimple size={18} weight="bold" aria-hidden="true" />Download</button>
              <button className="ss-btn" onClick={copyImage} disabled={disabled}><CopySimple size={18} weight="bold" aria-hidden="true" />Copy image</button>
              <button className="ss-btn wide" onClick={copyLink}><LinkSimple size={18} weight="bold" aria-hidden="true" />Copy link</button>
            </div>
            <p className={`ss-note${note?.bad ? ' bad' : ''}`} role="status" aria-live="polite">
              {note && <>{note.bad ? <WarningCircle size={14} weight="bold" aria-hidden="true" /> : <Check size={14} weight="bold" aria-hidden="true" />}{note.text}</>}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
