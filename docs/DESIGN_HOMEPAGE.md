# Design: the personal homepage

Status: proposal. No code or CSS is changed by this document.
Direction: personal homepage, early web. Bordered tiles, hard edges, one accent, a page that a person made.
Scope: app chrome (`src/ui/*.css`) and the two share-card canvases (`storyImage.js`, `promoImage.js`).

Every value below is a number or a token name. Where a token already exists, the existing name is reused.

---

## 1. Diagnosis: why the app still looks the same

There are **29 CSS files**. `main.jsx` imports 20 of them, in this order (`main.jsx:13-32`):

```
1  styles.css       6  avatarCrop.css  11  system.css       16  profileLinks.css
2  design.css       7  polish.css      12  composer.css     17  feedFinish.css
3  ui-theme.css     8  musicPlayer.css 13  poll.css         18  pullRefresh.css
4  social-ui.css    9  nav.css         14  refine.css       19  feedTuner.css
5  gif.css         10  map.css         15  fintech.css      20  phoneProfile.css
```

Nine more are imported by their component: `more.css`, `content.css`, `errors.css`, `ShareSheet.css`, `PostShare.css`, `MessageMenu.css`, `onboarding.css`, `githubActivity.css`, and `gif.css` again from the picker. (`feedAlgo.css` is imported by nothing — see §5.3.)

The point is the *shape*: 20 global sheets, each one written to "have the last word" over the previous 19. Three of them say so in their own header comments (`system.css:2` "Loaded LAST", `refine.css:2` "the last layer", `fintech.css:2` "final, isolated polish").

### The skin is declared seven times over

One element, the primary button, is skinned by seven sheets. Its final look is decided by whichever loads last, not by intent:

| sheet | sets `.primary` border-radius | sets its shadow | sets its weight |
|---|---|---|---|
| `styles.css:35` | `999px` (pill) | none | `700` |
| `design.css:46-48` | `var(--rad-m)` | `var(--lift)` = 3px hard block | `850` |
| `ui-theme.css:272` | `--rad-m: 10px` (redefines the token) | `--lift: none` | `body 500` |
| `polish.css:266-280` | — | `--lift-solid` = 3px, with `:not(.page *):not(.frame *)` guards | — |
| `system.css:71` | — | none | — |
| `refine.css:53,66` | — | none, press = `scale(.97)` | — |
| `fintech.css:70-77,151` | `12px` | none, hover `translateY(-1px)` then `transform:none !important` | `650` |

`.primary` appears **132 times** across the sheets. `!important` appears **51 times**. The cascade is being fought with specificity guards: `:not(.page *)` appears **45 times**, and the list grows each release (`:not(.page *):not(.frame *)` in `polish.css`, `:not(.modal *):not(.dlg *)` in `feedFinish.css`).

### Specific overrides, in load order

1. **`styles.css`** sets the pill language: `border-radius: 999px` on `.primary`, `.ghost`, `.tabs button`, `.like`, `.nav > button`; 24–28px radius on `.panel`, `.post`, `.card`; read-only tokens (`--ink: #f4f4f4`, `--g0: #080808`, …) that no later sheet removes.
2. **`design.css`** says "near-black surfaces, 2px borders, 12–18px radii, a hard 3px lift, heavy type". It defines `--rad-s/m/l/xl` = 10/12/14/18px.
3. **`ui-theme.css`** exists to colour, and then re-skins: its last block (`:root { --lift: none; --rad-s: 8px; --rad-m: 10px; … } body { font-weight: 500 }`, lines 272–289) reverses `design.css` — 1px borders, no lift, lighter weights — *in the same file that derives the theme colours*. So the design language and its own undo are neighbours.
4. **`social-ui.css:78`** re-pills comment buttons (`border-radius: 999px`) after the app has gone square-ish.
5. **`polish.css`** re-adds the 2px edge and the hard block (`--lift-solid`, lines 262–280) — and says in its own comment that it loads *before* `system.css`, `refine.css` and `fintech.css`, "and those still set a 1px edge and no shadow on the same controls. So every rule below names its selectors one step more precisely than theirs (an extra `:not()` guard) rather than editing their files: the guard wins the cascade." That is the previous attempt at this exact direction, already defeated by file order.
6. **`system.css`** opens with "Loaded LAST (main.jsx), after every other sheet" (line 2). It is followed by **nine** more sheets. Its header comment is false.
7. **`refine.css`** ("the last layer", line 2) adds `--press: .97`, `padding-top: .2rem`, `scrollbar-gutter`.
8. **`fintech.css`** ("final, isolated polish", line 2) wins everything: `1px` hairline borders, `--app-radius-card: 18px`, `--app-radius-control: 12px`, `box-shadow: none`, `font-weight: 650`, `transform: none !important` on hover and press (lines 173–184). Its stated inspiration is Revolut / Stripe / Wise.
9. **`feedFinish.css`, `profileLinks.css`, `feedTuner.css`, `phoneProfile.css`, `pullRefresh.css`** then patch individual screens on top of that.

The visible result is exactly what the last three sheets say: a flat, grey, 1px-bordered, 12px-radius product with 650-weight buttons. The early-web intent that already exists in `polish.css` never reaches the screen because it loads five sheets too early.

### Three structural causes

- **Tokens are defined in three places.** `--rad-m` is set in `design.css:12` (12px) *and* `ui-theme.css:272` (10px); `--lift` is defined in `ui-theme.css:36`, then `ui-theme.css:164`, then `:272`. No single source of truth, so "change the radius" means changing three files and hoping.
- **Every sheet is global.** With no cascade layers and no scoping convention beyond `:not(.page *)`, the only way to change a shared control is to out-specify the previous author. Hence 45 guards.
- **Screen sheets patch product-wide selectors.** `feedFinish.css` styles `a.mention`; `profileLinks.css` styles `.nrow`; `social-ui.css` styles `.tag`. Screen work keeps leaking into shared chrome, which is why the chrome has no stable look to change.

