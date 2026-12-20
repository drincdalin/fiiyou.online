/**
 * Customizer — the edit panel for a profile page.
 * One file by design: styles, icons, primitives, tabs and state all live here.
 *
 * How this file is laid out
 *   1. Imports & constants
 *   2. Styles            scoped under .cz / .cz-pill, injected through <style>
 *   3. UI primitives     Section, Field, Select, Switch, Range, FilePick, …
 *   4. Editors           TagInput, LinksEditor, CardItem, PhotoGrid, …
 *   5. Tabs              Profile · Theme · Content · Media
 *   6. Customizer        state, draft updaters, async actions, shell
 *
 * Requires: @phosphor-icons/react
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSheetDrag } from './shared.jsx';
import AvatarCrop from './AvatarCrop.jsx';
import { createPortal } from 'react-dom';
import {
  ArrowLineDown, ArrowLineUp, ArrowDown, ArrowUp, BookOpenText, Cards, CaretDoubleRight,
  CaretDown, CaretLeft, CaretRight, Check, CircleNotch, DotsSixVertical, DownloadSimple, Eye, EyeSlash,
  FloppyDisk, Hash, Heart, IdentificationCard, Image as ImageIcon, ImageSquare, Images, Layout,
  LinkSimple, MusicNotes, Palette, PencilSimple, Plus, Shapes, ShieldCheck,
  SlidersHorizontal, Sparkle, Stack, Sticker, TextAa, TextAlignLeft, Trash, UploadSimple,
  UserCircle, UsersThree, WarningCircle, X,
} from '@phosphor-icons/react';
import { auth, profiles, cards as cardsApi, media, discover, friends, social } from '../index.js';
import { THEME_DEFAULTS, OPTIONS, COLOR_KEYS, GROUPS, radii } from './theme.js';
import { SELECTORS, PROPS } from './customCss.js';
import { PRESETS } from './themes.js';
import { themeContrast } from '../lib/contrast.js';
import { stickerModel, withModel } from './stickerAnchor.js';
import { MAX_PHOTOS, fitPhotos, photoLimitNote, addedPhotosMessage } from '../lib/photoLimit.js';
import { cleanPhoneLayout, isLegacyStickerLayout, phoneStickerLayout, STICKER_SIZE_BASE } from '../lib/phoneLayout.js';
import { PHONE_PRESETS, layoutFromTheme } from '../lib/phonePreset.js';
import { usePhoneViewport } from './phoneView.js';
import { buildThemeExport, download } from './themeFile.js';
import ImportModal from './ImportModal.jsx';
import LocalityPicker from './LocalityPicker.jsx';
import { friendlyError } from './errors.jsx';

// ═══ 1. CONSTANTS & HELPERS ═════════════════════════════════════════════════

// Four tabs, one question each.
const TABS = [
  { id: 'Profile', label: 'Profile', icon: UserCircle },   // who am I?
  { id: 'Theme',   label: 'Theme',   icon: Palette },      // how does it look?
  { id: 'Content', label: 'Content', icon: Cards },        // what's on the page?
  { id: 'Media',   label: 'Media',   icon: Images },       // my photos & stickers
];

const CARD_TYPES = {
  about:       { label: 'About me',    icon: IdentificationCard, empty: { body: '' } },
  text:        { label: 'Text',        icon: TextAlignLeft,      empty: { body: '' } },
  gallery:     { label: 'Gallery',     icon: Images,             empty: { images: [] } },
  links:       { label: 'Links',       icon: LinkSimple,         empty: { links: [] } },
  interests:   { label: 'Interests',   icon: Hash,               empty: { interests: [] } },
  guestbook:   { label: 'Guestbook',   icon: BookOpenText,       empty: {} },
  top_friends: { label: 'Top friends', icon: UsersThree,         empty: {} },
};

const MAX_TOP = 8;
const MAX_LINKS = 20;
const MAX_INTERESTS = 30;
const MAX_RULES = 40;
const MAX_PROPS = 12;

const sentence = (k) => { const s = String(k).replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };
const colorLabel = (k) => ({ bg: 'Background' }[k.replace(/_color$/, '')] || sentence(k.replace(/_color$/, '')));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const cx = (...a) => a.filter(Boolean).join(' ');
const groupKeys = (g) => GROUPS.find((x) => x[0] === g)?.[1] || [];
const isFlow = (c) => c.type !== 'sticker' && c.type !== 'music';
// Phone order a flow card shows: its phone_layout.order when set, else its desktop position.
const phoneOrderOf = (cards, c) => {
  const idx = cards.filter(isFlow).findIndex((x) => x.id === c.id);
  const o = c.phone_layout?.order;
  return o != null && Number.isFinite(Number(o)) ? Number(o) : idx;
};
const typeMeta = (t) => CARD_TYPES[t] || { label: sentence(t), icon: Cards, empty: {} };

// Blank link rows are allowed while editing; they're cleaned up on save.
const cleanLinks = (ls) => (ls || [])
  .map((l) => ({ label: (l.label || '').trim(), url: (l.url || '').trim() }))
  .filter((l) => l.label || l.url)
  .slice(0, MAX_LINKS)
  .map((l) => ({ label: l.label || l.url, url: l.url || l.label }));


// The panel is coloured from the app theme (see ui-theme.css / appTheme.js): no colours are defined here.

// ═══ 2. STYLES ══════════════════════════════════════════════════════════════

const CSS = `
.cz,.cz-pill,.cz-prev{
  --cz-font:var(--ui-font),ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
  --cz-bg:var(--g1);--cz-card:var(--g2);--cz-sunk:var(--g0);--cz-hover:var(--hover);
  --cz-ink:var(--ink);--cz-ink2:var(--ink2);--cz-ink3:var(--muted);
  --cz-line:var(--g3);--cz-line2:var(--g4);
  --cz-accent:var(--accent-fg);--cz-accent-ink:var(--on-accent-fg);--cz-accent-soft:color-mix(in srgb,var(--accent-fg) 16%,transparent);--cz-ring:color-mix(in srgb,var(--accent-fg) 38%,transparent);
  --cz-fill:var(--accent);--cz-fill-ink:var(--on-accent);
  --cz-danger:var(--red);--cz-danger-ink:var(--on-red);--cz-danger-soft:color-mix(in srgb,var(--red) 18%,transparent);
  --cz-shadow:0 4px 0 color-mix(in srgb,var(--shade) 55%,transparent),0 18px 44px -14px color-mix(in srgb,var(--shade) 80%,transparent);
  --cz-top:var(--header-h,60px);   /* height of your top bar; the panel sits right under it */
  color-scheme:var(--scheme,dark);
}

/* base */
.cz,.cz *,.cz *::before,.cz *::after,.cz-pill,.cz-pill *{box-sizing:border-box}
.cz,.cz-pill{font:500 14px/1.45 var(--cz-font);color:var(--cz-ink);-webkit-font-smoothing:antialiased}
/* :where() keeps these resets at zero specificity, so a button's own colour (e.g. text on the accent fill) always wins */
.cz :where(button,input,select,textarea),.cz-pill :where(button){font:inherit;color:inherit;margin:0}
.cz :where(button),.cz-pill :where(button){cursor:pointer}
.cz h2,.cz h3,.cz p,.cz ul,.cz dl,.cz dd{margin:0;padding:0}
.cz ul{list-style:none}
.cz :focus-visible,.cz-pill :focus-visible{outline:3px solid var(--cz-accent);outline-offset:2px}
.cz-vh{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;padding:0}

/* shell */
.cz{position:fixed;z-index:100;top:var(--cz-top);right:0;bottom:0;width:400px;max-width:100vw;
  display:flex;flex-direction:column;background:var(--cz-bg);border-left:1px solid var(--cz-line2);
  overflow:hidden;animation:enter var(--dur-3) var(--ease-out) both}
.cz-head{display:flex;align-items:center;gap:8px;padding:12px 10px 8px 16px}
.cz-title{font-size:18px;font-weight:700;letter-spacing:-.01em}
.cz-dirty{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;background:var(--cz-accent-soft);font-size:12px;font-weight:600;color:var(--cz-ink)}
.cz-dirty::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--cz-accent)}
.cz-spacer{flex:1}

.cz-tabs{position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:0 12px 4px;padding:4px;border-radius:12px;background:var(--cz-sunk);border:1px solid var(--cz-line)}
.cz-tab{display:flex;flex-direction:column;align-items:center;gap:4px;padding:7px 2px 6px;background:none;border:0;
  border-radius:9px;font-size:12px;font-weight:600;color:var(--cz-ink2);transition:color var(--dur-1),background var(--dur-1)}
.cz-tab:hover{color:var(--cz-ink);background:var(--cz-card)}
.cz-tab[aria-selected=true]{background:var(--cz-fill);color:var(--cz-fill-ink)}
.cz-tab[aria-selected=true] svg{color:inherit}
.cz-tab-ind{display:none}

.cz-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:10px 12px 18px;scrollbar-width:thin}

.cz-err{display:flex;gap:8px;align-items:flex-start;margin:10px 12px 0;padding:11px 8px 11px 12px;border-radius:12px;border:1px solid var(--cz-danger);
  background:var(--cz-danger-soft);color:var(--cz-danger)}
.cz-err svg{flex:none;margin-top:1px}
.cz-err p{flex:1;font-weight:550}
.cz-busy{position:absolute;inset:0 0 auto 0;height:4px;overflow:hidden;z-index:2}
.cz-busy i{display:block;width:40%;height:100%;background:var(--cz-accent);animation:cz-slide 1s var(--ease-out) infinite}
@keyframes cz-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}

.cz-foot{display:flex;align-items:center;gap:10px;padding:14px 12px 16px;border-top:1px solid var(--cz-line);background:var(--cz-bg)}
.cz-foot .cz-btn{min-height:40px;font-size:14px}
.cz-foot .cz-btn--primary{flex:1}
.cz-ask{flex:1;min-width:0;font-weight:600}

.cz-pill{position:fixed;z-index:1000;right:16px;bottom:16px;display:flex;gap:6px;padding:6px;background:var(--cz-bg);
  border:1px solid var(--cz-line2);border-radius:999px;box-shadow:var(--cz-shadow);animation:enter var(--dur-3) var(--ease-out) both}
.cz-pill .cz-btn{border-radius:999px}

/* sections: each one is its own chunky card */
.cz-sec{margin-bottom:10px;border:1px solid var(--cz-line);border-radius:14px;background:var(--cz-card);transition:border-color var(--dur-1)}
.cz-sec[data-open=true]{border-color:var(--cz-line2)}
.cz-sec-h{font-size:15px;font-weight:650}
.cz-sec-btn{display:flex;align-items:center;gap:12px;width:100%;padding:10px 12px;background:none;border:0;text-align:left;border-radius:13px}
.cz-sec-btn:hover .cz-sec-title{color:var(--cz-accent)}
.cz-sec-ico{flex:none;width:28px;height:28px;padding:6px;border-radius:10px;background:var(--cz-accent-soft);color:var(--cz-accent)}
.cz-sec-title{flex:1;font-weight:650;font-size:15px}
.cz-sec-meta{padding:1px 9px;border-radius:999px;background:var(--cz-sunk);font-size:12px;font-weight:600;color:var(--cz-ink);font-variant-numeric:tabular-nums}
.cz-chev{flex:none;color:var(--cz-ink2);transition:transform var(--dur-1)}
.cz-sec[data-open=true] .cz-chev{transform:rotate(180deg)}
.cz-sec-panel{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows var(--dur-2) var(--ease-out),visibility 0s var(--dur-2)}
.cz-sec[data-open=true] .cz-sec-panel{grid-template-rows:1fr;visibility:visible;transition:grid-template-rows var(--dur-2) var(--ease-out),visibility 0s}
.cz-sec-inner{min-height:0;overflow:hidden;margin:0 -4px;padding:0 18px}
.cz-stack{display:flex;flex-direction:column;gap:14px;padding:2px 0 14px}
.cz-grid2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cz-row{display:flex;align-items:center;gap:8px}
.cz-hint{font-size:12.5px;line-height:1.5;font-weight:550;color:var(--cz-ink2)}
.cz-hint code{font:600 12px ui-monospace,SFMono-Regular,Menlo,monospace;padding:1px 5px;border-radius:5px;background:var(--cz-sunk);color:var(--cz-ink)}
.cz-link{padding:0;background:none;border:0;color:var(--cz-accent);font-weight:600;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:2px}
.cz-sub{font-size:13px;font-weight:650;color:var(--cz-ink)}

/* fields */
.cz-field{display:flex;flex-direction:column;gap:7px;min-width:0}
.cz-label{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:13px;font-weight:650}
.cz-count{font-weight:550;color:var(--cz-ink2);font-variant-numeric:tabular-nums}
.cz-count[data-warn]{color:var(--cz-danger)}
.cz-input,.cz-select,.cz-textarea{width:100%;min-height:38px;padding:9px 12px;border:1px solid var(--cz-line);border-radius:12px;
  background:var(--cz-sunk);font-weight:600;outline:0;transition:background var(--dur-1),border-color var(--dur-1),box-shadow var(--dur-1)}