The look cannot change until the CSS is reduced to: one token file, one layout file per area, and **one** override layer that loads last.

---

## 2. Principles

1. **Every surface is a bordered tile.** `2px solid var(--g3)`, `border-radius: var(--rad-m)` (12px), background `var(--g1)`. No surface is defined by a shadow alone; the border carries the edge, the hard offset carries the depth. One deviation per screen is allowed for the modal (which sits over a scrim).
2. **One accent per screen.** `var(--accent)` as a *fill* appears on exactly one element per screen: the primary action. Active navigation and active tabs use a 2px `var(--accent-fg)` underline, not an accent pill. Hashtags and mentions use `var(--accent-fg)` as text. Everything else that was accent-filled (`navlinks .on`, `.tabs .on`, `.like.on`) loses the fill.
3. **Spacing is the 4px grid, without exceptions.** Every margin, padding, gap and fixed height is `var(--s-1)`…`var(--s-12)` or a multiple of 4. The only off-grid numbers allowed are 1px and 2px for hairlines and borders.
4. **One tiled background in the whole product, and it is a dot grid.** `--tile-bg` at `16px`, on the app page background only (`body::before`). No gradients, no glass (`backdrop-filter`), no soft glows anywhere else. Images may fill a tile; the tile never has a gradient behind it.
5. **Motion is press only.** Hover changes colour, border and nothing else. Press is `transform: scale(var(--press))` at `--dur-press`. The only other motion is a 120ms opacity fade on surfaces that appear over a scrim (dialog, menu, sheet). No page-entry animation, no hover lift, no image zoom on hover.

---

## 3. Token set

All of these are declared once, in `src/ui/tokens.css`, plus the theme inputs which `appTheme.js` writes on `<html>` at runtime.

### 3.1 Theme inputs (set by `appTheme.js`, unchanged)

`--t-bg` `--t-frame` `--t-card` `--t-border` `--t-text` `--t-link`
`--accent` `--on-accent` `--accent-fg` `--on-accent-fg` `--link-fg`
`--notice` `--on-notice` `--green` `--on-green` `--red` `--on-red` `--red-fg` `--pink` `--on-pink`
`--ink2` `--muted` `--field-border` `--shade` `--scheme` `--map-filter`

### 3.2 Surfaces (derived, names kept)

| token | value |
|---|---|
| `--g0` | `var(--t-bg)` |
| `--g1` | `var(--t-card)` |
| `--g2` | `color-mix(in srgb, var(--t-card) 86%, var(--t-text))` |
| `--g3` | `var(--t-border)` |
| `--g4` | `color-mix(in srgb, var(--t-border) 70%, var(--t-text))` |
| `--hover` | `color-mix(in srgb, var(--t-card) 80%, var(--t-text))` |
| `--ink` | `var(--t-text)` |
| `--ink2` | `color-mix(in srgb, var(--t-text) 80%, var(--t-bg))` — the CSS fallback; `appTheme.js:60` overwrites it with a value that reaches 4.5:1 on every surface |
| `--muted` | `color-mix(in srgb, var(--t-text) 70%, var(--t-bg))` — fallback; `appTheme.js:61` overwrites it the same way |
| `--edge` | `color-mix(in srgb, var(--shade) 40%, transparent)` |
| `--scrim` | `color-mix(in srgb, var(--t-bg) 82%, transparent)` |
| `--scrim-lo` | `color-mix(in srgb, var(--t-bg) 68%, transparent)` |
| `--scrim-hi` | `color-mix(in srgb, var(--t-bg) 92%, transparent)` |
| `--ring` | `color-mix(in srgb, var(--accent-fg) 38%, transparent)` |

### 3.3 Geometry (names kept, values changed)