.cz-input::placeholder,.cz-textarea::placeholder{color:var(--cz-ink3);font-weight:550}
.cz-input:hover,.cz-select:hover,.cz-textarea:hover{border-color:var(--cz-line2)}
.cz .cz-input:focus,.cz .cz-select:focus,.cz .cz-textarea:focus{outline:0;border-color:var(--cz-accent);box-shadow:0 0 0 4px var(--cz-ring)}
.cz-textarea{min-height:104px;resize:vertical;line-height:1.5}
.cz-select-wrap{position:relative;display:block;min-width:0}
.cz-select{appearance:none;-webkit-appearance:none;padding-right:36px;text-overflow:ellipsis;cursor:pointer}
.cz-caret{position:absolute;right:12px;top:50%;margin-top:-7px;pointer-events:none;color:var(--cz-ink2)}
.cz-select-wrap[data-lead] .cz-select{padding-left:36px}
.cz-lead{position:absolute;left:13px;top:50%;margin-top:-7px;pointer-events:none;color:var(--cz-accent)}

/* buttons */
.cz-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:38px;padding:0 16px;border-radius:12px;
  border:1px solid var(--cz-line2);background:var(--cz-card);font-weight:650;white-space:nowrap;
  transition:background var(--dur-1),filter var(--dur-1),border-color var(--dur-1),color var(--dur-1),transform var(--dur-1),box-shadow var(--dur-1)}
.cz-btn:hover{background:var(--cz-hover);border-color:var(--cz-ink3)}
.cz-btn:active:not(:disabled){transform:translateY(1px)}
.cz-btn--primary:active:not(:disabled),.cz-btn--danger:active:not(:disabled){transform:translateY(2px);box-shadow:0 1px 0 color-mix(in srgb,var(--shade) 60%,transparent)}

.cz-btn--primary{background:var(--cz-fill);border-color:var(--edge);color:var(--cz-fill-ink);font-weight:700;letter-spacing:.01em}
.cz-btn--primary:hover{background:var(--cz-fill);border-color:color-mix(in srgb,var(--shade) 40%,transparent);filter:brightness(1.08)}
.cz-btn--danger{background:var(--cz-danger);border-color:color-mix(in srgb,var(--shade) 40%,transparent);color:var(--cz-danger-ink)}
.cz-btn--danger:hover{background:var(--cz-danger);border-color:color-mix(in srgb,var(--shade) 40%,transparent);filter:brightness(1.08)}
.cz-btn--sm{min-height:38px;padding:0 12px;font-size:13px}
.cz-btn--block{width:100%}
.cz-btn--dashed{border-style:dashed;box-shadow:none;background:transparent;color:var(--cz-ink)}
.cz-btn--dashed:hover{border-color:var(--cz-accent);color:var(--cz-accent);background:var(--cz-accent-soft)}
.cz-btn:disabled{opacity:1;cursor:not-allowed;box-shadow:none;transform:none;filter:none;background:var(--cz-card);border-color:var(--cz-line);color:var(--cz-ink3)}
.cz-btn:disabled:hover{background:var(--cz-card);border-color:var(--cz-line);filter:none}
.cz-ibtn:disabled{opacity:.4;cursor:not-allowed}
.cz-file{position:relative;cursor:pointer}
.cz-file:has(input:focus-visible){outline:3px solid var(--cz-accent);outline-offset:2px}
.cz-file[aria-disabled=true]{opacity:.5;pointer-events:none}
.cz-ibtn{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:34px;height:34px;padding:0;
  border:0;border-radius:10px;background:transparent;color:var(--cz-ink2);font-size:12px;font-weight:650;transition:background var(--dur-1),color var(--dur-1)}
.cz-ibtn:hover:not(:disabled){background:var(--cz-hover);color:var(--cz-ink)}
.cz-ibtn--danger:hover:not(:disabled){background:var(--cz-danger-soft);color:var(--cz-danger)}
.cz-ibtn[data-armed]{padding:0 12px;background:var(--cz-danger);color:var(--cz-danger-ink)}
.cz-ibtn[data-armed]:hover:not(:disabled){background:var(--cz-danger);color:var(--cz-danger-ink)}

/* segmented, switch */
.cz-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;padding:4px;background:var(--cz-sunk);border:1px solid var(--cz-line);border-radius:14px}
.cz-seg-opt{position:relative;display:block}
.cz-seg-opt span{display:block;padding:9px 8px;border-radius:10px;text-align:center;font-weight:650;color:var(--cz-ink2);cursor:pointer;transition:background var(--dur-1),color var(--dur-1)}
.cz-seg-opt:hover span{color:var(--cz-ink);background:var(--cz-card)}
.cz-seg-opt input:checked + span{background:var(--cz-fill);color:var(--cz-fill-ink)}
.cz-seg-opt input:focus-visible + span{outline:3px solid var(--cz-accent);outline-offset:2px}

/* device switcher (header) + live phone preview */
.cz-device{margin:0 12px 6px}
.cz-device .cz-label{display:none}
.cz-prev{position:fixed;z-index:99;top:var(--cz-top);right:400px;bottom:0;width:390px;max-width:calc(100% - 400px);
  background:var(--cz-card);border-right:1px solid var(--cz-line2);overflow:hidden;
  animation:enter var(--dur-3) var(--ease-out) both}
.cz-prev iframe{display:block;width:390px;max-width:100%;height:100%;border:0;background:var(--cz-bg)}
@media (min-width:1001px){body.cz-phone .page.editing{margin-right:790px}}
@media (max-width:700px){
  .cz-prev{right:auto;left:0;bottom:min(70dvh,660px);width:auto;max-width:none;border-right:0;border-bottom:1px solid var(--cz-line2)}
  .cz-prev iframe{width:390px;max-width:100%;margin:0 auto}
}
.cz-switch{position:relative;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid var(--cz-line);background:var(--cz-sunk);cursor:pointer;font-weight:600}
.cz-track{flex:none;position:relative;width:50px;height:28px;border-radius:999px;background:var(--cz-line2);transition:background var(--dur-1)}
.cz-track::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--cz-ink);box-shadow:0 2px 0 color-mix(in srgb,var(--shade) 35%,transparent);transition:transform var(--dur-1)}
.cz-switch input:checked ~ .cz-track::after{background:var(--cz-fill-ink)}
.cz-switch input:checked ~ .cz-track{background:var(--cz-fill)}
.cz-switch input:checked ~ .cz-track::after{transform:translateX(22px)}
.cz-switch input:focus-visible ~ .cz-track{outline:3px solid var(--cz-accent);outline-offset:2px}

/* range */
.cz-range{-webkit-appearance:none;appearance:none;width:100%;height:26px;margin:0;background:transparent;cursor:pointer;--pct:50%}
.cz-range::-webkit-slider-runnable-track{height:10px;border-radius:999px;background:linear-gradient(to right,var(--cz-accent) var(--pct),var(--cz-line2) var(--pct))}
.cz-range::-webkit-slider-thumb{-webkit-appearance:none;width:24px;height:24px;margin-top:-7px;border-radius:50%;background:var(--cz-bg);border:4px solid var(--cz-accent);box-shadow:0 2px 0 color-mix(in srgb,var(--shade) 40%,transparent)}
.cz-range::-moz-range-track{height:10px;border-radius:999px;background:var(--cz-line2)}
.cz-range::-moz-range-progress{height:10px;border-radius:999px;background:var(--cz-accent)}
.cz-range::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:var(--cz-bg);border:4px solid var(--cz-accent)}
.cz-val{min-width:48px;text-align:right;font-weight:600;color:var(--cz-ink);font-variant-numeric:tabular-nums}

/* colors */
.cz-swatch{position:relative;flex:none;display:block;width:36px;height:36px;border-radius:50%;overflow:hidden;border:var(--bd) solid var(--cz-ink);box-shadow:0 0 0 2px color-mix(in srgb,var(--shade) 50%,transparent)}
.cz-swatch:has(input:focus-visible){outline:3px solid var(--cz-accent);outline-offset:4px}
.cz-swatch input{position:absolute;inset:-8px;width:calc(100% + 16px);height:calc(100% + 16px);padding:0;border:0;background:none;cursor:pointer;-webkit-appearance:none;appearance:none}
.cz-swatch input::-webkit-color-swatch-wrapper{padding:0}
.cz-swatch input::-webkit-color-swatch{border:0}
.cz-swatch input::-moz-color-swatch{border:0}
.cz-colors{display:flex;flex-direction:column;gap:2px}
.cz-color{display:flex;align-items:center;gap:14px;padding:7px 8px;margin:0 -8px;border-radius:12px;cursor:pointer;transition:background var(--dur-1)}
.cz-color:hover{background:var(--cz-hover)}
.cz-color-name{flex:1;font-weight:600}
.cz-color-hex{font:700 12.5px ui-monospace,SFMono-Regular,Menlo,monospace;padding:3px 8px;border-radius:7px;background:var(--cz-sunk);color:var(--cz-ink2)}
.cz-contrast{display:grid;gap:8px;margin-top:12px}
.cz-contrast-item{display:flex;align-items:center;gap:10px;padding:10px 10px 10px 12px;border-radius:12px;border:1px solid var(--cz-line2);background:var(--cz-accent-soft)}
.cz-contrast-item>svg{flex:none;color:var(--cz-accent)}
.cz-contrast-text{flex:1 1 auto;min-width:0;font-size:13px;line-height:1.4;font-weight:600;color:var(--cz-ink)}
.cz-contrast-text small{display:block;margin-top:2px;font-size:12px;font-weight:500;color:var(--cz-ink2)}
.cz-contrast-fix{flex:none;min-height:34px;padding:0 12px;gap:8px;font-size:13px}
.cz-contrast-dot{display:block;flex:none;width:14px;height:14px;border-radius:50%;box-shadow:0 0 0 1px var(--cz-line2),0 0 0 2px var(--cz-card)}
.cz-contrast-ok{display:flex;align-items:center;gap:6px;margin-top:12px}
.cz-contrast-ok>svg{flex:none;color:var(--cz-accent)}

/* presets */
.cz-presets{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 10px}
.cz-preset{display:flex;flex-direction:column;gap:7px;min-width:0;padding:0;background:none;border:0;text-align:left;border-radius:14px}
.cz-preset-tile{position:relative;display:flex;flex-direction:column;justify-content:center;aspect-ratio:4/3;padding:10px;border-radius:14px;
  border:1px solid color-mix(in srgb,var(--cz-ink) 14%,transparent);transition:border-color var(--dur-1),transform var(--dur-1)}