| token | value | note |
|---|---|---|
| `--bd` | `2px` | every tile and control edge |
| `--bd-thick` | `3px` | frame, dialog |
| `--bd-dot` | `2px dotted var(--g4)` | section rule |
| `--rad-s` | `8px` | chips, badges |
| `--rad-m` | `12px` | controls: buttons, inputs, tabs (the Customizer's `.cz-btn` radius) |
| `--rad-l` | `16px` | cards |
| `--rad-xl` | `20px` | panels, dialogs, frame |
| `--target` | `44px` | every interactive height, all pointers |
| `--focus-w` | `2px` | ring width |
| `--focus-off` | `2px` | ring offset |
| `--nav-h` | `60px` (`58px` ≤ 700px) | unchanged |
| `--header-h` | `var(--nav-h)` | kept: `Customizer.jsx:103` reads it |
| `--sab` | `env(safe-area-inset-bottom, 0px)` | unchanged, `0px` on `html.droid` |

### 3.4 Spacing (unchanged)

`--s-1` 4px, `--s-2` 8px, `--s-3` 12px, `--s-4` 16px, `--s-5` 20px, `--s-6` 24px, `--s-8` 32px, `--s-10` 40px, `--s-12` 48px.

### 3.5 Type (names kept; one stack added)

`--fs-2xs` .6875rem, `--fs-xs` .75rem, `--fs-sm` .8125rem, `--fs-md` .875rem, `--fs-base` .9375rem, `--fs-lg` 1rem, `--fs-xl` 1.125rem, `--fs-2xl` 1.25rem, `--fs-3xl` 1.5rem, `--fs-4xl` 2rem.
`--lh-tight` 1.2, `--lh-snug` 1.35, `--lh-body` 1.5.
`--ui-font` unchanged (Ubuntu Sans).
`--font-mono` **new**: `"Ubuntu Sans Mono", ui-monospace, Menlo, Consolas, monospace`. Used for every counter, timestamp, and uppercase section label.
`--track-label` **new**: `.06em`.

Weights are rules, not tokens: body `500`, tile title `700`, button label `700`, uppercase label `700`, page title `800`.

### 3.6 Elevation (names kept, redefined as hard offsets)

| token | value |
|---|---|
| `--elev-1` | `2px 2px 0 var(--g3)` |
| `--elev-2` | `3px 3px 0 var(--g3)` |
| `--elev-3` | `6px 6px 0 var(--shade)` |

No blur anywhere. Depth is the offset, not the blur.

### 3.7 Motion

| token | value | change |
|---|---|---|
| `--dur-1` | `120ms` | was 150 |
| `--dur-2` | `200ms` | unchanged |
| `--dur-3` | `250ms` | unchanged |
| `--dur-press` | `80ms` | new |
| `--ease-out` | `cubic-bezier(.2, .7, .2, 1)` | unchanged |
| `--press` | `.98` | unchanged |

### 3.8 The one tiled background

```
--tile-size: 16px;
--tile-dot:  radial-gradient(var(--g3) 1px, transparent 1.5px);
--tile-bg:   var(--tile-dot) 0 0 / var(--tile-size) var(--tile-size);
```
Applied on `body::before` only. Never inside `.page`, never on a tile, never in a dialog.

### 3.9 Retired tokens

| token | defined in | replaced by |
|---|---|---|
| `--lift` | `ui-theme.css:36`, `:164`, `:272` | `--elev-1` |
| `--lift-lg` | `ui-theme.css:37`, `:273` | `--elev-3` |
| `--lift-solid` | `polish.css:266` | `--elev-1` |
| `--lift-pressed` | `polish.css:267` | `none` |
| `--app-radius-card` | `fintech.css:13` | `--rad-xl` |
| `--app-radius-control` | `fintech.css:14` | `--rad-m` |
| `--app-hairline` | `fintech.css:15` | `--g3` |
| `--app-hairline-strong` | `fintech.css:16` | `--g4` |
| `--app-shadow` | `fintech.css:17` | `--elev-1` |
| `--app-shadow-hover` | `fintech.css:19` | `--elev-1` |
| `--app-ease` | `fintech.css:21` | `--ease-out` |
| `--focus-ring` | `system.css:41` | `outline: var(--focus-w) solid var(--accent-fg)` (0 consumers today) |
| `--ease` | `styles.css:8` | `--ease-out` (74 call sites: rename, not redesign) |
| `--yellow` | `ui-theme.css:31` | `--notice` as a fill, `--accent-fg` as text (19 call sites) |

Kept on purpose: `--press`, `--header-h`, `--nav-h`, `--sab`, `--scheme`, `--map-filter`, `--fs-4xl` (single use, `.authhead .brand`), `--s-10` (4 uses).

---

## 4. Component inventory

All eleven live in **one new file, `src/ui/homepage.css`**, one section each (`§4.1`…`§4.11`), loaded last. The share-card canvases are drawn by code, not CSS: `storyImage.js` §5 today, spec in §6 below.

States are written once here and inherit everywhere else:

| state | rule |
|---|---|
| default | as specified per component |
| hover | colour and border only, never `transform`, never `filter` |
| focus-visible | `outline: var(--focus-w) solid var(--accent-fg); outline-offset: var(--focus-off)`, never removed, never `outline: none` without a replacement |
| active / press | `transform: scale(var(--press))` for `--dur-press` |
| disabled | `background: var(--g2)`, `border-color: var(--g3)`, `color: var(--muted)`, `cursor: not-allowed`, no shadow, no opacity change |
| loading | `aria-busy="true"`: label stays in place, 16px spinner centred over it (14px on `.sm`), `cursor: progress`, `pointer-events: none` |
| empty | component-specific, listed below; a tile with no content still shows its edge and a `--muted` line, never collapses |
| error | `aria-invalid="true"` or `.err`: `--red-fg` text, `--red-fg` border, `⚠` prefix (mono-safe), never colour alone |

### 4.1 Button — primary, ghost

Anatomy: label (`--fs-md`, 700, 1 line, `white-space: nowrap`) + optional 18px icon at `--s-2` gap.
Primary: `background: var(--accent)`, `color: var(--on-accent)`, `border: var(--bd) solid var(--edge)`, `box-shadow: var(--elev-1)`, `min-height: var(--target)`, `padding: 0 var(--s-4)`.
Ghost: `background: var(--g1)`, `color: var(--ink)`, `border: var(--bd) solid var(--g4)`, same box, `box-shadow: none`.
Hover: primary `border-color: var(--accent-fg)` (fill unchanged); ghost `background: var(--g2)`, `border-color: var(--accent-fg)`.
Active: shadow drops to `none` and `scale(var(--press))` — the pressed button sinks into its own offset.
Disabled, loading: table above. Error: `.primary.danger` = `--red` fill, `--on-red` text, `⚠` kept in the label.
`.sm`: `min-height: 36px`, `padding: 0 var(--s-3)`, `--fs-sm`. Empty: n/a (a button always has a label).

### 4.2 Tile / card

Anatomy: optional `header` (title `--fs-lg`, 700, `--s-2` bottom gap) → body → optional `footer` (top `1px solid var(--g3)`, `--s-3` gap, actions right-aligned).
Box: `background: var(--g1)`, `border: var(--bd) solid var(--g3)`, `border-radius: var(--rad-l)`, `box-shadow: var(--elev-1)`, `padding: var(--s-4)` (`var(--s-3)` ≤ 700px).
Hover (only if the whole tile is clickable): `border-color: var(--g4)`, no movement.
Loading: 2 skeleton lines `--g2` at 90% / 50% width, `--s-2` apart.
Empty: `--muted` `--fs-md` line, `padding: var(--s-6) var(--s-4)`, centred, tile keeps its edge.
Error: body replaced by `--red-fg` text + a ghost "Try again" at `--s-3` below.

### 4.3 Tab

Anatomy: a row (`--s-1` gap, `overflow-x: auto` on phones) sitting on a `2px solid var(--g3)` baseline; each tab is a label + optional count badge.
Tab: `min-height: var(--target)`, `padding: 0 var(--s-4)`, `color: var(--muted)`, `border-bottom: var(--bd) solid transparent`, `margin-bottom: -2px`.
On: `color: var(--ink)`, `border-bottom-color: var(--accent-fg)`, `font-weight: 700`. **No fill.**
Hover: `color: var(--ink)`, `background: var(--g2)`. Disabled: `--muted`, `cursor: not-allowed`. Loading: 14px spinner replaces the count.
Empty: a tab never has an empty state; an empty *panel* uses §4.2 empty. Error: count badge turns `--red-fg`, label unchanged.

### 4.4 Chip — hashtag, link, filter

Common box (chip form): `display: inline-flex`, `gap: var(--s-1)`, `min-height: 28px` (inline chip) / `var(--target)` (filter chip), `padding: 0 var(--s-2)`, `border: var(--bd) solid var(--g3)`, `border-radius: var(--rad-m)`, `font-size: var(--fs-xs)`, `--font-mono` for hashtags.
Hashtag, inside a post or comment (`.tag` inside `.pre`, `.cm`): inline text, `color: var(--accent-fg)`, `border: 0`, `padding: 0`, `text-decoration: underline dotted 1px`, `text-underline-offset: 3px`; `box-decoration-break: clone` so a wrapped tag keeps its rule. No background.
Hashtag, in a chip row (`.tagrow .tag`): the chip box above, `background: var(--g2)`, `color: var(--accent-fg)`, no underline. Hover: `border-color: var(--accent-fg)`.
Link `.ilink`: `background: none`, `color: var(--link-fg)`, `border-color: transparent`, `text-decoration: underline dotted 1px`, `text-underline-offset: 3px`. Hover: `text-decoration-style: solid`.
Filter `.chip`: `background: var(--g1)`, `color: var(--ink2)`. `[aria-pressed=true]`: `border-color: var(--accent-fg)`, `color: var(--ink)`, **no fill** (the accent is spent on the primary button). Focus: ring per table. Disabled: as table. Loading: n/a. Empty: a chip row with no items reserves one `var(--target)` row. Error: `--red-fg` border.

### 4.5 Input

Anatomy: optional label (`--fs-sm`, 700, `--s-1` above), field, optional help line (`--fs-sm`, `--muted`, `--s-1` below), optional error line (`--fs-sm`, `--red-fg`).
Field: `min-height: var(--target)`, `background: var(--g0)`, `border: var(--bd) solid var(--field-border)`, `border-radius: var(--rad-m)`, `padding: 0 var(--s-3)`, `font-size: var(--fs-lg)` (16px: stops iOS zoom), `color: var(--ink)`.
Hover: `border-color: var(--g4)`. Focus-visible: `border-color: var(--accent-fg)` + ring. Disabled: table. Readonly: `background: var(--g2)`.
Loading (`aria-busy`): 16px spinner at `right: var(--s-3)`. Error: `border-color: var(--red-fg)`, error line prefixed `⚠`. Empty: placeholder in `--muted`, `opacity: 1`. Textarea: `min-height: calc(var(--target) * 2)`, `resize: vertical`.

### 4.6 Dialog

Anatomy: scrim (`--scrim-lo`, no blur) → card `width: min(440px, 100%)`, `background: var(--g1)`, `border: var(--bd-thick) solid var(--edge)`, `border-radius: var(--rad-xl)`, `box-shadow: var(--elev-3)`, `padding: var(--s-5)`, `gap: var(--s-3)` → header (32px square icon tile `--g2` + `--bd` + title `--fs-lg` 700) → message (`--fs-base`, `--lh-body`, `white-space: pre-wrap`) → actions (right-aligned, `--s-2` gap; on ≤ 700px the actions share one row, each `flex: 1`).
Entry: opacity fade `--dur-1` only. Hover: n/a (the card is not clickable); buttons inside follow §4.1.
Focus: first focusable element receives focus on open; Escape closes; Tab is trapped (`ShareSheet.jsx:193-213` is the pattern). Disabled: n/a. Loading: confirm button `aria-busy`, cancel stays enabled. Empty: n/a (a dialog always carries a message). Error: `⚠` + `--red-fg`, confirm becomes `.primary.danger`.

### 4.7 Nav bar

Anatomy: desktop `[wordmark] [tab plate] [avatar]` in a 3-column grid (`--nav-h` tall, `background: var(--t-frame)`, `border-bottom: var(--bd) solid var(--g3)`); phone `[5 equal slots]` fixed to the bottom (`border-top: var(--bd)`, `padding-bottom: var(--sab)`).
Tab: `min-height: var(--target)`, `min-width: var(--target)`, icon 22px, label `--fs-xs` on phones only.
On: 2px `--accent-fg` underline under the icon (desktop) / `--accent-fg` icon + 2px top rule (phone). **No accent pill.** Hover: `background: var(--g2)`, `color: var(--ink)`.
Badge: 18×18 `--rad-s`, `background: var(--accent)`, `color: var(--on-accent)`, `--fs-2xs`, `--font-mono`, tabular. This is a second accent use and is allowed (a count is not an action).
Avatar button: 44×44, `border: var(--bd) solid var(--g3)`, `border-radius: 50%`. Focus: ring. Disabled: n/a. Loading: the tab keeps its icon, badge replaced by a 14px spinner. Empty: a nav tab is never empty. Error: badge `--red` in place of `--accent`.

### 4.8 Profile header tile

Anatomy (desktop ≥ 1001px): one row `[avatar 5:6] [nameplate] [music player]`, then `[avatar] [actions] [player]`, then cards full width — the existing `styles.css:689-720` grid, kept.
Avatar tile: `border: var(--bd) solid var(--accent)`, `border-radius: var(--rad-l)`, `overflow: hidden` on the image only.
Nameplate: tile per §4.2, name `--fs-2xl` 800 at `line-height: var(--lh-tight)`, `overflow-wrap: anywhere`, shrinking via the existing `container-type: inline-size` / `11cqi` rule (`styles.css:81-85`); handle `--fs-sm`, `--muted`; stats `--fs-sm`, `--font-mono`.
Phone (≤ 1000px): avatar `160px` column, nameplate stretches to the avatar's height (`styles.css:727-733`), player full width under it.
States: hover on the avatar opens nothing (no zoom); focus ring on the avatar link; loading = `--g2` block; empty headline = the line is not rendered, the tile does not shrink below the avatar height; error = the tile shows `--muted` "Could not load" and a ghost retry.
Colour: inside `.page` every value comes from the person's theme (`--border`, `--card-bg`, `--bw`, `--r1/2/3`, `--step`), never from the app greys. `homepage.css` touches this tile's *geometry* only.

### 4.9 Music player tile

Anatomy: cover (`aspect-ratio: 1`, `--rad-m`, `--bd` on the image) → title (`--fs-md` 700, 2-line clamp) + artist (`--fs-sm`, `--muted`) → transport (`--s-6` gap, 44×44 icon buttons, play 48×48) → seek (`height: 4px` track, 44px hit area) + times (`--fs-2xs`, `--font-mono`) → volume row on `≥ 1001px` only.
Box: §4.2 tile. Hover: cover `border-color: var(--g4)`, no zoom. Focus: ring on each control. Disabled (no track): controls `--muted`, `cursor: not-allowed`. Loading (`aria-busy`): spinner on the play button, seek `opacity: .4`. Empty: tile renders with `--muted` "No track yet" and no transport. Error: `--red-fg` "Could not load this track" + ghost "Try again".

### 4.10 Sticker frame

Anatomy: the sticker image, absolutely positioned (existing `storyImage.js` / `stickerAnchor.js` model); frame = optional `border: var(--bd) dashed transparent`.
Default: no border. Hover in edit mode: `border-color: var(--accent-fg)`, `border-style: dashed`. Selected: `border: var(--bd) solid var(--ink)`, `border-radius: var(--rad-s)`, handle 24×24 `--rad-s` at bottom-right (`right: -12px; bottom: -12px`).
Focus-visible (keyboard nudge, `phoneProfile.css:16` pattern): `outline: var(--focus-w) solid var(--accent)` + `offset: 3px`.
Dragging: `cursor: grabbing`, no scale, no shadow change. Disabled (visitor view): `pointer-events: none`, no border. Loading: 1px `--g3` placeholder box. Empty: n/a. Error (image failed): `--muted` square with a `?` in `--font-mono`.

### 4.11 Footer CTA

Anatomy: a full-width band at the end of a page — `border-top: var(--bd-dot)`, `padding: var(--s-6) var(--s-4)`, `display: grid; justify-items: center; gap: var(--s-3)`, `text-align: center`.
Line 1: "Make your own page" `--fs-lg` 700, `--ink`. Line 2: "fiiyou.online" `--fs-sm`, `--font-mono`, `--muted`. Action: §4.1 primary, `min-width: 240px`.
Hover: only the button reacts. Focus: ring. Disabled: the band still renders, button per table. Loading: n/a (static copy). Empty: n/a. Error: n/a.
Same tokens drive the share-card CTA pill (`storyImage.js:504-513`), so the footer and the card footer are one object at two sizes.

---

## 5. Layering plan

Target: **one token file, ordered area sheets, one override layer last.** No `!important` in `homepage.css`. Every rule in it is a single-class selector (`.tile`, `.btn`, …) so nothing needs a `:not()` guard to win.

### 5.1 Final order (20 sheets in `main.jsx` → 14; 15th is component-imported)

| # | file | source | job |
|---|---|---|---|
| 1 | `styles.css` | pruned in place | `@font-face`, reset, `body`, layout containers only |
| 2 | `tokens.css` | **new** | every custom property in §3; the only `:root` in the app |
| 3 | `nav.css` | kept | `.nav`, `.menu`, `.menuscrim` |
| 4 | `map.css` | kept | map layout and controls |
| 5 | `social-ui.css` | kept, grows | hashtags, mentions, comments, chat bubbles (absorbs the chat rules from `design.css`) |
| 6 | `composer.css` | kept | the post composer |
| 7 | `poll.css` | kept | poll form and poll view |
| 8 | `musicPlayer.css` | kept | `.mp-*` |
| 9 | `gif.css` | kept | GIF picker and bubbles |
| 10 | `avatarCrop.css` | kept | crop dialog |
| 11 | `phoneProfile.css` | kept | phone profile layout |
| 12 | `pullRefresh.css` | kept | pull-to-refresh |
| 13 | `feedTuner.css` | kept | feed tuner |
| 14 | `content.css` | kept (component) | "Your posts" layout |
| 15 | **`homepage.css`** | **new, last** | §4.1–4.11, the dotted rule, `body::before` tile, `--tile-bg` |

Component sheets (`ShareSheet.css`, `PostShare.css`, `MessageMenu.css`, `errors.css`, `more.css`, `onboarding.css`, `feedAlgo.css`, `githubActivity.css`) stay imported by their component. They may set layout and their own local `--ss-*`/`--mp-*` variables; they may **not** set border-width, radius, shadow, font-weight or colour on a shared class. `homepage.css` is the only place those are decided.

### 5.2 `styles.css` pruning

Keep: `@font-face` (4 blocks), `* { box-sizing }`, `html`, `body`, `.boot`, `.view` (without the animation), the layout containers (`.plain`, `.panel` grid, `.frame`, `.side`, `.cards`, `.gal`, `.top`, `.gb`, `.player` grid, `.sticker` positioning, `.mapview`, `.chat`, `.customizer`, `.sheet`, `.modal` placement), the three responsive blocks, and the phone-layout blocks (`styles.css:406-597`, `699-733`).
Delete from it: every `border-radius`, `border`, `box-shadow`, `background`, `color`, `font-weight` declaration on `.primary`, `.ghost`, `.panel`, `.post`, `.card`, `.tabs`, `.chip`, `.like`, `.menu`, `.nav`, `.toast`, `.badge`, `.count`, `.evmeta`, `.pimg`, `.lbx`, `.arrow`, `.bub`, `.dsep`, `.locpick`, `.preset` — roughly a third of its 733 lines. The `:root` at `styles.css:7-8` moves to `tokens.css`.

### 5.3 Deletion list — 8 files

Each is deleted from disk after its surviving rules move. Nothing is lost; the destination column says where each block goes.

| file | why it goes | surviving rules go to |
|---|---|---|
| `design.css` | the first skin; every value is re-set by later sheets | geometry → `tokens.css`; chat bubbles and the account-menu rows → `social-ui.css`; dialog card → `homepage.css §4.6` |
| `ui-theme.css` | colours are fine, the re-skin at the end (lines 270–310) is the problem | derivation → `tokens.css`; map colour rules → `map.css`; auth card → `homepage.css` |
| `system.css` | its header claims it is last; it is 10th of 20 | tokens → `tokens.css`; states, spinner, skeletons, empty/error states, badges → `homepage.css`; the `.frame` reset (`system.css:257-271`) is dropped, since `.page` is now untouched |
| `polish.css` | a patch layer whose "early-web" block already lost the cascade | phone tab wrapping and `.menu` clamping → `nav.css`; the dot tile idea → `homepage.css §3.8` |
| `refine.css` | press/hover duplication of what `homepage.css` owns | icon-button centring → `homepage.css §4.1`; `scrollbar-gutter` → `styles.css` |
| `fintech.css` | the sheet that currently decides the look (1px hairline, 12px radius, no shadow) | nothing; it is the thing being replaced |
| `feedFinish.css` | screen sheet that styles shared classes (`a.mention`, `.tag`, `.tagrow`) | mention/hashtag → `homepage.css §4.4`; post-card chrome → `homepage.css §4.2` |
| `profileLinks.css` | a second link reset competing with `social-ui.css` | link reset → `social-ui.css`; the stretched notification row → `nav.css` |

After deletion: **29 CSS files → 21**, and **8 competing skin layers → 1**. Adding `tokens.css` and `homepage.css` brings the tree to 23 (one of which, `feedAlgo.css`, is dead), of which `main.jsx` loads 14.

Also dead, but not part of the layering change: **`feedAlgo.css`** (157 lines) is imported by no file — `grep -rn feedAlgo src/ui` finds only `lib/feedAlgo.js` importers. Recommended for deletion in the same PR; it is not counted in the 8 above.

Order of work (each step ships and is reviewed alone):
1. Add `tokens.css`, delete the `:root` blocks it replaces (`styles.css:7-8`, `design.css:10-14`, `ui-theme.css:12-41,164,272`, `system.css:14-45`, `fintech.css:12-22`, `polish.css:262-268`). No visual change.
2. Prune `styles.css` of skin declarations. Reviewable diff, small visual change.
3. Add `homepage.css` with §4.1–4.3 only (button, tile, tab). First visible change.
4. Move the remaining blocks listed above, delete the 8 files.
5. Add §4.4–4.11.
6. Re-draw the share cards (§6).

---

## 6. Share cards

Two canvases. Same layout code (`storyImage.js:149-516`), same tokens, different frame.
Units are canvas px at 1080 wide; fractions are of W = 1080 (x, w, type) and of H (y, h).

### 6.1 Grid

| constant | story (1080×1920) | feed (1080×1350) |
|---|---|---|
| `MARGIN_X` | `48` = .0444 W | `48` = .0444 W |
| `FRAME_W` | `984` = .9111 W | `984` = .9111 W |
| `SAFE_TOP` | `190` = .0990 H | `0` |
| `SAFE_BOT` | `1730` = .9010 H | `1350` = 1.0 H |
| `GUTTER` | `24` = .0222 W | `24` = .0222 W |
| 12 columns | `60` = .0556 W each | `60` = .0556 W each |
| `PAD_TILE` | `32` = .0296 W | `32` = .0296 W |
| `BORDER` | `3` = .0028 W | `3` = .0028 W |
| `RADIUS` | `0` | `0` |
| `CARD_GAP` | `20` | `20` |
| `CTA_H` | `104` = .0542 H | `96` = .0711 H |
| `CTA_GAP` | `32` = .0167 H | `24` = .0178 H |
| `ROW_H` (header) | `300` = .1563 H | `300` = .2222 H |

Header row internals (both formats): avatar `210×250` at `x = MARGIN_X + PAD_TILE = 80` (.0741 W), vertically centred in `ROW_H`; nameplate from `x = 308` (.2852 W) to `x = 636`; player `300×300` at `x = 732` (.6778 W). Without music: nameplate runs to `x = 936`.

### 6.2 Type scale (px, fraction of W)

| role | size | fraction | weight | font |
|---|---|---|---|---|
| display name | `52` | .0481 W | 800 | `--name-font` |
| handle + locality | `28` | .0259 W | 600 | `--font` |
| stats | `22` | .0204 W | 500 | `--font-mono` |
| tile title | `30` | .0278 W | 700 | `--font` |
| body | `30` | .0278 W | 500 | `--font` |
| meta / label | `22` | .0204 W | 700, tracking `.08em`, uppercase | `--font-mono` |
| CTA line 1 | `32` | .0296 W | 700 | `--name-font` |
| CTA line 2 | `23` | .0213 W | 500 | `--font` |

Line heights: name `1.1`, body `1.45`, labels `1.3`.

### 6.3 Frame

`x = 48` (.0444 W), `w = 984` (.9111 W), `y = SAFE_TOP`, `h = content`, capped so that `y + h + CTA_GAP + 2 + CTA_GAP + CTA_H ≤ SAFE_BOT` (the two gaps and the 2px rule sit between the frame and the pill): story `h ≤ 1372` = .7146 H, feed `h ≤ 1110` = .8222 H.
Fill: person's `frame_color` at `frame_opacity`. Border `3px` in `border_color`, radius `0`. Shadow: `8px 8px 0` at 25% shade — hard, no blur (replaces the soft `shadowBlur 60`, `storyImage.js:224`).
Inside: `PAD_TILE` = 32 on all sides; background = the same dot tile as the app at `32px`, 8% ink — the single tiled background, second application of the same token.

### 6.4 Element positions — story (fractions of 1080 × 1920)

| element | x | y | w | h |
|---|---|---|---|---|
| tile texture | 0 | 0 | 1.0 | 1.0 |
| frame | .0444 | .0990 | .9111 | ≤ .7146 |
| avatar | .0741 | .1156 | .1944 | .1302 |
| nameplate | .2852 | .1156 | .3037 | .1563 |
| music player | .6778 | .1156 | .2778 | .1563 |
| card 1 | .0741 | .2823 | .8519 | measured |
| CTA rule (2px dotted) | .0444 | .8302 | .9111 | .0028 |
| CTA pill | .0889 | .8469 | .8222 | .0542 |
| CTA line 1 | centred | .8669 | — | .0296 |
| CTA line 2 | centred | .8853 | — | .0213 |

### 6.5 Element positions — feed (fractions of 1080 × 1350)

| element | x | y | w | h |
|---|---|---|---|---|
| tile texture | 0 | 0 | 1.0 | 1.0 |
| frame | .0444 | .0356 | .9111 | ≤ .8222 |
| avatar | .0741 | .0593 | .1944 | .1852 |
| nameplate | .2852 | .0593 | .3037 | .2222 |
| music player | .6778 | .0593 | .2778 | .2222 |
| card 1 | .0741 | .2963 | .8519 | measured |
| CTA rule | .0444 | .8756 | .9111 | .0028 |
| CTA pill | .0889 | .8933 | .8222 | .0711 |
| CTA line 1 | centred | .9196 | — | .0296 |
| CTA line 2 | centred | .9437 | — | .0213 |

### 6.6 What to show

Both formats, in this order, stop when full:
1. Avatar (or the initial, `--accent` at 22% behind it), nameplate (name, `@handle · locality`, `n friends · n views`), music player if a track is set.
2. Up to 4 cards: about/text (body, `--fs-*` per 6.2), top friends (8, 48px circles), gallery (6 or 12, square, 3px gap), links (up to 4 link chips), guestbook (newest 1, avatar 48 + name + 2 lines).
3. Stickers pinned to the header or a card, at most 6, drawn last (`storyImage.js:492-499`).
4. CTA pill: "Find me on fiiyou" / `app.fiiyou.online/<user>`.

Story shows everything that fits inside `.0990–.9010 H` because Instagram covers `.099 H` top and bottom. Feed shows header + the first 2 cards + footer, because a feed image is read at thumb size: the safe frame is `0–1.0 H` and there is no platform chrome.

Degrade order when content overflows (keep the existing `RANK`, `storyImage.js:421`): shorten body lines 12 → 7 → 4, then drop cards in order guestbook → links → top_friends → interests → gallery → text → about. Never drop the header, the avatar or the CTA.

---

## 7. Accessibility

### 7.1 Contrast pairs (WCAG 2.2 AA)

| # | foreground | background | minimum | enforced by |
|---|---|---|---|---|
| 1 | `--ink` | `--g0` | 4.5:1 | `appTheme.js:59` `ensure(text, surfaces, 4.5)` |
| 2 | `--ink` | `--g1` | 4.5:1 | same |
| 3 | `--ink` | `--g2` | 4.5:1 | same (`g2` is in `surfaces`) |
| 4 | `--ink` | `--hover` | 4.5:1 | same |
| 5 | `--ink2` | `--g0`, `--g1`, `--g2` | 4.5:1 | `appTheme.js:60` |
| 6 | `--muted` | `--g0`, `--g1`, `--g2` | 4.5:1 | `appTheme.js:61` |
| 7 | `--accent-fg` | `--g0`, `--g1`, `--g2` | 4.5:1 | `appTheme.js:64` |
| 8 | `--link-fg` | `--g0`, `--g1`, `--g2` | 4.5:1 | `appTheme.js:65` |
| 9 | `--red-fg` | `--g0`, `--g1`, `--g2` | 4.5:1 | `appTheme.js:71` |
| 10 | `--on-accent` | `--accent` | 4.5:1 | `onColor()` picks black or white, `appTheme.js:28` |
| 11 | `--on-red` | `--red` | 4.5:1 | fixed `#ffffff` on `#d92d35` = 4.8:1 |
| 12 | `--field-border` | `--g0`, `--g1` | 3:1 (non-text) | `appTheme.js:75` |
| 13 | `--accent-fg` ring | `--g1` | 3:1 (non-text) | `--accent-fg` is ≥ 4.5:1 on `--g1` (7), so ≥ 3:1 here |
| 14 | `--g3` tile edge | `--g1` | n/a (decorative) | not a contrast requirement. The edge is decoration; where an edge is the *only* sign of a control, it uses `--field-border` (12) instead |

Rule for the two-accent change: `--accent-fg` is now the text/underline colour for tabs, hashtags and selection, and `--accent` remains the fill colour. Both already pass as text (7) and as a fill (10), so nothing new needs computing.

The surface list at `appTheme.js:53` already contains `g2` and `hover`, so tiles in the new look sit on surfaces that are already checked; no new text surface is introduced. The `body::before` dots (`--g3` at 1px on `--g0`) are decorative, not text.

The existing test `tests/client/contrast.test.mjs` must keep passing, and gains one case per row 1–13 with the two new presets (see §8).

### 7.2 Targets

- `--target: 44px` at every pointer (currently 40px on fine pointers, `system.css:42-44`). Height *and* width for icon-only controls: 44 × 44.
- Chips: 28px inline (text, not a target on its own) → the wrapping link/button is `min-height: var(--target)` and `padding: 0 var(--s-2)`.
- Tab rows: each tab `min-height: var(--target)`, spacing between targets `≥ var(--s-2)`.
- Sticker handle: 24px visual, 44px hit area via a transparent `::after` — dragging is not a tap, so 44 applies to the *delete/scale* controls around it.
- Nav: 5 slots on a 360px screen = 72px each, above `--target`.
- Skip link (`.skip`, `polish.css:39`) keeps its 2px ring and moves to `styles.css`.

### 7.3 Reduced motion

`@media (prefers-reduced-motion: reduce)` in `homepage.css`:
- `transform: none` on every `:active` rule; the pressed state stays visible as a colour change (`background: var(--g2)`).
- `animation: none` on the dialog/menu fade; the surface appears instantly.
- The loading spinner keeps turning at `1.6s` (`system.css:198` keeps this), because a frozen spinner reads as a hang.
- `transition-duration: .01ms` is **removed** from the global reset (`ui-theme.css:301-309` deletes with the file): a 0.01ms transition on everything also kills state feedback. Motion is opted into per component instead.

Nothing moves more than `scale(.98)` and nothing moves the layout in either mode.

---

## 8. Verification plan

Run: `npm run dev`, then `npm run test:client`. Screenshots are captured by the owner at the three widths; this document does not claim they exist yet.

### 8.1 Screens × widths

| screen | route | 360 | 768 | 1280 |
|---|---|---|---|---|
| Home feed (composer + 3 posts + sidebar card) | `/` | ✓ | ✓ | ✓ |
| Your own profile (desktop and phone render) | `/<user>` | ✓ | ✓ | ✓ |
| A visitor's themed profile, `Brutalist` preset | `/<other>` | ✓ | ✓ | ✓ |
| Your posts | `/settings/content` | ✓ | ✓ | ✓ |
| Share sheet, both formats, both cards | profile → Share | ✓ | ✓ | ✓ |
| Chat thread | `/messages` | ✓ | ✓ | ✓ |
| Map with the place panel open | `/map` | ✓ | ✓ | ✓ |
| Sign in | logged out | ✓ | — | ✓ |
| Feed Tuner | `/settings` → tuner | ✓ | ✓ | ✓ |

### 8.2 States to capture, per screen

For each interactive component on that screen: **default, hover, focus-visible (keyboard Tab, ring at 2px + 2px offset), active (mouse down), disabled, loading (`aria-busy`)**.
For each list or panel: **loading (skeleton), empty (0 items), error (forced by blocking the request in devtools)**.
Plus: long display name (40 chars) and long hashtag (30 chars) at 360px; `Paper` (light) and `Mono` presets; `Brutalist` on a profile.

### 8.3 The two share images

Generated from `renderStory()` and `renderPromo()`: one story PNG and one feed PNG, for `Mono`, `Paper`, `Brutalist`, with and without music, with 0 cards and with 4 cards. Check at 100%: no clipped glyph, no text past a tile edge, CTA inside `SAFE_BOT`, frame never overlaps the CTA.

### 8.4 Automated

- `npm run test:client` — `shareCard.test.mjs` (frame constants, wrap, ellipsize) and `contrast.test.mjs` (rows 1–13, on the `Mono`, `Paper` and `Brutalist` presets) must pass.
- `npm run build` must pass.
- Console: zero errors, zero failed requests on every screen in 8.1.

### 8.5 Sign-off

A screen is done when all three widths render without horizontal scroll, clipped text or overlap, all states in 8.2 exist, keyboard-only operation is possible with a visible ring, and 8.4 passes. Not before.

---

## 9. Open questions for the owner

1. **Does the app look apply to profiles?** Profiles are the person's own design (`system.css:257-271` deliberately stops the app look at `.frame`).
   *Recommended default:* keep the person's theme; `homepage.css` sets geometry only inside `.page` and colour only outside it.

2. **Square corners, or 2px?** `--rad-*` at 0 is the most honest pixel edge; 2px survives subpixel rounding on a phone.
   *Recommended default:* `--rad-m/l/xl: 2px`, `--rad-s: 0px`.

3. **Active nav and tab: underline or accent fill?** An underline frees the accent so only the primary action is filled.
   *Recommended default:* underline. One accent per screen is then enforceable, not just aspirational.

4. **Delete the 8 sheets in one PR, or in the six steps of §5.3?** One PR is one review; six steps are six reviewable diffs with a working app after each.
   *Recommended default:* the six steps, first step (tokens only) reviewed alone.

5. **How far does the dot texture go?** Page background only, or also inside the share-card frame?
   *Recommended default:* both, at `16px` on the page and `32px` on the card (same token, two sizes), and nowhere else.