.cz-preset:hover .cz-preset-tile{transform:translateY(-2px);border-color:color-mix(in srgb,var(--cz-ink) 40%,transparent)}
.cz-preset[aria-pressed=true] .cz-preset-tile{border-color:var(--cz-ink);box-shadow:0 0 0 3px var(--cz-accent),0 3px 0 3px color-mix(in srgb,var(--shade) 55%,transparent)}
.cz-pv-card{display:flex;flex-direction:column;gap:5px;padding:8px;border-radius:8px}
.cz-pv-line{height:5px;border-radius:3px;opacity:.8}
.cz-pv-line:nth-child(2){width:64%}
.cz-pv-pill{width:40%;height:9px;margin-top:2px;border-radius:999px}
.cz-preset-check{position:absolute;top:-7px;right:-7px;display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--cz-fill);color:var(--cz-fill-ink);border:1px solid var(--cz-bg)}
.cz-preset-name{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* phone layout: the same preset tiles, with a small drawing of each arrangement */
.cz-layout-tile{justify-content:center;gap:3px;padding:9px;background:var(--cz-sunk)}
.cz-layout-tile i{display:block;height:9px;border-radius:2px;background:color-mix(in srgb,var(--cz-ink) 30%,transparent)}
.cz-layout-tile[data-layout=focused]{gap:2px}
.cz-layout-tile[data-layout=stacked]{gap:8px}
.cz-layout-tile[data-layout=media]{display:grid;grid-template-columns:1.1fr 1fr;gap:4px;align-content:center}
.cz-layout-tile[data-layout=media] i:first-child{grid-row:span 2;height:auto;min-height:12px}
.cz-layout-btn[aria-pressed=true] .cz-layout-tile{background:var(--accent);border-color:var(--accent);box-shadow:0 0 0 3px var(--cz-ring),0 3px 0 3px color-mix(in srgb,var(--shade) 55%,transparent)}
.cz-layout-btn[aria-pressed=true] .cz-layout-tile i{background:var(--on-accent)}
.cz-layout-btn:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.cz-layout-btn:disabled{opacity:.55;cursor:not-allowed}
.cz-layout-btn:disabled .cz-layout-tile{transform:none}
.cz-layout-hint{font-size:11.5px;line-height:1.35;font-weight:550;color:var(--cz-ink2)}
.cz-layout-btn[aria-pressed=true] .cz-layout-hint{color:var(--cz-ink)}
.cz-layout-err{font-size:12.5px;line-height:1.5;font-weight:600;color:var(--cz-danger)}

/* shape preview */
.cz-radii{display:flex;align-items:center;gap:18px;padding:14px;border-radius:14px;border:1px solid var(--cz-line);background:var(--cz-sunk)}
.cz-radii-frame{flex:none;display:grid;place-items:center;width:92px;height:72px;border:var(--bd) solid var(--cz-ink3);background:var(--cz-bg)}
.cz-radii-card{display:grid;place-items:center;width:64px;height:44px;border:var(--bd) solid var(--cz-accent);background:var(--cz-accent-soft)}
.cz-radii-chip{width:30px;height:16px;background:var(--cz-accent)}
.cz-radii dl{display:grid;grid-template-columns:auto auto;gap:3px 16px;font-variant-numeric:tabular-nums}
.cz-radii dt{color:var(--cz-ink2);font-weight:550}
.cz-radii dd{font-weight:650;text-align:right}

/* items (cards, rules, stickers) */
.cz-list{display:flex;flex-direction:column;gap:12px}
.cz-item{display:flex;flex-direction:column;gap:12px;padding:12px;border:1px solid var(--cz-line);border-radius:14px;background:var(--cz-bg)}
.cz-item-top{display:flex;align-items:center;gap:10px}
.cz-item-top .cz-input{flex:1;font-weight:600}
.cz-item-ico{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:var(--cz-fill);color:var(--cz-fill-ink)}
.cz-item-bar{display:flex;align-items:center;justify-content:space-between;gap:8px}
.cz-item-type{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--cz-ink2)}
.cz-badge{display:inline-flex;align-items:center;gap:4px;padding:2px 9px;border-radius:999px;background:var(--cz-card);border:1px solid var(--cz-line);font-size:11.5px;font-weight:650;color:var(--cz-ink)}
.cz-item-main{display:flex;flex-direction:column;gap:10px;transition:opacity var(--dur-1)}
.cz-item[data-hidden] .cz-item-main{opacity:.5}
.cz-actions{display:flex;align-items:center;gap:2px}
.cz-add-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.cz-add-grid .cz-btn{justify-content:flex-start}
.cz-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:22px 14px;border:1px dashed var(--cz-line2);border-radius:14px;color:var(--cz-ink2);text-align:center;font-weight:550}

/* css rules */
.cz-prop{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:8px}
.cz-prop-label{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cz-prop .cz-select-wrap{width:140px}
.cz-prop-range{display:flex;align-items:center;gap:4px;width:150px}
.cz-prop-range .cz-val{min-width:46px}

/* tags, links, chips */
.cz-tags{display:flex;flex-wrap:wrap;gap:7px;padding:8px;border:1px solid var(--cz-line);border-radius:12px;background:var(--cz-sunk);cursor:text;transition:border-color var(--dur-1),box-shadow var(--dur-1)}
.cz-tags:focus-within{border-color:var(--cz-accent);box-shadow:0 0 0 4px var(--cz-ring)}
.cz-tags input{flex:1;min-width:90px;height:30px;padding:0 4px;background:none;border:0;outline:0;font-weight:600}
.cz .cz-tags input:focus-visible{outline:0}
.cz-chip{display:inline-flex;align-items:center;gap:2px;height:30px;padding:0 4px 0 12px;border:1px solid var(--cz-line2);border-radius:999px;background:var(--cz-card);font-size:13px;font-weight:600}
.cz-chip button{display:grid;place-items:center;width:22px;height:22px;padding:0;border:0;border-radius:50%;background:none;color:var(--cz-ink2)}
.cz-chip button:hover{background:var(--cz-danger-soft);color:var(--cz-danger)}
.cz-link-row{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr) auto;gap:6px;align-items:center}
.cz-file-chip{display:flex;align-items:center;gap:10px;padding:8px 6px 8px 12px;border-radius:12px;border:1px solid var(--cz-line);background:var(--cz-sunk);font-weight:600}
.cz-file-chip span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cz-file-chip svg:first-child{flex:none;color:var(--cz-accent)}

/* friends */
.cz-friend{display:flex;align-items:center;gap:10px;padding:7px 8px 7px 10px;border:1px solid var(--cz-line);border-radius:12px;background:var(--cz-bg)}
.cz-rank{width:18px;text-align:center;font-weight:700;color:var(--cz-accent);font-variant-numeric:tabular-nums}
.cz-ava{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--cz-fill);color:var(--cz-fill-ink);font-size:14px;font-weight:700}
.cz-friend-name{flex:1;min-width:0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

/* stickers & photos */
.cz-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:10px}
.cz-thumb{display:grid;place-items:center;aspect-ratio:1;padding:6px;border:1px solid var(--cz-line2);border-radius:12px;
  background-color:var(--cz-bg);background-image:conic-gradient(color-mix(in srgb,var(--cz-ink) 12%,transparent) 25%,transparent 0 50%,color-mix(in srgb,var(--cz-ink) 12%,transparent) 0 75%,transparent 0);background-size:12px 12px}
.cz-thumb img{max-width:100%;max-height:100%;object-fit:contain}
.cz-thumb[aria-pressed=true]{border-color:var(--cz-accent);box-shadow:0 0 0 3px var(--cz-ring)}
.cz-pgrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cz-photo{display:flex;flex-direction:column;gap:8px;min-width:0;padding:8px;border:1px solid var(--cz-line);border-radius:14px;background:var(--cz-bg);transition:border-color var(--dur-1),opacity var(--dur-1)}
.cz-photo[data-drag]{opacity:.45}
.cz-photo[data-over]{border-color:var(--cz-accent);box-shadow:0 0 0 3px var(--cz-ring)}
.cz-photo-tile{position:relative;display:grid;place-items:center;aspect-ratio:1;overflow:hidden;border-radius:9px;background:var(--cz-sunk);color:var(--cz-ink3);cursor:grab}
.cz-photo-tile:active{cursor:grabbing}
.cz-photo-tile img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;-webkit-user-drag:none}
.cz-photo-grip,.cz-photo-likes{position:absolute;display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;background:color-mix(in srgb,var(--cz-sunk) 78%,transparent);color:var(--cz-ink);font-size:12px;font-weight:650;backdrop-filter:blur(4px)}
.cz-photo-grip{top:6px;left:6px;padding:4px}
.cz-photo-likes{left:6px;bottom:6px}
.cz-photo .cz-input{min-height:34px;padding:4px 9px;font-size:12.5px}
.cz-photo-bar{display:flex;align-items:center;justify-content:space-between}

/* spinner */
.cz-spin{animation:cz-spin .8s linear infinite}
@keyframes cz-spin{to{transform:rotate(360deg)}}

/* touch + small screens */
@media (pointer:coarse){
  .cz-ibtn{min-width:40px;height:40px}
  .cz-btn,.cz-input,.cz-select{min-height:46px}
  .cz-btn--sm{min-height:40px}
}
@media (max-width:700px){
  /* a bottom sheet that leaves the top of the page visible, so every colour / layout change can be seen as it is made */
  .cz{top:auto;left:0;right:0;bottom:0;width:auto;max-width:none;height:min(58vh,560px);height:min(58dvh,560px);
    border-left:0;border-top:1px solid var(--cz-line2);border-radius:20px 20px 0 0;box-shadow:0 -14px 40px -12px color-mix(in srgb,var(--shade) 80%,transparent)}
  .cz-head{position:relative;padding-top:20px}
  .cz-head::before{content:"";position:absolute;left:50%;top:8px;width:40px;height:5px;margin-left:-20px;border-radius:9px;background:var(--cz-line2)}
  .cz-body{padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))}
  .cz-foot{padding-bottom:calc(14px + env(safe-area-inset-bottom,0px))}
  .cz-pill{right:12px;bottom:calc(var(--nav-h,72px) + 12px)}
  /* the page can scroll far enough to bring the part being edited above the sheet */
  body.cz-phone .page.editing{padding-bottom:min(60dvh,580px)}
  .cz-colors .cz-color{padding:9px 8px}
}
@media (prefers-reduced-motion:reduce){
  .cz,.cz *,.cz-pill,.cz-pill *{animation:none!important;transition:none!important}
}
`;

// ═══ 3. UI PRIMITIVES ═══════════════════════════════════════════════════════

/** Collapsible group. Re-mount it (change `key`) to re-open it. */
function Section({ title, icon: Icon, hint, meta, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="cz-sec" data-open={open}>
      <h3 className="cz-sec-h">
        <button type="button" className="cz-sec-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {Icon && <Icon className="cz-sec-ico" size={20} weight="fill" aria-hidden="true" />}
          <span className="cz-sec-title">{title}</span>
          {meta != null && <span className="cz-sec-meta">{meta}</span>}
          <CaretDown className="cz-chev" size={14} weight="bold" aria-hidden="true" />
        </button>
      </h3>
      <div id={id} className="cz-sec-panel" role="region" aria-label={title}>
        <div className="cz-sec-inner">
          <div className="cz-stack">
            {hint && <p className="cz-hint">{hint}</p>}
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}

function Field({ label, count, max, children }) {
  return (
    <label className="cz-field">
      <span className="cz-label">
        <span>{label}</span>
        {max != null && <span className="cz-count" data-warn={count >= max * 0.9 || undefined}>{count}/{max}</span>}
      </span>
      {children}
    </label>
  );
}

function Group({ label, children }) {
  return (
    <div className="cz-field" role="group" aria-label={label}>
      <span className="cz-label">{label}</span>
      {children}
    </div>
  );
}

function TextField({ label, value = '', onChange, max, placeholder }) {
  return (
    <Field label={label} count={value.length} max={max}>
      <input className="cz-input" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function Select({ label, ariaLabel, value, onChange, lead: Lead, disabled, children }) {
  const control = (
    <span className="cz-select-wrap" data-lead={Lead ? '' : undefined}>
      {Lead && <Lead className="cz-lead" size={14} weight="bold" aria-hidden="true" />}
      <select className="cz-select" value={value} onChange={onChange} disabled={disabled} aria-label={label ? undefined : ariaLabel}>{children}</select>
      <CaretDown className="cz-caret" size={14} weight="bold" aria-hidden="true" />
    </span>
  );
  return label ? <Field label={label}>{control}</Field> : control;
}

function Segmented({ label, value, options, onChange }) {
  const name = useId();
  return (
    <div className="cz-field" role="radiogroup" aria-label={label}>
      <span className="cz-label">{label}</span>
      <div className="cz-seg">
        {options.map((o) => (
          <label key={o} className="cz-seg-opt">
            <input className="cz-vh" type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} />
            <span>{sentence(o)}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function Switch({ checked, onChange, children }) {
  return (
    <label className="cz-switch">
      <span>{children}</span>
      <input className="cz-vh" type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="cz-track" aria-hidden="true" />
    </label>
  );
}

function RangeInput({ value, min, max, step = 1, onChange, label }) {
  const pct = clamp(((value - min) / (max - min)) * 100, 0, 100);
  return (
    <input className="cz-range" type="range" min={min} max={max} step={step} value={value} aria-label={label}
      style={{ '--pct': `${pct}%` }} onChange={(e) => onChange(Number(e.target.value))} />
  );
}

function Range({ label, display, ...rest }) {
  return (
    <label className="cz-field">
      <span className="cz-label"><span>{label}</span><span className="cz-val">{display}</span></span>
      <RangeInput label={label} {...rest} />
    </label>
  );
}

function ColorField({ label, value, onChange }) {
  return (
    <label className="cz-color">
      <span className="cz-swatch"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} /></span>
      <span className="cz-color-name">{label}</span>
      <span className="cz-color-hex">{String(value).toUpperCase()}</span>
    </label>
  );
}

/** Tells the person when their text or link colour is hard to read on their cards, and offers the nearest colour that is (WCAG AA, 4.5:1).
 *  Only the colours are judged: a background picture is not, because its pixels are unknown here. */
function ContrastNotes({ th, onFix }) {
  const { checks } = themeContrast(th);
  const bad = checks.filter((c) => !c.ok);
  if (!bad.length) return <p className="cz-hint cz-contrast-ok"><Check size={14} weight="bold" aria-hidden="true" />Text and links are easy to read.</p>;
  return (
    <div className="cz-contrast" role="status" aria-live="polite">
      {bad.map((c) => (
        <div className="cz-contrast-item" key={c.id}>
          <WarningCircle size={18} weight="fill" aria-hidden="true" />
          <span className="cz-contrast-text">{c.label} is hard to read on your cards.<small>Contrast {c.ratio.toFixed(1)}:1, it should be at least {c.min}:1.</small></span>
          <button type="button" className="cz-btn cz-contrast-fix" onClick={() => onFix(c.key, c.fix)} aria-label={`Use ${c.fix.toUpperCase()} for ${c.label.toLowerCase()}`}>
            <i className="cz-contrast-dot" style={{ background: c.fix }} aria-hidden="true" />Fix
          </button>
        </div>
      ))}
    </div>
  );
}

/** Styled file picker. Hands back a plain array of Files and resets itself so the same file can be chosen twice. */
function FilePick({ children, icon: Icon = UploadSimple, accept = 'image/*', multiple, disabled, block, onFiles }) {
  return (
    <label className={cx('cz-btn cz-file', block && 'cz-btn--block')} aria-disabled={disabled || undefined}>
      <Icon size={16} weight="bold" aria-hidden="true" />
      {children}
      <input className="cz-vh" type="file" accept={accept} multiple={multiple} disabled={disabled}
        onChange={(e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) onFiles(fs); }} />
    </label>
  );
}

function IconButton({ icon: Icon, label, onClick, disabled, danger }) {
  return (
    <button type="button" className={cx('cz-ibtn', danger && 'cz-ibtn--danger')} title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon size={16} weight="bold" aria-hidden="true" />
    </button>
  );
}

/** Two-step delete: first click arms it, second click confirms. Disarms on blur or after 4s. */
function DangerButton({ label = 'Delete', onConfirm, disabled }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return undefined;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  const text = armed ? `Confirm: ${label.toLowerCase()}` : label;
  return (
    <button type="button" className="cz-ibtn cz-ibtn--danger" data-armed={armed || undefined} disabled={disabled}
      title={text} aria-label={text} onBlur={() => setArmed(false)}
      onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? <><Check size={14} weight="bold" aria-hidden="true" />Delete?</> : <Trash size={16} weight="bold" aria-hidden="true" />}
    </button>
  );
}

function Empty({ icon: Icon, children }) {
  return (
    <div className="cz-empty">
      <Icon size={24} weight="duotone" aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

// ═══ 4. EDITORS ═════════════════════════════════════════════════════════════

/** Chips for a list of short strings. Enter or comma adds, Backspace on empty removes the last one. */
function TagInput({ tags, max, onChange, placeholder, label }) {
  const [text, setText] = useState('');
  const ref = useRef(null);
  const commit = (raw) => {
    const add = raw.split(',').map((x) => x.trim()).filter(Boolean).filter((t, i, a) => a.indexOf(t) === i && !tags.includes(t));
    if (add.length) onChange([...tags, ...add].slice(0, max));
    setText('');
  };
  return (
    <div className="cz-tags" onClick={() => ref.current?.focus()}>
      {tags.map((t) => (
        <span className="cz-chip" key={t}>{t}
          <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}><X size={11} weight="bold" aria-hidden="true" /></button>
        </span>
      ))}
      <input ref={ref} value={text} aria-label={label} disabled={tags.length >= max}
        placeholder={tags.length ? '' : placeholder}
        onChange={(e) => (e.target.value.includes(',') ? commit(e.target.value) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); commit(text); }
          else if (e.key === 'Backspace' && !text && tags.length) onChange(tags.slice(0, -1));
        }}
        onBlur={() => commit(text)} />
    </div>
  );
}

function LinksEditor({ links, onChange }) {
  const set = (i, patch) => onChange(links.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="cz-list">
      {links.map((l, i) => (
        <div className="cz-link-row" key={i}>
          <input className="cz-input" placeholder="Label" aria-label={`Link ${i + 1} label`} value={l.label || ''} onChange={(e) => set(i, { label: e.target.value })} />
          <input className="cz-input" placeholder="https://…" inputMode="url" aria-label={`Link ${i + 1} address`} value={l.url || ''} onChange={(e) => set(i, { url: e.target.value })} />
          <IconButton icon={X} label="Remove link" onClick={() => onChange(links.filter((_, j) => j !== i))} />
        </div>
      ))}
      <button type="button" className="cz-btn cz-btn--sm cz-btn--dashed cz-btn--block" disabled={links.length >= MAX_LINKS} onClick={() => onChange([...links, { label: '', url: '' }])}>
        <Plus size={14} weight="bold" aria-hidden="true" />Add a link
      </button>
    </div>
  );
}

function CardBody({ c, setContent, goTab, friends = [] }) {
  switch (c.type) {
    case 'about':
    case 'text': {
      const body = c.content.body || '';
      return (
        <div className="cz-field">
          <textarea className="cz-textarea" rows={4} maxLength={3000} value={body} aria-label={`${c.title || 'Card'} text`}
            onChange={(e) => setContent({ ...c.content, body: e.target.value })} />
          <p className="cz-hint">Supports <code>**bold**</code>, <code>*italic*</code> and <code>[link text](https://…)</code>.</p>
        </div>
      );
    }
    case 'links':
      return <LinksEditor links={c.content.links || []} onChange={(links) => setContent({ links })} />;
    case 'interests':
      return (
        <div className="cz-field">
          <TagInput label="Add an interest" tags={c.content.interests || []} max={MAX_INTERESTS} placeholder="Type an interest and press Enter"
            onChange={(interests) => setContent({ interests })} />
          <p className="cz-hint">{(c.content.interests || []).length} of {MAX_INTERESTS}. Press Enter or comma to add.</p>
        </div>
      );
    case 'gallery':
      return <p className="cz-hint">Shows your photos. Add and arrange them in <button type="button" className="cz-link" onClick={() => goTab('Media')}>Media</button>.</p>;
    case 'guestbook':
      return <p className="cz-hint">Shows what visitors write. Choose who can write in <button type="button" className="cz-link" onClick={() => goTab('Profile')}>Profile</button>.</p>;
    case 'top_friends':
      if (!Array.isArray(c.content.friends)) return <p className="cz-hint">Shows your main Top 8. Choose them in <button type="button" className="cz-link" onClick={() => goTab('Profile')}>Profile</button>. Add another Top friends card for a separate group.</p>;
      return <CardTopFriends friends={friends} selected={c.content.friends} onChange={(ids) => setContent({ ...c.content, friends: ids })} />;
    default:
      return null;
  }
}

function CardItem({ c, first, last, busy, onTitle, onMove, onToggle, onDelete, setContent, goTab, friends, phone, phoneOrder }) {
  const { label, icon: Icon } = typeMeta(c.type);
  const hidden = phone ? !(c.phone_layout?.visible ?? c.visible) : !c.visible;
  return (
    <li className="cz-item" data-hidden={hidden || undefined}>
      <div className="cz-item-top">
        <span className="cz-item-ico"><Icon size={20} weight="fill" aria-hidden="true" /></span>
        <input className="cz-input" value={c.title || ''} maxLength={60} placeholder="Card title" aria-label={`${label} card title`} onChange={(e) => onTitle(e.target.value)} />
      </div>
      <div className="cz-item-bar">
        <span className="cz-item-type">
          {phone && <span className="cz-badge">#{phoneOrder}</span>}
          {label}
          {hidden && <span className="cz-badge"><EyeSlash size={12} weight="bold" aria-hidden="true" />Hidden</span>}
        </span>
        <span className="cz-actions">
          <IconButton icon={ArrowUp} label="Move up" disabled={first} onClick={() => onMove(-1)} />
          <IconButton icon={ArrowDown} label="Move down" disabled={last} onClick={() => onMove(1)} />
          <IconButton icon={hidden ? Eye : EyeSlash} label={hidden ? 'Show card' : 'Hide card'} onClick={onToggle} />
          <DangerButton label="Delete card" disabled={busy} onConfirm={onDelete} />
        </span>
      </div>
      <div className="cz-item-main"><CardBody c={c} setContent={setContent} goTab={goTab} friends={friends} /></div>
    </li>
  );
}

/** One control for one CSS property — picks the right input from the property's spec. */
function PropControl({ k, v, onChange }) {
  const sp = PROPS[k];
  if (sp.type === 'color') {
    return <span className="cz-swatch"><input type="color" aria-label={sp.label} value={v.slice(0, 7)} onChange={(e) => onChange(e.target.value)} /></span>;
  }
  if (sp.type === 'enum') {
    return <Select ariaLabel={sp.label} value={v} onChange={(e) => onChange(e.target.value)}>{sp.opts.map((o) => <option key={o}>{o}</option>)}</Select>;
  }
  const cfg = sp.type === 'px'
    ? { min: sp.min, max: sp.max, val: parseInt(v, 10), out: (n) => `${n}px`, show: (n) => `${n}px` }
    : sp.type === 'rotate'
      ? { min: -20, max: 20, val: parseInt(v.slice(7), 10), out: (n) => `rotate(${n}deg)`, show: (n) => `${n}°` }
      : { min: 0.1, max: 1, step: 0.1, val: Number(v), out: (n) => (n >= 1 ? '1' : n.toFixed(1)), show: (n) => `${Math.round(n * 100)}%` };
  const val = Number.isNaN(cfg.val) ? cfg.min : cfg.val;
  return (
    <span className="cz-prop-range">
      <RangeInput label={sp.label} min={cfg.min} max={cfg.max} step={cfg.step || 1} value={val} onChange={(n) => onChange(cfg.out(n))} />
      <span className="cz-val">{cfg.show(val)}</span>
    </span>
  );
}

function RuleEditor({ r, i, ctx }) {
  const { setRule, setProp, dropProp, setDraft } = ctx;
  const entries = Object.entries(r.p);
  return (
    <li className="cz-item">
      <div className="cz-item-top">
        <Select ariaLabel="Element" value={r.s} onChange={(e) => setRule(i, { s: e.target.value })}>
          {Object.entries(SELECTORS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <IconButton icon={Trash} danger label="Delete rule" onClick={() => setDraft((d) => ({ ...d, css: d.css.filter((_, j) => j !== i) }))} />
      </div>
      {entries.map(([k, v]) => (
        <div className="cz-prop" key={k}>
          <span className="cz-prop-label">{PROPS[k].label}</span>
          <PropControl k={k} v={v} onChange={(nv) => setProp(i, k, nv)} />
          <IconButton icon={X} label={`Remove ${PROPS[k].label}`} onClick={() => dropProp(i, k)} />
        </div>
      ))}
      {entries.length < MAX_PROPS && (
        <Select lead={Plus} ariaLabel="Add a property" value="" onChange={(e) => e.target.value && setProp(i, e.target.value, PROPS[e.target.value].def)}>
          <option value="">Add a property…</option>
          {Object.keys(PROPS).filter((k) => !(k in r.p)).map((k) => <option key={k} value={k}>{PROPS[k].label}</option>)}
        </Select>
      )}
    </li>
  );
}

function PhotoGrid({ ctx }) {
  const { photos, img, run, reload, movePhoto } = ctx;
  const [dragI, setDragI] = useState(null);
  const [overI, setOverI] = useState(null);
  const end = () => { setDragI(null); setOverI(null); };
  return (
    <ul className="cz-pgrid">
      {photos.map((p, i) => (
        <li key={p.id} className="cz-photo" data-drag={dragI === i || undefined} data-over={(overI === i && dragI !== i) || undefined}
          onDragEnter={() => dragI != null && setOverI(i)} onDragOver={(e) => e.preventDefault()}
          onDrop={() => { if (dragI != null && dragI !== i) movePhoto(dragI, i); end(); }}>
          <div className="cz-photo-tile" draggable onDragStart={() => setDragI(i)} onDragEnd={end}>
            {img[p.path] ? <img src={img[p.path]} alt="" draggable={false} /> : <ImageIcon size={28} weight="duotone" aria-hidden="true" />}
            <span className="cz-photo-grip" aria-hidden="true"><DotsSixVertical size={14} weight="bold" /></span>
            <span className="cz-photo-likes"><Heart size={11} weight="fill" aria-hidden="true" />{p.like_count ?? 0}<span className="cz-vh"> likes</span></span>
          </div>
          <input className="cz-input" defaultValue={p.caption || ''} placeholder="Add a caption" maxLength={300} aria-label={`Caption for photo ${i + 1}`}
            onBlur={(e) => e.target.value !== (p.caption || '') && run(async () => { await social.setCaption(p.id, e.target.value); await reload(); })} />
          <div className="cz-photo-bar">
            <span className="cz-actions">
              <IconButton icon={CaretLeft} label="Move earlier" disabled={i === 0} onClick={() => movePhoto(i, i - 1)} />
              <IconButton icon={CaretRight} label="Move later" disabled={i === photos.length - 1} onClick={() => movePhoto(i, i + 1)} />
            </span>
            <DangerButton label="Delete photo" onConfirm={() => run(async () => { await social.deletePhoto(p); await reload(); })} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TopFriends({ ctx }) {
  const { draft, setDraft, fl, moveTop } = ctx;
  const available = fl.filter((f) => !draft.top.includes(f.id));
  return (
    <Section title="Top friends" icon={UsersThree} meta={`${draft.top.length}/${MAX_TOP}`}>
      {!fl.length && <p className="cz-hint">Add some friends first, then pick your top {MAX_TOP} here.</p>}
      {draft.top.length > 0 && (
        <ul className="cz-list">
          {draft.top.map((id, i) => {
            const f = fl.find((x) => x.id === id);
            return f && (
              <li className="cz-friend" key={id}>
                <span className="cz-rank">{i + 1}</span>
                <span className="cz-ava" aria-hidden="true">{(f.display_name || '?').charAt(0).toUpperCase()}</span>
                <span className="cz-friend-name">{f.display_name}</span>
                <span className="cz-actions">
                  <IconButton icon={ArrowUp} label={`Move ${f.display_name} up`} disabled={i === 0} onClick={() => moveTop(i, -1)} />
                  <IconButton icon={ArrowDown} label={`Move ${f.display_name} down`} disabled={i === draft.top.length - 1} onClick={() => moveTop(i, 1)} />
                  <IconButton icon={X} label={`Remove ${f.display_name}`} onClick={() => setDraft((d) => ({ ...d, top: d.top.filter((x) => x !== id) }))} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {draft.top.length < MAX_TOP && available.length > 0 && (
        <Select lead={Plus} ariaLabel="Add a friend" value="" onChange={(e) => e.target.value && setDraft((d) => ({ ...d, top: [...d.top, e.target.value] }))}>
          <option value="">Add a friend…</option>
          {available.map((f) => <option key={f.id} value={f.id}>{f.display_name}</option>)}
        </Select>
      )}
      {draft.top.length >= MAX_TOP && <p className="cz-hint">Your top {MAX_TOP} is full. Remove someone to add another.</p>}
    </Section>
  );
}

/** Per-card top friends: a second (or third) card has its own group, title and order. */
function CardTopFriends({ friends = [], selected = [], onChange }) {
  const ids = selected.filter((id) => friends.some((f) => f.id === id));
  const chosen = ids.map((id) => friends.find((f) => f.id === id)).filter(Boolean);
  const available = friends.filter((f) => !ids.includes(f.id));
  const move = (i, dir) => {
    const j = i + dir; if (j < 0 || j >= ids.length) return;
    const next = [...ids]; [next[i], next[j]] = [next[j], next[i]]; onChange(next);
  };
  return (
    <div className="cz-field">
      <p className="cz-hint">Choose up to {MAX_TOP} friends for this card. Each top-friends card keeps its own group; changes apply with Save changes.</p>
      {!friends.length && <p className="cz-hint">Add some friends first, then choose them here.</p>}
      {chosen.length > 0 && (
        <ul className="cz-list">
          {chosen.map((f, i) => (
            <li className="cz-friend" key={f.id}>
              <span className="cz-rank">{i + 1}</span>
              <span className="cz-ava" aria-hidden="true">{(f.display_name || '?').charAt(0).toUpperCase()}</span>
              <span className="cz-friend-name">{f.display_name}</span>
              <span className="cz-actions">
                <IconButton icon={ArrowUp} label={`Move ${f.display_name} up`} disabled={i === 0} onClick={() => move(i, -1)} />
                <IconButton icon={ArrowDown} label={`Move ${f.display_name} down`} disabled={i === chosen.length - 1} onClick={() => move(i, 1)} />
                <IconButton icon={X} label={`Remove ${f.display_name}`} onClick={() => onChange(ids.filter((id) => id !== f.id))} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {ids.length < MAX_TOP && available.length > 0 && (
        <Select lead={Plus} ariaLabel="Add a friend to this card" value="" onChange={(e) => e.target.value && onChange([...ids, e.target.value])}>
          <option value="">Add a friend…</option>
          {available.map((f) => <option key={f.id} value={f.id}>{f.display_name}</option>)}
        </Select>
      )}
      {ids.length >= MAX_TOP && <p className="cz-hint">This card is full. Remove someone to add another.</p>}
      {ids.length === 0 && friends.length > 0 && <p className="cz-hint">No one on this card yet.</p>}
    </div>
  );
}

function FileChip({ icon: Icon, children, onRemove, removeLabel }) {
  return (
    <div className="cz-file-chip">
      <Icon size={18} weight="duotone" aria-hidden="true" />
      <span>{children}</span>
      <IconButton icon={X} label={removeLabel} onClick={onRemove} />
    </div>
  );
}

function MusicSection({ ctx }) {
  const { draft, setMusic, run, busy } = ctx;
  const m = draft.fields.music || {};
  const orig = draft.origMusic || {};

  // The cover picture uploaded during this edit session (not the saved one) is deleted as soon as it is replaced or removed.
  const dropCover = () => { if (m.cover && m.cover !== orig.cover) media.deleteImage(m.cover).catch(() => {}); };
  const upload = (file) => run(async () => {
    const path = await media.uploadImage(file, 'cover');
    dropCover();
    setMusic({ cover: path });
  });
  const remove = () => { dropCover(); setMusic({ cover: '' }); };

  return (
    <Section title="Music" icon={MusicNotes} defaultOpen={!!m.url}>
      <Field label="YouTube link">
        <input className="cz-input" placeholder="https://www.youtube.com/watch?v=…" value={m.url || ''} onChange={(e) => setMusic({ url: e.target.value.trim() })} />
      </Field>
      <p className="cz-hint">Only YouTube links are supported. They play in the app's music player (cover art, queue, mini player); the video only shows if a listener opens it. Music files can't be uploaded.</p>
      <div className="cz-grid2">
        <TextField label="Title" max={80} value={m.title || ''} onChange={(v) => setMusic({ title: v })} />
        <TextField label="Artist" max={80} value={m.artist || ''} onChange={(v) => setMusic({ artist: v })} />
      </div>
      <Group label="Cover image">
        {m.cover ? (
          <FileChip icon={ImageSquare} removeLabel="Remove cover image" onRemove={remove}>Cover image added</FileChip>
        ) : (
          <FilePick disabled={busy} block onFiles={(fs) => upload(fs[0])}>Choose cover image</FilePick>
        )}
      </Group>
    </Section>
  );
}

// ═══ 5. TABS ════════════════════════════════════════════════════════════════

/** Who am I — identity, privacy, top friends, music. */
function ProfileTab({ ctx }) {
  const { draft, setField, locs, run, busy, reload, notify } = ctx;
  const [crop, setCrop] = useState(null);
  const pick = (file) => {
    if (!file) return;
    if (file.type === 'image/gif') return run(async () => { await profiles.setAvatar(file); await reload(); notify('Avatar updated'); });   // cropping would freeze the animation
    setCrop(file);
  };
  return (
    <>
      <Section title="Basics" icon={UserCircle}>
        <Group label="Avatar">
          <FilePick disabled={busy} block onFiles={(fs) => pick(fs[0])}>Change avatar</FilePick>
          <p className="cz-hint">Drag and zoom the square before saving.</p>
        </Group>
        <TextField label="Display name" max={50} value={draft.fields.display_name} onChange={(v) => setField('display_name', v)} />
        <TextField label="Mood or headline" max={80} value={draft.fields.headline || ''} onChange={(v) => setField('headline', v)} />
        <Field label="Locality"><LocalityPicker locs={locs} value={draft.fields.locality_id ?? ''} onChange={(id) => setField('locality_id', id ? +id : null)} emptyLabel="Not set" ariaLabel="Locality" /></Field>
      </Section>

      <Section title="Privacy" icon={ShieldCheck}>
        <Segmented label="Who can write on your guestbook" value={draft.fields.wall_policy} options={['everyone', 'friends', 'nobody']} onChange={(v) => setField('wall_policy', v)} />
        <Switch checked={!!draft.fields.show_on_map} onChange={(v) => setField('show_on_map', v)}>Show me on my friends’ map</Switch>
        <Group label="Your data">
          <button type="button" className="cz-btn cz-btn--block" disabled={busy}
            onClick={() => run(async () => { download('fiiyou-data.json', await auth.exportMyData()); notify('Data exported'); })}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />Export my data
          </button>
          <p className="cz-hint">A copy of everything you have on fiiyou, as one file.</p>
        </Group>
      </Section>

      <TopFriends ctx={ctx} />
      <MusicSection ctx={ctx} />
      {crop && <AvatarCrop file={crop} onCancel={() => setCrop(null)} onDone={async (blob) => { setCrop(null); await run(async () => { await profiles.setAvatar(blob); await reload(); notify('Avatar updated'); }); }} />}
    </>
  );
}

function ThemeSelect({ k, th, setTheme }) {
  return (
    <Select label={sentence(k)} value={th[k]} onChange={(e) => setTheme(k, e.target.value)}>
      {OPTIONS[k].filter((o) => o !== 'custom' || th.font_file).map((o) => <option key={o}>{o}</option>)}
    </Select>
  );
}

function ThemeGroup({ name, icon, ctx, intro }) {
  return (
    <Section title={name} icon={icon} defaultOpen={false}>
      {intro}
      <div className="cz-grid2">{groupKeys(name).map((k) => <ThemeSelect key={k} k={k} th={ctx.th} setTheme={ctx.setTheme} />)}</div>
    </Section>
  );
}

function Presets({ ctx }) {
  const { th, setDraft } = ctx;
  return (
    <div className="cz-presets">
      {PRESETS.map((p) => {
        const active = Object.entries(p.theme).every(([k, v]) => th[k] === v);
        return (
          <button key={p.id} type="button" className="cz-preset" aria-pressed={active} title={p.name}
            onClick={() => setDraft((d) => ({ ...d, theme: { ...p.theme, ...(d.theme.bg_image ? { bg_image: d.theme.bg_image } : {}), ...(d.theme.font_file ? { font_file: d.theme.font_file } : {}) } }))}>
            <span className="cz-preset-tile" style={{ background: p.theme.bg_color }}>
              <span className="cz-pv-card" style={{ background: p.theme.card_color }}>
                <span className="cz-pv-line" style={{ background: p.theme.text_color }} />
                <span className="cz-pv-line" style={{ background: p.theme.text_color }} />
                <span className="cz-pv-pill" style={{ background: p.theme.accent_color }} />
              </span>
              {active && <span className="cz-preset-check"><Check size={11} weight="bold" aria-hidden="true" /></span>}
            </span>
            <span className="cz-preset-name">{p.name}</span>
          </button>
        );
      })}
    </div>
  );
}

function BackgroundSection({ ctx, scope = 'desktop', defaultOpen }) {
  const phone = scope === 'phone';
  const { draft, setDraft, setTheme, th, run, busy, phoneTheme, setPhoneTheme, unsetPhoneTheme, phoneThemeOrig } = ctx;
  const bg = phone ? phoneTheme?.bg_image : draft.theme.bg_image;
  const dropOld = (old) => {
    if (!old) return;
    const orig = phone ? phoneThemeOrig.current?.bg_image : draft.origBg;
    if (old !== orig) media.deleteImage(old).catch(() => {});
  };
  const remove = () => {
    dropOld(bg);
    if (phone) unsetPhoneTheme('bg_image');
    else setDraft((d) => { const t = { ...d.theme }; delete t.bg_image; return { ...d, theme: t }; });
  };
  const upload = (file) => run(async () => {
    const old = bg;
    const p = await media.uploadImage(file, 'bg');
    dropOld(old);
    if (phone) setPhoneTheme({ bg_image: p });
    else setTheme('bg_image', p);
  });
  return (
    <Section title="Background" icon={ImageIcon} defaultOpen={defaultOpen ?? phone}>
      {!phone && <div className="cz-grid2">{groupKeys('Background').map((k) => <ThemeSelect key={k} k={k} th={th} setTheme={setTheme} />)}</div>}
      <Group label="Background image">
        {bg && (
          <FileChip icon={ImageSquare} removeLabel="Remove background image" onRemove={remove}>
            Background image added
          </FileChip>
        )}
        <FilePick disabled={busy} block onFiles={(fs) => upload(fs[0])}>{bg ? 'Replace image' : 'Upload image'}</FilePick>
        <p className="cz-hint">Large images are compressed automatically.</p>
      </Group>
    </Section>
  );
}

function FontSection({ ctx }) {
  const { draft, setDraft, run, busy } = ctx;
  const path = draft.theme.font_file;
  // a font uploaded during this edit session (not the saved one) is deleted as soon as it is replaced or removed
  const dropOld = (old) => { if (old && old !== draft.origFont) media.deleteFont(old).catch(() => {}); };
  const remove = () => {
    dropOld(path);
    setDraft((d) => {
      const t = { ...d.theme }; delete t.font_file;
      if (t.font === 'custom') t.font = THEME_DEFAULTS.font;
      if (t.name_font === 'custom') t.name_font = THEME_DEFAULTS.name_font;
      return { ...d, theme: t };
    });
  };
  return (
    <Section title="Custom font" icon={TextAa} defaultOpen={!!path}>
      {path && <FileChip icon={TextAa} removeLabel="Remove custom font" onRemove={remove}>Custom font added</FileChip>}
      <FilePick accept=".woff2,.woff,.otf,.ttf,font/woff2,font/woff,font/otf,font/ttf" icon={TextAa} disabled={busy} block
        onFiles={(fs) => run(async () => {
          const old = draft.theme.font_file;
          const p = await media.uploadFont(fs[0]);
          dropOld(old);
          setDraft((d) => ({ ...d, theme: { ...d.theme, font_file: p, font: 'custom' } }));
        })}>{path ? 'Replace font' : 'Upload font'}</FilePick>
      <p className="cz-hint">.woff2, .woff, .otf or .ttf, up to 300 KB. Applies to your body text right away. To use it for your name too, set <code>Name font</code> to custom under Type. Only upload fonts you have the right to use.</p>
    </Section>
  );
}

function ShapePreview({ r: [r1, r2, r3] }) {
  return (
    <div className="cz-radii">
      <div className="cz-radii-frame" style={{ borderRadius: r1 }} aria-hidden="true">
        <div className="cz-radii-card" style={{ borderRadius: r2 }}><div className="cz-radii-chip" style={{ borderRadius: r3 }} /></div>
      </div>
      <dl>
        <dt>Frame</dt><dd>{r1}px</dd>
        <dt>Cards</dt><dd>{r2}px</dd>
        <dt>Inner</dt><dd>{r3}px</dd>
      </dl>
    </div>
  );
}

/** Save the theme to a file or load one. Export uses the last saved version; import replaces the theme and closes the editor. */
function ThemeFileSection({ ctx }) {
  const { run, reload, notify, onClose, busy } = ctx;
  const [importing, setImporting] = useState(false);
  const exportTheme = () => run(async () => { download('fiiyou-theme.json', buildThemeExport(await profiles.getMyProfile(), await cardsApi.listMine())); notify('Theme exported'); });
  return (
    <Section title="Export & import" icon={DownloadSimple} defaultOpen={false}
      hint="Save your theme to a file, or load one. Export uses your last saved version. Importing replaces your current theme and closes this editor, so save or discard your changes first.">
      <div className="cz-grid2">
        <button type="button" className="cz-btn" disabled={busy} onClick={exportTheme}><DownloadSimple size={16} weight="bold" aria-hidden="true" />Export</button>
        <button type="button" className="cz-btn" disabled={busy} onClick={() => setImporting(true)}><UploadSimple size={16} weight="bold" aria-hidden="true" />Import</button>
      </div>
      {importing && createPortal(
        <ImportModal onClose={() => setImporting(false)} notify={notify} onDone={async () => { setImporting(false); await reload(); onClose(); }} />, document.body)}
    </Section>
  );
}

/** The owner's phone layout: one choice, saved on the profile with the phone theme, so every
 *  visitor sees it. The tiles are disabled while the saved profile loads, and the last good choice
 *  stays on screen when a save fails. */
function PhoneLayoutSection({ ctx }) {
  const { phoneTheme, setPhoneTheme, busy, layoutErr: layoutError } = ctx;   // (the context names it layoutErr: reading layoutError meant a failed layout save never showed)
  const loading = phoneTheme == null;              // the saved profile is still loading
  const current = layoutFromTheme(phoneTheme);     // no saved layout = Focused
  return (
    <Section title="Layout" icon={Layout}>
      <p className="cz-hint">How everyone sees your profile on a phone. A visitor can still pick another one for their own screen.</p>
      <div className="cz-presets" role="group" aria-label="Phone layout">
        {PHONE_PRESETS.map((p) => {
          const active = current === p.id;
          return (
            <button key={p.id} type="button" className="cz-preset cz-layout-btn" aria-pressed={active}
              aria-label={`${p.label}: ${p.hint}`} disabled={loading || busy}
              onClick={() => setPhoneTheme({ layout: p.id })}>
              <span className="cz-preset-tile cz-layout-tile" data-layout={p.id} aria-hidden="true">
                <i /><i /><i />
                {active && !loading && <span className="cz-preset-check"><Check size={11} weight="bold" aria-hidden="true" /></span>}
              </span>
              <span className="cz-preset-name">{p.label}</span>
              <span className="cz-layout-hint">{p.hint}</span>
            </button>
          );
        })}
      </div>
      {loading && <p className="cz-hint" role="status">Loading your phone layout…</p>}
      {layoutError && <p className="cz-layout-err" role="status">{layoutError}</p>}
    </Section>
  );
}

/** Phone-only options: layout, a background image of its own and the base text size.
 *  `shared` = the editor is on a real phone, where colours / shape / fonts follow below and apply everywhere. */
function PhoneThemeTab({ ctx, shared = false }) {
  const { phoneTheme, setPhoneTheme, unsetPhoneTheme } = ctx;
  return (
    <>
      <p className="cz-hint">{shared
        ? 'Layout, background image and text size apply on phones only. Everything from Themes down applies on every screen.'
        : 'These change how your profile looks on a phone only. Colors, fonts and shape stay the same everywhere: switch to Desktop to change them.'}</p>
      <PhoneLayoutSection ctx={ctx} />
      <BackgroundSection ctx={ctx} scope="phone" defaultOpen={!shared} />
      <Section title="Text size" icon={TextAa} defaultOpen={false}>
        <Select label="Base text size" value={phoneTheme?.font_size || ''}
          onChange={(e) => (e.target.value ? setPhoneTheme({ font_size: e.target.value }) : unsetPhoneTheme('font_size'))}>
          <option value="">Same as desktop</option>
          {OPTIONS.font_size.map((o) => <option key={o} value={o}>{o}px</option>)}
        </Select>
        <p className="cz-hint">Shrink long text to fit a small screen, or leave it on Same as desktop.</p>
      </Section>
    </>
  );
}

/** How does it look — easiest controls first, most advanced last. */
function ThemeTab({ ctx }) {
  const onPhone = ctx.narrow;                                        // the screen itself is a phone: no preview frame, so this tab has to offer everything
  if (ctx.device === 'phone' && !onPhone) return <PhoneThemeTab ctx={ctx} />;
  const { draft, setDraft, th, setTheme, r, setRule } = ctx;
  return (
    <>
      {onPhone && <PhoneThemeTab ctx={ctx} shared />}

      <Section title="Themes" icon={Sparkle} defaultOpen={!onPhone} hint="One tap sets colors, shape and fonts. You can still change anything after.">
        <Presets ctx={ctx} />
      </Section>

      <Section title="Colors" icon={Palette} defaultOpen>
        <div className="cz-colors">
          {COLOR_KEYS.map((k) => <ColorField key={k} label={colorLabel(k)} value={th[k]} onChange={(v) => setTheme(k, v)} />)}
        </div>
        <ContrastNotes th={th} onFix={(k, v) => setTheme(k, v)} />
      </Section>

      {onPhone
        ? (
          <Section title="Background style" icon={ImageIcon} defaultOpen={false} hint="How a background image is drawn. The image itself is set under Background above.">
            <div className="cz-grid2">{groupKeys('Background').map((k) => <ThemeSelect key={k} k={k} th={th} setTheme={setTheme} />)}</div>
          </Section>
        )
        : <BackgroundSection ctx={ctx} />}
      <ThemeGroup name="Shape" icon={Shapes} ctx={ctx} intro={<ShapePreview r={r} />} />
      <ThemeGroup name="Surface" icon={Stack} ctx={ctx} />
      <ThemeGroup name="Type" icon={TextAa} ctx={ctx} />
      <FontSection ctx={ctx} />

      <Section title="Fine-tune" icon={SlidersHorizontal} defaultOpen={false} meta={draft.css.length ? `${draft.css.length}` : undefined}
        hint="Style any part of your page. Only safe values are offered: no scripts, no outside images, nothing that can break the page.">
        {draft.css.length > 0 && (
          <ul className="cz-list">{draft.css.map((rule, i) => <RuleEditor key={i} r={rule} i={i} ctx={{ ...ctx, setRule }} />)}</ul>
        )}
        <button type="button" className="cz-btn cz-btn--dashed cz-btn--block" disabled={draft.css.length >= MAX_RULES}
          onClick={() => setDraft((d) => ({ ...d, css: [...d.css, { s: 'card', p: {} }] }))}>
          <Plus size={16} weight="bold" aria-hidden="true" />Add a style rule
        </button>
      </Section>

      <ThemeFileSection ctx={ctx} />
    </>
  );
}

/** What's on the page — the cards, and how the page is laid out. */
function ContentTab({ ctx }) {
  const { draft, setCard, move, movePhone, setPhoneLayout, drop, addCard, run, busy, goTab, device } = ctx;
  const phone = device === 'phone';
  const base = draft.cards.map((c, i) => ({ c, i })).filter(({ c }) => isFlow(c));
  const flow = phone
    ? [...base].sort((a, b) => phoneOrderOf(draft.cards, a.c) - phoneOrderOf(draft.cards, b.c))
    : base;
  return (
    <>
      <Section title="Cards" icon={Cards} meta={flow.length}
        hint={phone ? 'Order and visibility here change the phone layout only. The desktop page is not touched.' : 'Edit, reorder or hide the sections on your page.'}>
        {flow.length === 0 && <Empty icon={Cards}>No cards yet. Add one below.</Empty>}
        {flow.length > 0 && (
          <ul className="cz-list">
            {flow.map(({ c, i }, n) => (
              <CardItem key={c.id} c={c} busy={busy} first={n === 0} last={n === flow.length - 1} goTab={goTab} friends={ctx.fl}
                phone={phone} phoneOrder={phone ? n + 1 : undefined}
                onTitle={(title) => setCard(c.id, { title })}
                onMove={(dir) => (phone ? movePhone(c.id, dir) : move(i, dir))}
                onToggle={() => (phone
                  ? setPhoneLayout(c.id, { visible: !(c.phone_layout?.visible ?? c.visible) })
                  : setCard(c.id, { visible: !c.visible }))}
                onDelete={() => drop(c.id)}
                setContent={(content) => setCard(c.id, { content })} />
            ))}
          </ul>
        )}
        <p className="cz-sub">Add a card</p>
        <p className="cz-hint">New cards stay in this editor until you press Save changes.</p>
        <div className="cz-add-grid">
          {Object.entries(CARD_TYPES).map(([t, { label, icon: Icon }]) => (
            <button key={t} type="button" className="cz-btn cz-btn--sm" disabled={busy} onClick={() => addCard(t)}>
              <Icon size={16} weight="duotone" aria-hidden="true" />{label}
            </button>
          ))}
        </div>
      </Section>

      {!phone && (
        <Section title="Page layout" icon={Layout}>
          <div className="cz-grid2">{groupKeys('Layout').map((k) => <ThemeSelect key={k} k={k} th={ctx.th} setTheme={ctx.setTheme} />)}</div>
        </Section>
      )}
    </>
  );
}

function StickersSection({ ctx }) {
  const { stickers, s, sel, setSel, setCard, topZ, phoneTopZ, img, busy, addSticker, deleteSticker, th, device, setPhoneLayout } = ctx;
  const phone = device === 'phone';
  const m = s ? stickerModel(s, th) : null;
  const pl = s ? (s.phone_layout || {}) : {};
  // The Size slider reads and writes the free model's w (% of the phone page): 1.0x = STICKER_SIZE_BASE.
  const sizeX = (w) => Math.min(4, Math.max(0.5, Math.round(((typeof w === 'number' && w > 0 ? w : STICKER_SIZE_BASE) / STICKER_SIZE_BASE) * 10) / 10));
  return (
    // key re-opens this section whenever a sticker gets selected on the page
    <Section key={sel ? 'sel' : 'idle'} title="Stickers" icon={Sticker} meta={stickers.length || undefined}>
      <FilePick disabled={busy} block onFiles={(fs) => addSticker(fs[0])}>Add a sticker</FilePick>
      {phone
        ? <p className="cz-hint">Drag a sticker anywhere on the phone page. Drag its corner to resize, or use the slider.</p>
        : <p className="cz-hint">Drag a sticker to move it, drag its corner dot to resize. It gets pinned to the card or avatar highlighted while you drag, so it keeps its spot on phones and laptops.</p>}
      {stickers.length > 0 && (
        <div className="cz-thumbs">
          {stickers.map((c, n) => (
            <button key={c.id} type="button" className="cz-thumb" aria-pressed={c.id === sel} aria-label={`Select sticker ${n + 1}`} onClick={() => setSel(c.id)}>
              {img[c.content.images?.[0]] && <img src={img[c.content.images[0]]} alt="" />}
            </button>
          ))}
        </div>
      )}
      {s ? (phone ? (
        <div className="cz-item">
          <Range label="Size" display={`${sizeX(pl.w).toFixed(1)}×`} min={0.5} max={4} step={0.1} value={sizeX(pl.w)}
            onChange={(n) => setPhoneLayout(s.id, { w: Math.round(n * STICKER_SIZE_BASE * 100) / 100 })} />
          <div className="cz-item-bar">
            <span className="cz-actions">
              <button type="button" className="cz-btn cz-btn--sm" onClick={() => setPhoneLayout(s.id, { z: phoneTopZ + 1 })}><ArrowLineUp size={14} weight="bold" aria-hidden="true" />Front</button>
              <button type="button" className="cz-btn cz-btn--sm" onClick={() => setPhoneLayout(s.id, { z: 0 })}><ArrowLineDown size={14} weight="bold" aria-hidden="true" />Back</button>
            </span>
            <DangerButton label="Delete sticker" disabled={busy} onConfirm={() => deleteSticker(s)} />
          </div>
        </div>
      ) : (
        <div className="cz-item">
          <Range label="Rotate" display={`${s.rotation}°`} min={-180} max={180} value={s.rotation} onChange={(n) => setCard(s.id, { rotation: n })} />
          <Range label="Size" display={`${Math.round(m.w / 10)}%`} min={40} max={600} value={m.w} onChange={(n) => setCard(s.id, withModel(s, th, { w: n, h: Math.round((n * m.h) / m.w) }))} />
          <div className="cz-item-bar">
            <span className="cz-actions">
              <button type="button" className="cz-btn cz-btn--sm" onClick={() => setCard(s.id, { z: topZ + 1 })}><ArrowLineUp size={14} weight="bold" aria-hidden="true" />Front</button>
              <button type="button" className="cz-btn cz-btn--sm" onClick={() => setCard(s.id, { z: 0 })}><ArrowLineDown size={14} weight="bold" aria-hidden="true" />Back</button>
            </span>
            <DangerButton label="Delete sticker" disabled={busy} onConfirm={() => deleteSticker(s)} />
          </div>
        </div>
      )) : stickers.length > 0 && <p className="cz-hint">Select a sticker to edit it.</p>}
    </Section>
  );
}

/** Stickers (decoration on the page) and the photo gallery. */
function MediaTab({ ctx }) {
  const { photos, photoLimit, addPhotos, busy } = ctx;
  const note = photoLimitNote(photos.length, photoLimit);   // '' while there is room; otherwise says why "Add photos" is off
  const full = note !== '';
  return (
    <>
      <StickersSection ctx={ctx} />
      <Section title="Photos" icon={Images} meta={photos.length ? `${photos.length}/${photoLimit}` : undefined} hint={`Up to ${photoLimit} photos. Drag to reorder, or use the arrows. Captions appear in the pop-up. Changes here save immediately.`}>
        <FilePick multiple disabled={busy || full} block onFiles={addPhotos}>{full ? `Photo limit reached (${photoLimit})` : 'Add photos'}</FilePick>
        {full && <p className="cz-hint" role="status">{note}</p>}
        {photos.length === 0 ? <Empty icon={Images}>No photos yet. Large photos are compressed automatically.</Empty> : <PhotoGrid ctx={ctx} />}
      </Section>
    </>
  );
}

const PANELS = { Profile: ProfileTab, Theme: ThemeTab, Content: ContentTab, Media: MediaTab };

// ═══ 6. CUSTOMIZER ══════════════════════════════════════════════════════════

export default function Customizer({ draft, setDraft, onClose, reload, sel, setSel, notify, photos, img, collapsed, setCollapsed }) {
  const czRef = useRef(null); useSheetDrag(czRef, () => setCollapsed(true), { enabled: !collapsed });   // swipe the sheet down = tuck it away (same as the » button), your edits are kept
  // ── state ──────────────────────────────────────────────────────────────
  const [tab, setTab] = useState('Profile');
  const [job, setJob] = useState(null);          // null | 'work' | 'save'
  const [err, setErr] = useState('');
  const [fl, setFl] = useState([]);
  const [locs, setLocs] = useState([]);
  const [photoLimit, setPhotoLimit] = useState(MAX_PHOTOS);   // this person's photo limit (see social.myPhotoLimit)
  const [asking, setAsking] = useState(false);   // "Discard your changes?" prompt
  const narrow = usePhoneViewport();                                // a phone screen edits the phone layout directly: no device switch, no preview
  const [device, setDevice] = useState(() => (narrow ? 'phone' : 'desktop'));   // 'desktop' | 'phone'
  const [phoneTheme, setPhoneThemeState] = useState(null); // working phone_theme (null while loading)
  const phoneThemeOrig = useRef(null);                     // saved phone_theme, for cleanup + dirty
  const [layoutErr, setLayoutErr] = useState('');          // a failed phone-theme save: the choice stays, visitors keep the last saved one
  const prevRef = useRef(null);                            // the phone preview iframe
  const prevTimers = useRef([]);                           // pending "send the draft again" timers for a preview that is still booting
  const bodyRef = useRef(null);
  const startRef = useRef(null);
  if (startRef.current === null) startRef.current = draft.remixBase ?? JSON.stringify(draft);   // a remixed draft starts out unsaved
  const originalRef = useRef(null);
  if (originalRef.current === null) originalRef.current = { cards: draft.cards.map((c) => c) };

  const busy = job !== null;
  const saving = job === 'save';
  const phoneDirty = phoneTheme != null && JSON.stringify(phoneTheme) !== JSON.stringify(phoneThemeOrig.current);
  const dirty = useMemo(() => JSON.stringify(draft) !== startRef.current || phoneDirty, [draft, phoneDirty]);

  useEffect(() => { friends.listFriends().then(setFl).catch(() => {}); }, []);
  useEffect(() => { discover.listLocalities().then(setLocs).catch(() => {}); }, []);
  useEffect(() => { social.myPhotoLimit().then(setPhotoLimit); }, []);   // 15, or more if the admin lifted the limit for this person (never rejects: falls back to 15)
  useEffect(() => { if (sel) setTab('Media'); }, [sel]);                      // selecting a sticker on the page jumps to its controls
  useEffect(() => { bodyRef.current?.scrollTo({ top: 0 }); }, [tab]);        // every tab starts at the top
  useEffect(() => {   // the draft only carries the desktop theme; load the saved phone_theme once
    profiles.getMyProfile().then((p) => {
      const pt = p?.phone_theme && typeof p.phone_theme === 'object' && !Array.isArray(p.phone_theme) ? p.phone_theme : {};
      phoneThemeOrig.current = pt;
      setPhoneThemeState(draft.remixPhoneTheme !== undefined ? draft.remixPhoneTheme : pt);
    }).catch(() => { phoneThemeOrig.current = {}; setPhoneThemeState({}); });
  }, []);
  useEffect(() => {   // reserve room beside the sheet for the preview while in phone mode
    document.body.classList.toggle('cz-phone', device === 'phone' && !collapsed);
    return () => document.body.classList.remove('cz-phone');
  }, [device, collapsed]);
  useEffect(() => { if (narrow) setDevice('phone'); }, [narrow]);   // a phone screen has only the phone layout to edit
  useEffect(() => {   // the phone preview reports a finished sticker drag: write its phone position into the draft (nothing else)
    const onMessage = (event) => {
      if (event.origin !== window.location.origin || event.source !== prevRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object' || data.type !== 'fiiyou:phone-sticker' || typeof data.id !== 'string') return;
      setDraft((d) => {
        const card = d.cards.find((c) => c.id === data.id);
        if (!card || card.type !== 'sticker') return d;
        // The preview reports the sticker's WHOLE free layout ({ x, y, w, rot, z }, plus visible when it is
        // hidden on the phone), so it replaces the stored one: no old anchored key is left behind.
        const layout = cleanPhoneLayout(card, data.phone_layout);   // the preview is not the trust boundary: clamp it like a saved value
        return { ...d, cards: d.cards.map((c) => (c.id === card.id ? { ...c, phone_layout: layout } : c)) };
      });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [setDraft]);

  // ── derived ────────────────────────────────────────────────────────────
  const th = { ...THEME_DEFAULTS, ...draft.theme };
  const r = radii(draft.theme);
  const stickers = draft.cards.filter((c) => c.type === 'sticker');
  const s = stickers.find((c) => c.id === sel);
  const topZ = Math.max(0, ...stickers.map((c) => c.z));
  const phoneTopZ = Math.max(0, ...stickers.map((c) => phoneStickerLayout(c.phone_layout, c).z));   // stacking order on the phone page
  const phonePayload = useMemo(() => ({
    type: 'fiiyou:phone-draft',
    cards: draft.cards.map((c) => ({ id: c.id, phone_layout: c.phone_layout || {} })),
    phone_theme: phoneTheme || {},
    music_cover: (draft.fields.music || {}).cover || '',   // the cover being edited ('' = none), so the phone preview shows it before Save
  }), [draft, phoneTheme]);
  const phonePayloadRef = useRef(phonePayload);
  phonePayloadRef.current = phonePayload;   // the preview may finish loading after a later edit: send the latest draft, not the one it mounted with
  const postPhone = () => prevRef.current?.contentWindow?.postMessage(phonePayloadRef.current, window.location.origin);
  useEffect(() => {   // debounced live preview: post the phone draft to the preview iframe
    if (device !== 'phone' || collapsed) return undefined;
    const t = setTimeout(postPhone, 120);
    return () => clearTimeout(t);
  }, [device, collapsed, phonePayload]);
  useEffect(() => () => prevTimers.current.forEach(clearTimeout), []);

  // ── draft updaters ─────────────────────────────────────────────────────
  const setTheme = (k, v) => setDraft((d) => ({ ...d, theme: { ...d.theme, [k]: v } }));
  const setField = (k, v) => setDraft((d) => ({ ...d, fields: { ...d.fields, [k]: v } }));
  const setMusic = (p) => setDraft((d) => ({ ...d, fields: { ...d.fields, music: Object.fromEntries(Object.entries({ ...d.fields.music, ...p }).filter(([, v]) => v)) } }));
  const setCard = (id, p) => setDraft((d) => ({ ...d, cards: d.cards.map((c) => (c.id === id ? { ...c, ...p } : c)) }));
  const drop = (id) => setDraft((d) => ({ ...d, cards: d.cards.filter((x) => x.id !== id) }));
  const move = (i, dir) => setDraft((d) => {
    const c = [...d.cards];
    const f = c.map((x, k) => (isFlow(x) ? k : -1)).filter((k) => k >= 0);
    const a = f.indexOf(i), b = a + dir;
    if (b < 0 || b >= f.length) return d;
    [c[f[a]], c[f[b]]] = [c[f[b]], c[f[a]]];
    return { ...d, cards: c };
  });
  const moveTop = (i, dir) => setDraft((d) => {
    const t = [...d.top]; const j = i + dir;
    if (j < 0 || j >= t.length) return d;
    [t[i], t[j]] = [t[j], t[i]];
    return { ...d, top: t };
  });
  const setRule = (i, patch) => setDraft((d) => ({ ...d, css: d.css.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const setProp = (i, k, v) => setDraft((d) => ({ ...d, css: d.css.map((x, j) => (j === i ? { ...x, p: { ...x.p, [k]: v } } : x)) }));
  const dropProp = (i, k) => setDraft((d) => ({ ...d, css: d.css.map((x, j) => { if (j !== i) return x; const p = { ...x.p }; delete p[k]; return { ...x, p }; }) }));
  // Phone-only draft updates: never touch the desktop fields (x/y/w/h/z/rotation/visible/order).
  const setPhoneTheme = (patch) => setPhoneThemeState((pt) => ({ ...(pt || {}), ...patch }));
  const unsetPhoneTheme = (key) => setPhoneThemeState((pt) => { const n = { ...(pt || {}) }; delete n[key]; return n; });
  // Phone-only draft updates: never touch the desktop fields (x/y/w/h/z/rotation/visible/order). A sticker's
  // phone layout is the FREE model, cleaned like a saved value, so no old anchored key (pin / scale / edge)
  // survives a change here and every save writes the same shape the database validates.
  const setPhoneLayout = (id, patch) => setDraft((d) => ({ ...d, cards: d.cards.map((c) => {
    if (c.id !== id) return c;
    if (c.type !== 'sticker') return { ...c, phone_layout: { ...(c.phone_layout || {}), ...patch } };
    const base = isLegacyStickerLayout(c.phone_layout) ? {} : (c.phone_layout || {});   // an old anchored layout is replaced, not merged
    return { ...c, phone_layout: cleanPhoneLayout(c, { ...base, ...patch }) };
  }) }));
  const movePhone = (id, dir) => setDraft((d) => {
    const sorted = d.cards.filter(isFlow).sort((a, b) => phoneOrderOf(d.cards, a) - phoneOrderOf(d.cards, b));
    const i = sorted.findIndex((c) => c.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= sorted.length) return d;
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
    const orders = new Map(sorted.map((c, k) => [c.id, k]));
    return { ...d, cards: d.cards.map((c) => (orders.has(c.id) ? { ...c, phone_layout: { ...(c.phone_layout || {}), order: orders.get(c.id) } } : c)) };
  });

  // ── async actions ──────────────────────────────────────────────────────
  const run = async (fn, kind = 'work') => {
    setJob(kind); setErr('');
    try { await fn(); } catch (e) { setErr(friendlyError(e)); }
    setJob(null);
  };

  const cancel = () => {
    const b = draft.theme.bg_image;
    if (b && b !== draft.origBg) media.deleteImage(b).catch(() => {});
    const f = draft.theme.font_file;
    if (f && f !== draft.origFont) media.deleteFont(f).catch(() => {});
    const o = draft.origMusic || {}, n = draft.fields.music || {};
    if (n.cover && n.cover !== o.cover) media.deleteImage(n.cover).catch(() => {});
    if (phoneTheme?.bg_image && phoneTheme.bg_image !== phoneThemeOrig.current?.bg_image) media.deleteImage(phoneTheme.bg_image).catch(() => {});
    setAsking(false);
    onClose();
  };
  const requestCancel = () => (dirty ? setAsking(true) : cancel());

  const save = () => run(async () => {
    await profiles.updateMyProfile({ ...draft.fields, theme: draft.theme, custom_css: draft.css });
    if (phoneTheme) {
      try { await profiles.updateMyPhoneTheme(phoneTheme); setLayoutErr(''); }
      catch (e) {
        setLayoutErr('Your phone settings, including the layout, could not be saved, so visitors still see the last saved version.');
        throw e;
      }
    }
    await friends.setTopFriends(draft.top);
    if (draft.origBg && draft.origBg !== draft.theme.bg_image) media.deleteImage(draft.origBg).catch(() => {});
    if (draft.origFont && draft.origFont !== draft.theme.font_file) media.deleteFont(draft.origFont).catch(() => {});
    if (phoneThemeOrig.current?.bg_image && phoneThemeOrig.current.bg_image !== phoneTheme?.bg_image) media.deleteImage(phoneThemeOrig.current.bg_image).catch(() => {});
    { // files replaced or removed while editing are deleted now
      const o = draft.origMusic || {}, n = draft.fields.music || {};
      if (o.cover && o.cover !== n.cover) media.deleteImage(o.cover).catch(() => {});
    }
    const flow = draft.cards.filter((c) => c.type !== 'sticker');
    const removed = originalRef.current.cards.filter((o) => !draft.cards.some((c) => c.id === o.id));
    const madeIds = new Map();   // new-<id> -> the id createCard just assigned (needed to save a new card's phone layout)
    const res = await Promise.allSettled([
      ...draft.cards.map((c) => (c.type === 'sticker'
        ? cardsApi.updateCard(c.id, { x: c.x, y: c.y, w: c.w, h: c.h, z: c.z, rotation: c.rotation, visible: c.visible, content: c.content })
        : c._new || String(c.id).startsWith('new-')
          ? cardsApi.createCard({ type: c.type, title: c.title, content: c.type === 'links' ? { links: cleanLinks(c.content.links) } : c.content, visible: c.visible, x: c.x, y: flow.indexOf(c) * 10, w: c.w, h: c.h, z: c.z, rotation: c.rotation, style: c.style || {} }).then((made) => { madeIds.set(c.id, made.id); return made; })
          : cardsApi.updateCard(c.id, {
            y: flow.indexOf(c) * 10,
            title: c.title,
            content: c.type === 'links' ? { links: cleanLinks(c.content.links) } : c.content,
            visible: c.visible,
          }))),
      ...removed.map((c) => cardsApi.deleteCard(c)),
    ]);
    const bad = res.filter((x) => x.status === 'rejected');
    if (bad.length) throw new Error(`${bad.length === 1 ? 'One card or sticker' : `${bad.length} cards or stickers`} could not be saved. ${friendlyError(bad[0].reason)}`);
    const phoneRes = await Promise.allSettled(
      draft.cards.map((c) => cardsApi.updateCardPhoneLayout(madeIds.get(c.id) || c.id, c.phone_layout || {}))
    );
    const phoneBad = phoneRes.filter((x) => x.status === 'rejected');
    if (phoneBad.length) throw new Error(`${phoneBad.length === 1 ? 'One phone layout' : `${phoneBad.length} phone layouts`} could not be saved. ${friendlyError(phoneBad[0].reason)}`);
    await reload(); notify('Saved'); onClose();
  }, 'save');

  const addCard = (type) => {
    const meta = typeMeta(type);
    const content = type === 'top_friends' ? { friends: [...draft.top] } : meta.empty;   // a second group starts from the current Top 8, then can be changed
    const id = `new-${globalThis.crypto?.randomUUID?.() || Date.now()}`;
    const c = { id, type, title: meta.label, content, visible: true, x: 40, y: draft.cards.length * 10, w: 460, h: 260, z: 0, rotation: 0, style: {} };
    setDraft((d) => ({ ...d, cards: [...d.cards, c] }));   // created in the database only when Save is pressed
  };
  const addSticker = (file) => run(async () => {
    // Compressed first (max 420 px, ~45 KB WebP, transparency kept), and sized from the picture that is really stored.
    const { path, width, height } = await media.uploadSticker(file);
    const w = 150, h = clamp(Math.round((w * height) / width), 40, 2000);           // units: 150 = 15% of the cards column
    const first = draft.cards.find((x) => x.visible && isFlow(x));                  // the desktop page pins it to the first card
    const c = await cardsApi.createCard({ type: 'sticker', content: { images: [path], at: { card: first?.id || null, v: 't' } }, x: 40, y: 40, w, h, z: topZ + 1 });
    // The phone page is free: a new sticker starts in the middle of it at 1.0x, ready to be dragged.
    const phone_layout = { x: 50, y: 50, w: STICKER_SIZE_BASE, rot: 0, z: phoneTopZ + 1 };
    setDraft((d) => ({ ...d, cards: [...d.cards, { ...c, phone_layout }] }));
    setSel(c.id);
  });
  // Deleting a sticker happens at once, in the database and in storage (a sticker is created at once too, see addSticker), after the two-step
  // confirmation of DangerButton. Three things keep the screen honest afterwards:
  //  1. drop() removes it from the editor draft, so the page and the phone preview stop drawing it,
  //  2. it is also removed from the list of cards "as they were", so Save does not try to delete it a second time,
  //  3. reload() refreshes the saved profile the page shows once the editor is closed. Without it, Cancel brought back a sticker that is already gone.
  const deleteSticker = (card) => run(async () => {
    await cardsApi.deleteCard(card);
    originalRef.current = { ...originalRef.current, cards: originalRef.current.cards.filter((o) => o.id !== card.id) };
    drop(card.id);
    if (sel === card.id) setSel(null);
    await reload();
    notify('Sticker deleted');
  });
  // More files than free slots: the first ones that fit are added, the rest are left out and the person is told. If one upload fails halfway,
  // the ones that already went through are still shown (reload runs in `finally`), and the error explains what stopped.
  const addPhotos = (files) => {
    const { take } = fitPhotos(files, photos.length, photoLimit);
    if (!take.length) { setErr(friendlyError(new Error(photoLimit > MAX_PHOTOS ? 'photo_limit_max' : 'photo_limit'))); return; }
    run(async () => {
      let added = 0;
      try { for (const f of take) { await social.addPhoto(f, photoLimit); added += 1; } }
      finally { if (added) await reload(); }
      notify(addedPhotosMessage(added, files.length, photoLimit));
    });
  };
  const movePhoto = (i, to) => {
    if (to < 0 || to >= photos.length) return;
    const ids = photos.map((p) => p.id); const [moved] = ids.splice(i, 1); ids.splice(to, 0, moved);
    run(async () => { await social.reorderPhotos(ids); await reload(); });
  };

  // Everything the tabs need, in one bundle.
  const ctx = {
    draft, setDraft, th, r, stickers, s, sel, setSel, topZ, phoneTopZ, photos, photoLimit, img, fl, locs, busy,
    setTheme, setField, setMusic, setCard, drop, move, moveTop, setRule, setProp, dropProp,
    run, reload, notify, addCard, addSticker, deleteSticker, addPhotos, movePhoto, goTab: setTab, onClose,
    device, narrow, phoneTheme, setPhoneTheme, unsetPhoneTheme, phoneThemeOrig, setPhoneLayout, movePhone, layoutErr,
  };

  // ── tabs: arrow keys move between them ─────────────────────────────────
  const onTabKey = (e) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const n = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i + TABS.length - 1) % TABS.length, Home: 0, End: TABS.length - 1 }[e.key];
    if (n == null) return;
    e.preventDefault();
    setTab(TABS[n].id);
    e.currentTarget.querySelectorAll('[role="tab"]')[n]?.focus();
  };

  // ── shell ──────────────────────────────────────────────────────────────
  const stop = (e) => e.stopPropagation();
  const Panel = PANELS[tab];

  if (collapsed) {
    return (
      <>
        <style>{CSS}</style>
        <aside className="cz-pill" aria-label="Customize" onPointerDown={stop}>
          <button type="button" className="cz-btn" onClick={() => setCollapsed(false)}><PencilSimple size={16} weight="bold" aria-hidden="true" />Edit</button>
          <button type="button" className="cz-btn cz-btn--primary" disabled={busy} onClick={save}>
            {saving ? <CircleNotch className="cz-spin" size={16} weight="bold" aria-hidden="true" /> : <FloppyDisk size={16} weight="bold" aria-hidden="true" />}
            {saving ? 'Saving…' : 'Save'}
          </button>
        </aside>
      </>
    );
  }

  return (
    <>
      <style>{CSS}</style>
      <aside className="cz" ref={czRef} aria-label="Customize" onPointerDown={stop}>
        {busy && <div className="cz-busy" role="progressbar" aria-label={saving ? 'Saving' : 'Working'}><i /></div>}

        <header className="cz-head">
          <h2 className="cz-title">Customize</h2>
          {dirty && <span className="cz-dirty">Unsaved changes</span>}
          <span className="cz-spacer" />
          <IconButton icon={narrow ? CaretDown : CaretDoubleRight} label={narrow ? 'Hide panel to see your page' : 'Hide panel'} onClick={() => setCollapsed(true)} />
          <IconButton icon={X} label="Close" disabled={saving} onClick={requestCancel} />
        </header>

        {!narrow && (
          <div className="cz-device">
            <Segmented label="Device" value={device} options={['desktop', 'phone']} onChange={setDevice} />
          </div>
        )}

        <div className="cz-tabs" role="tablist" aria-label="Customizer sections" style={{ '--i': TABS.findIndex((t) => t.id === tab) }} onKeyDown={onTabKey}>
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" id={`cz-tab-${id}`} className="cz-tab" aria-selected={tab === id} aria-controls="cz-panel" tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
              <Icon size={18} weight="fill" aria-hidden="true" />{label}
            </button>
          ))}
          <span className="cz-tab-ind" aria-hidden="true" />
        </div>

        {err && (
          <div className="cz-err" role="alert">
            <WarningCircle size={18} weight="fill" aria-hidden="true" />
            <p>{err}</p>
            <IconButton icon={X} label="Dismiss" onClick={() => setErr('')} />
          </div>
        )}

        <div className="cz-body" ref={bodyRef}>
          <div role="tabpanel" id="cz-panel" aria-labelledby={`cz-tab-${tab}`}><Panel ctx={ctx} /></div>
        </div>

        <footer className="cz-foot">
          {asking ? (
            <>
              <span className="cz-ask">Discard your changes?</span>
              <button type="button" className="cz-btn" autoFocus onClick={() => setAsking(false)}>Keep editing</button>
              <button type="button" className="cz-btn cz-btn--danger" onClick={cancel}>Discard</button>
            </>
          ) : (
            <>
              <button type="button" className="cz-btn" disabled={saving} onClick={requestCancel}>Cancel</button>
              <button type="button" className="cz-btn cz-btn--primary" disabled={busy} onClick={save}>
                {saving ? <CircleNotch className="cz-spin" size={16} weight="bold" aria-hidden="true" /> : <FloppyDisk size={16} weight="bold" aria-hidden="true" />}
                {saving ? 'Saving…' : 'Save changes'}
              </button>
            </>
          )}
        </footer>
      </aside>
      {device === 'phone' && !narrow && (
        <aside className="cz-prev" aria-label="Phone preview">
          <iframe ref={prevRef} title="Phone preview" src={`${window.location.origin}${window.location.pathname.replace(/\/edit\/?$/, '')}?view=phone&edit=1`}
            onLoad={() => {   // the frame boots after load, so its listener may not exist yet: send the draft again a few times
              prevTimers.current.forEach(clearTimeout);
              prevTimers.current = [0, 150, 500, 1000, 2000].map((ms) => setTimeout(postPhone, ms));
            }} />
        </aside>
      )}
    </>
  );
}
