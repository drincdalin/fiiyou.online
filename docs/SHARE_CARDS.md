# Share cards: the Press Sheet system

Status: proposal. Decision document. **No code, CSS or asset is changed by this document.**
Scope: every shareable thing in the app, as a 1080 × 1920 Stories card (and, unchanged, a 1080 × 1350 feed card).
Supersedes the card sections of `docs/DESIGN_HOMEPAGE.md` §6; that document's grid, safe area and contrast work is reused, not replaced.

Every value below is a whole number (canvas px at 1080 wide), a face from `public/fonts`, or a token from `src/ui/tokens.css`.
Every x, y, w and h is a multiple of 4, because `tokens.css` spacing is a 4px grid (`--s-1` 4, `--s-2` 8, … `--s-12` 48) and multiples of 4 survive the ÷3 downscale to a 360px-wide review image.

---

## 0. What the owner said, and what it actually means

Window and Scrapbook are liked. Ticket is not. All three still read "cheap and templated". The reasons are structural, not cosmetic:

| concept | what it borrows | why it reads as a costume |
|---|---|---|
| Window (`shareConcepts/window.js`) | a 1995 desktop: teal `#008080`, `#c0c0c0` chrome, blue title bar | The identity being borrowed is **someone else's operating system**, not the person's. Every user's card is the same teal. The 2px bevel is a kit: identical on all 1080 pixels of every card ever made. |
| Scrapbook (`shareConcepts/scrapbook.js`) | torn paper, tape, a Polaroid at −2.5°, a pencil squiggle | The props **stand in for** personality: tape is not personal, it is craft-shop stock. Four textures at once (paper grain, fibres, photo grain, tape shadow with `shadowBlur: 9`) is the opposite of restraint. |
| Ticket (`shareConcepts/ticket.js`) | perforation, notch, barcode | Pure prop. The perforation and the barcode carry no information and cost a fifth of the layout. The template is the point. |

**The one failure they share:** the palette is **fixed** (`TEAL`/`FACE`/`TITLE_BLUE`, or `#f1ead8`/`#2a251d`/`#b3121b`). Two different people get the same picture with a different photo in it. That is the definition of a template. A card only stops feeling generic when **it changes when the person changes**, not when the prop is a better prop.

Window's status line is the one idea worth keeping: a footer that is *part of the object*. It becomes §2. Scrapbook's sticker placement is the other: keep it, once, in §6a.

---

## 1. Concept

**One sentence: every share card is one sheet off a press that has been set up for one person — their paper, their ink, their accent, their plate, their stickers — printed once, trimmed, and numbered.**

That is the whole idea. The card is not a poster *about* a person; it is a **printed artifact of their page**, and the printing setup is theirs.

### Why this is better than a template

A template holds the *look* constant and varies the *content*. A press holds the **machine** constant (margins, folio, screen, type case) and makes everything you actually see — paper colour, ink colour, accent, the photograph, the stickers, the words — the person's own. So:

- Two different people's cards are as different as two letters from two different typewriters.
- One person's five cards are obviously one set, because the machine did not change.

Templates feel generic because their visible style is a constant. Here the visible style **is** the content.

### What makes it read as crafted, not styled

Four decisions, each with a rule behind it:

1. **Texture logic — one screen, position-deterministic, never random.** A single 12px flat tint screen at 4.5% ink over the paper (§5). No grain, no fibres, no noise, no drop-shadow stacks. A screen is a function of position, so it is identical on every render, in every browser, at every canvas size — strictly better than the seeded PRNG that `scrapbook.js:93` and `ticket.js:44` have to carry.
2. **Type pairing — one family, three registers.** Ubuntu Sans 800 condensed to 86% for display; Ubuntu Sans 500 for text; Ubuntu Sans Mono 700 at +0.08em for labels (§3). This is how a masthead and a newspaper page are set: one family, extreme size contrast, one mono for the small print. A second family would read as decoration applied on top; a single case reads as *typeset*. And it costs no licence, because the display register is the same woff2 file.
3. **Restrained colour rule — three inks, one accent, one place** (§4). Paper, ink (three AA-checked levels), accent. The accent appears in **exactly one location on every card: the Imprint**. Not per card, not per element. That single rule is what makes a wall of five cards look like a series instead of five layouts.
4. **One signature device, in the same place, at the same size, always** (§2).

---

## 2. Signature device: the Imprint

Every card carries the same folio at the bottom of the sheet. It is a rule, a tick and a line of type — a printer's imprint block, which is what a real printed sheet ends with.

### Geometry on a 1080 × 1920 canvas

| part | x | y | w | h | colour |
|---|---|---|---|---|---|
| `imprint.tick` | 96 | 1600 | 6 | 30 | `ACCENT`, 100% |
| `imprint.rule` | 96 | 1630 | 888 | 6 | `ACCENT`, 100% |
| `imprint.hairline` | 96 | 1640 | 888 | 2 | `INK2` |
| `imprint.line` (box) | 96 | 1660 | 888 | 52 | — |
| `imprint.line` baseline | — | 1704 | — | — | text |

- The tick is **flush on top of the rule's left end**, sharing its 6px width, so the two read as one L-shaped mark 6px thick. **The right end has no tick.** The asymmetry is the identity: a tick at both ends would read as a frame, and frames are template furniture.
- The hairline sits 4px under the rule and runs the same width. It is the only 2px line on the sheet.
- Text on the imprint line: left, `@handle` in **L1** (Mono 28/700, +0.08em) at x = 96, baseline 1704. Right, `app.fiiyou.online/<handle>` in **L2** (Mono 24/500, +0.06em) right-aligned to x = 984, same baseline.
- **The gutter 1504 → 1600 is always empty.** 96px of paper, no marks, on every card. It is what makes the bottom of the card look printed rather than filled.
- Total footprint 1600 → 1712. Bottom of canvas is 1920, so the last ink is 208px from the edge, inside the 190px platform band.

### Why it is not a logo

- It has **no glyph**. There is no shape that can be lifted out, scaled, and put on another background.
- Its **colour is the person's accent**, so it is different on every card, and it changes when they change their theme.
- Its **words change per card** (`@dalin`, `NO. 0037`, `app.fiiyou.online/dalin`).
- Its **width is the text column** — it is dimensioned by the margin, not drawn as an object.
- It **cannot exist apart from the sheet**. A logo survives being moved onto other artwork; remove the Imprint and the card's bottom edge is unfinished.

The URL is the only place the app names itself, once per card, at 24px, in the bottom-right — never a wordmark, never centred, never in a corner block.

---

## 3. Type system

### 3.1 Faces (all already in `public/fonts`, all under the Ubuntu Font Licence 1.0, `public/fonts/LICENCE.txt`)

| file | axes | role on a card |
|---|---|---|
| `UbuntuSans.woff2` | weight 100–800, width 75–100%, roman | **display** (800, condensed) and **text** (500) |
| `UbuntuSansMono.woff2` | weight 200–800 | **labels, folio, numerals** (700, caps, tracked) |
| `UbuntuSans-Italic.woff2` | weight 100–800, italic | **not used on share cards** |

Three registers from one family:

- **Display** — Ubuntu Sans 800, horizontally condensed to **86%**. Justification: a card read at 360px wide needs a masthead with the density of a newspaper headline, and the only honest way to get that from Ubuntu Sans is the same 86% squeeze a tabloid uses; it also keeps the display and the text demonstrably the same family, so the card looks *typeset* rather than *assembled*. The width axis exists in the file (`font-stretch: 75% 100%` in `src/ui/styles.css:2`) but **canvas cannot select it**: `ctx.font` accepts only size/weight/family. So condense with a transform, exactly as `ticket.js:437` does, but with the rules in §3.4.
- **Text** — Ubuntu Sans 500. Never 400 (too light against a tinted paper at 48px), never 700 for body.
- **Label** — Ubuntu Sans Mono 700, uppercase, +0.08em tracking. Fixed width, so counts and serials line up.

**No italic anywhere.** The italic file is still needed by the app; a share card that set one line of italic would be the only italic in the product and would read as a caption borrowed from another system.

**Do not add a second face.** If the owner ever wants one, the only acceptable class is an SIL OFL 1.1 face subset to woff2 at ≤ 40 KB, and it must be **licence-checked before it is committed** (OFL requires the licence file to ship beside it, and forbids using the reserved font name on a modified file). Default: none. The 86% condensed 800 already does the job a display face would be hired for.

### 3.2 The scale

All sizes are px on the 1080 × 1920 canvas. `lh` is the line box. `max` is the maximum line count, and **the box is always built for `max`, never for the content** (§3.3).

| id | role | face | size | weight | width | tracking | lh | max lines |
|---|---|---|---|---|---|---|---|---|
| D1 | display name / track title | Sans | 152 | 800 | 86% | −0.02em | 140 | 1, shrinks to 96 then 2 |
| D2 | lead: post title, masthead name | Sans | 96 | 800 | 86% | −0.015em | 104 | 1–3 (per card) |
| D3 | largest numeral (`+15` cell) | Sans | 96 | 800 | 86% | −0.02em | 96 | 1 |
| T1 | body | Sans | 48 | 500 | 100% | 0 | 72 | 2–7 (per card) |
| T2 | ledger row / caption content | Sans | 40 | 500 | 100% | 0 | 56 | 2 |
| L1 | label | Mono | 28 | 700 | — | +0.08em | 40 | 1 |
| L2 | micro: dates, counts, URL | Mono | 24 | 500 | — | +0.06em | 32 | 1 |
| N1 | rank numeral | Mono | 32 | 700 | — | +0.04em | 40 | 1 |

Line heights map to the app's own ratios where they can: D1/D2/D3 are `--lh-tight` (1.2) or tighter, T1 is `--lh-body` × 0.96, L1/L2 are `--lh-tight`. Nothing is below 0.92.

### 3.3 The grid never moves

Every text box is sized for its **maximum** line count at design time, at the size in §3.2. Content then either fits or degrades (§3.5). No card re-flows because of a long name, a missing headline or a 400-character post. This is the single rule that stops the series looking hand-assembled in a bad way.

### 3.4 Setting rules (these are the ones that break silently)

1. **Cap-height centring.** Position text on its capitals with `measureText('H').actualBoundingBoxAscent`, never on the line box (the existing files already do this: `window.js:172`, `ticket.js:146`, `storyImage.js:685`). Keep it.
2. **Descender allowance.** Every text box height = `lines × lh + 0.22 × size`. A box declared as 2 × 104 = 208 is **216** on the card. Boxes in §6 already include it.
3. **Condensing.** Draw display text with `save(); translate(x, baseline); scale(0.86, 1); fillText(); restore()`. Measure the fit **inside the transform**: the available width becomes `COL_W / 0.86` in pre-transform units, and the ellipsis is measured the same way. Never condense text after measuring it un-condensed — that is how the current `ticket.js:437` can clip a final glyph.
4. **Measure with `actualBoundingBoxRight`, not `width`**, for display lines, because negative tracking (-0.02em) makes the painted box narrower than the advance and a naive fit overflows on the left of a right-aligned line.
5. **No text at reduced alpha.** All three ink levels are solid colours (§4). `rgba(ink, 0.42)` in `scrapbook.js:374` fails WCAG and looks like a printer running out of ink.

### 3.5 The two cases where type must not be clipped, and how each degrades

**Case 1 — the name (D1).** A 40-character display name.
Degrade ladder, in this exact order, stopping at the first step that fits:
1. 152 → 128 → 112 → 96, in steps of 16, measured condense-aware. The box height stays 216 (2 lines reserved) at every step.
2. At 96, wrap to **2 lines** at lh 104 inside the same 216 box.
3. If 2 lines at 96 still overflow, **ellipsize at 96** — never below 96, never past −0.02em tracking, never past 86% width.
4. If the ellipsis itself cannot fit (a single unbreakable run), break **inside the glyph run** at the widest whole glyph that fits with `…`, and never overhang the column.
The name is never clipped by a box edge, and the card above it never moves.

**Case 2 — the body (T1).** A 400-character post body, or a bio with no spaces.
1. The line count is **fixed per card** (3, 4 or 7, §6). It is not elastic.
2. The last line ends in `…`; if `word…` does not fit, the whole word is dropped and the fit re-tested. Never a one-letter orphan before the ellipsis.
3. Unbreakable runs (URLs, `aaaaaaaa…`) break inside the run at the widest glyph that fits — keep the existing `wrap()` behaviour at `storyImage.js:108`.
4. The descender allowance is part of the box, so a `g`, `y` or `@` never touches the box edge or the element below.

**Never:** shrink to a size outside the ladder; auto-scale a whole card to fit (that is `storyImage.js:456`'s phone-mode `scale`, which is why those exports read as screenshots rather than prints); clip with `overflow: hidden` and call it "fit".

---

## 4. Colour

### 4.1 Where the palette comes from

The person's theme, three keys only, no exceptions:

| card role | theme key | if missing/invalid |
|---|---|---|
| **PAPER** (the sheet) | `card_color` | `#111111` (`THEME_DEFAULTS.card_color`) |
| **INK** (all text) | `text_color` | `#f2f2f2` (`THEME_DEFAULTS.text_color`) |
| **ACCENT** (the Imprint only) | `accent_color` | `#b3121b` (`THEME_DEFAULTS.accent_color`) |

`bg_color`, `frame_color`, `border_color`, `link_color`, `radius`, `border_width`, `shadow`, `blur`, `overlay`, `card_opacity` and `frame_opacity` are **not used on a share card at all**. A card is printed on one opaque sheet; opacity, glass and page chrome are screen affordances. (This is the change that most improves the current story image, which satisfies `card_opacity`/`frame_opacity`/`blur`/`overlay` at `storyImage.js:179-180` and so puts a translucent, blurred panel over a background photo — the single most "template" thing in the product today.)

### 4.2 Three inks, no fourth level

- `INK` = `ensure(text_color, [PAPER], 4.5, bestExtreme([PAPER]))` — reuse `appTheme.js:32` `ensure()` and `:39` `bestExtreme()` verbatim.
- `INK2` = `ensure(mix(PAPER, INK, 0.70), [PAPER], 4.5, INK)`.
- `INK3` = `ensure(mix(PAPER, INK, 0.52), [PAPER], 4.5, INK)`.

Because the existing ladder targets `min + 0.12`, each lands at ≥ 4.62:1 in practice. There is no `rgba()` text on a card.

Each ink has exactly one job: **INK** for D1/D2/D3/T1/T2; **INK2** for L1 and the imprint hairline; **INK3** for L2 (dates, counts, `NO ARTWORK`).

### 4.3 The accent

- Used **only** in `imprint.tick` and `imprint.rule`. Nowhere else, on any card, ever. One accent, one place — that is the whole colour rule, and it is what makes the series recognisable.
- Contrast requirement: **≥ 3:1 against PAPER** (it is a non-text mark, WCAG 2.2 AA non-text minimum).
- `ACCENT = ensure(accent_color, [PAPER], 3.0, INK)`.

### 4.4 The fallback when a theme fails

Two stages, computed in this order, and the card always renders:

1. **Ink fails.** If `ensure()` returns a value still under 4.5:1 (it can: `ensure` stops at the target colour), replace the pair with the neutral pair already in the codebase: `CARD_NEUTRAL` in `storyImage.js:555` — PAPER `#0e0e10`, INK `#f5f3ee`, which is 16.7:1. Re-derive `INK2`/`INK3` from the new pair.
2. **Accent fails.** If `ensure(accent, [PAPER], 3.0, INK)` cannot reach 3:1, the Imprint rule is drawn in `INK2` and the accent is **dropped from that card entirely**. A printed sheet with no second colour is correct printing, not a defect.

The accent survives stage 1 whenever the accent file is a valid 6-digit hex, so even a broken theme produces a card in the person's colour. Nothing is ever "close enough"; every pair is a value, and the check is a test (§9.3).

### 4.5 No gradients

**No `createLinearGradient`, `createRadialGradient`, `createConicGradient`, `shadowBlur` > 0, or `ctx.filter` anywhere on a share card.** Depth is not a shadow; a card is flat printed ink.

**One exception, and it is not a gradient:** the **screen** (§5). It is a matrix of constant-radius dots, so it never encodes tone, never bands, and never dithers. Where a fade is needed (the track cover, §6c), the screen is printed at double density over the plate's edge instead of a colour ramp.

That exception is deliberate: a colour ramp is the single most recognisable "app-generated image" tell, and the screen is the single most recognisable "printed" one.

---

## 5. Texture

**One system: the screen.** A flat tint screen of round dots, `INK` at 4.5%, on the paper.

| property | value |
|---|---|
| pitch | **12px** (both axes) |
| dot radius | **1.5px** (constant — never varies with tone or position) |
| colour | `INK` at 4.5% (`rgba(ink, 0.045)`) |
| coverage | the whole sheet, `0,0,1080,1920` |
| exclusions | **every photograph's bounding box.** The screen stops at a plate's edge and does not print over a photo. |

**How it is stabilised: it is not seeded, because it is not random.** The dot lattice is `x = 12k, y = 12j` — pure arithmetic, so the same card is byte-identical on every render, in every browser, at every canvas size, with no PRNG state to carry. That is a deliberate improvement over `seeded(0x5eed5)` in `scrapbook.js:184` and `seeded(0x2c9a51)` in `ticket.js:271`, which are stable only as long as the draw order never changes.

**Why 12px:** 1080 ÷ 3 = 360, so on the 360px-wide review image the pitch lands exactly on 4 screen pixels and the dots stay round. Any pitch that is not a multiple of 3 aliases into a moiré at review size, which is precisely how a texture starts looking like a compression artifact. 12 also differs from the app's own 16px / 1px dot grid (`tokens.css`-adjacent, `DESIGN_HOMEPAGE.md` §3.8), so the card screen is not confused with the page background.

**Doubling:** the only permitted variant is 9.0% at the same pitch and radius, used on exactly one plate (the track cover, §6c) to make the music card read like a cheaper sleeve.

**Nothing else.** No grain, no fibres, no noise, no paper fibres, no grain inside photos (`scrapbook.js:380`), no tape, no torn edges.

---

## 6. The five cards

### 6.0 Shared scaffold (identical on all five)

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `paper` | 0 | 0 | 1080 | 1920 | `PAPER`, opaque |
| `screen` | 0 | 0 | 1080 | 1920 | §5, minus plates |
| `header` | 96 | 190 | 888 | 40 | left: card type in **L1** `INK2`; right: `NO. 0037 · 31 OCT 2026` in **L2** `INK3` |
| `imprint` | 96 | 1600 | 888 | 112 | §2 |
| *content band* | 96 | 190 | 888 | 1314 | everything else; **190 → 1504** |
| *clear gutter* | — | 1504 | — | 96 | always empty |

Three constants: `MARGIN_X = 96`, `COL_W = 888`, `CONTENT_END = 1504`.
The five layout functions must be **pure** (`cardSpec(kind, state)` returning named boxes), like `windowLayout` (`window.js:75`) and `ticketLayout` (`ticket.js:63`), so they can be tested without a canvas.

Each card is specified once, for Stories. The feed pose (1080 × 1350) reuses every x and w unchanged, sets `header.y = 0` and `imprint.y = 1080`, and is out of scope until the Feed button in `ShareSheet.jsx:311` is re-enabled.

---

### (a) Profile card — `PROFILE`

The person, their face, their stickers. No bio (the bio lives on the long-form card, §6e): a profile card is a calling card, and a calling card does not carry a paragraph.

**Has a photo**

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `edition` | 96 | 190 | 888 | 40 | **L1** `INK2` left `PROFILE`; **L2** `INK3` right `NO. 0037 · 31 OCT 2026` |
| `portrait` | 96 | 326 | 888 | 848 | cover crop, radius 0, no border, no shadow |
| `name` | 96 | 1222 | 888 | 216 | **D1**, 2 lines reserved, `INK` |
| `handle` | 96 | 1450 | 888 | 48 | **L1** `INK2`, `@dalin` |
| `stickers` | — | — | — | — | clipped to `60,190,960,1314` |

- Portrait crop anchor: horizontal 50%, vertical **42%** from the top (`storyImage.js` already has an avatar crop box; use its focal point when present, otherwise 42%). A 42% anchor keeps heads in the frame on a portrait selfie without cropping chins.
- **Personalised decision: the sticker cluster.** The person's own stickers are printed once, as one cluster, over the portrait's bottom-left corner. Group origin `(136, 1134)` (40px inside the portrait's bottom-left). Each sticker is drawn at **60%** of its page size, keeping its own rotation and its z order, and is clipped by the content band — so a sticker may hang off the portrait and off the sheet edge, which is exactly how a real sticker behaves. Nothing is placed by the press; every mark in that corner is theirs.

**No photo — a different card, not the same card with a gap**

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `edition` | 96 | 190 | 888 | 40 | as above |
| `name` | 96 | 326 | 888 | 424 | **D1**, up to 3 lines at 96 (326 → 750) |
| `bio` | 96 | 810 | 888 | 576 | **T1**, 8 lines max, `INK`, ellipsized |
| `handle` | 96 | 1450 | 888 | 48 | as above |
| `stickers` | — | — | — | — | group origin moves to `(96, 1402)`, left of the handle line |

A page with no plate sets wider. That is what a real print shop does, and it is what stops the empty state from looking like a broken image.

**Hides:** bio (when a photo exists), headline, stats, friends/views counts, locality, background image, page chrome, theme frame. **Shows no number at all** on the card — a calling card does not brag.

**Empty (no photo, no bio):** name at 326, `handle` at 1450, stickers if any. The card is a name on paper. Nothing is invented — no initial in a big circle, no "No photo yet" label.

**Long:** a 40-char name follows §3.5 case 1 to 2 lines at 96 inside the reserved 216. A 30-char handle ellipsizes at L1. `wrap()` handles an unbreakable handle run.

---

### (b) Post card — `POST`

An editorial page: a plate, a byline, a caption block hung from the folio.

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `plate` | 0 | 0 | 1080 | 800 | the post image, cover crop, bleeds top/left/right |
| `roundel` | 96 | 734 | 132 | 132 | author avatar, Ø132, 6px `PAPER` ring, drawn over the plate |
| `meta` | 96 | 900 | 888 | 40 | **L1** `INK3` left `POST`; right the date `31 OCT 2026` |
| `lead` | 96 | (table) | 888 | (table) | **D2**, `INK` |
| `body` | 96 | (table) | 888 | (table) | **T1**, `INK` |

The caption block is **bottom-anchored**: the last body line's box ends at `1504`, and the block grows upward. Four measured cases, chosen by line count, never by scaling:

| case | lead lines | body lines | `lead` y | `lead` h | `body` y | `body` h |
|---|---|---|---|---|---|---|
| A (no title) | 0 | 7 | — | 0 | 1000 | 504 |
| B (1-line title) | 1 | 4 | 1064 | 104 | 1216 | 288 |
| C (2-line title) | 2 | 2 | 1104 | 208 | 1360 | 144 |
| D (3-line title) | 3 | 0 | 1192 | 312 | — | 0 |

- `plate` may enter the 190px platform band, because it is a photograph, not type (§7).
- **No type on a photograph.** The byline is the roundel (a face), and every word sits on paper. This removes the "text on a busy photo" problem by construction instead of by adding a scrim.
- **Personalised decision: the roundel and the crop anchor.** The author's own face straddles the plate's bottom edge at the left — the one deliberate overlap on any card, the move a magazine makes with a byline portrait. The plate's crop anchor is derived from the image: landscape → 50% / 50%; portrait → 50% / 22% (keeps heads and faces), square → 50% / 38%.

**Hides:** the author's name (the roundel plus the folio's `@handle` already say whose it is), likes, comments, the post's background/theme, the app's own chrome, the event repeat. A post card shows the post, not the app.

**Empty (no image):** `plate` is paper with the screen at 9.0%. `roundel` becomes a Ø132 `PAPER` disc with a 2px `INK2` ring and the author's initial at **D3** (96) in `INK2`, centred. That is a monogram, not a generic avatar blob, and it is the only place on any card where a single letter stands alone.
**Empty (no title, no body, no image):** the card is not offered. The share sheet must not render a blank sheet.

**Long:** 400 characters → case A, 7 lines, ellipsis per §3.5 case 2. A 3-line title → case D, and the body is **dropped, not truncated to one line** — a caption block cannot have two leads. An 80-char title follows the D2 ladder: 96 → 2 lines → 3 lines → ellipsis; D2 does not shrink below 96 (the lead must stay bigger than the body at 48).

---

### (c) Now playing / track card — `ON REPEAT`

The artwork is the card. It is the only card where the accent never appears except in the Imprint, because the plate brings its own colour.

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `edition` | 96 | 190 | 888 | 40 | **L1** `INK2` left `ON REPEAT`; **L2** `INK3` right `NO. 0037` |
| `cover` | 96 | 262 | 888 | 888 | 1:1 cover crop, radius 0, **screen doubled to 9.0% over it** |
| `title` | 96 | 1198 | 888 | 216 | **D1**, 2 lines reserved, `INK` |
| `artist` | 96 | 1446 | 888 | 56 | **L1**, uppercase, `INK2` |

- **Personalised decision: the cover is printed at double screen density.** The music card is the only card whose plate carries the 9.0% screen, which makes it read like a cheap 7-inch sleeve next to the crisp art prints of the other four. It is a one-line rule, it costs nothing, and it is the reason the track card is instantly distinguishable at 360px.
- Edition line: `ON REPEAT` on the left; on the right, the source platform when known (`VIA SPOTIFY` / `VIA YOUTUBE`) in **L2** `INK3`, before the serial. A fact about the track belongs in the folio, and it replaces an icon — there are no icons on any card.

**Hides:** the progress bar, the transport, the play glyph, the equaliser bars, the album name, the person's name (only the handle in the Imprint). A track card is a sleeve, not a player.

**Empty:** the card **does not exist without a track** — `availablePromos()` already gates it (`promoImage.js:56`). There is no empty track card, and that is a decision, not an omission. Only the *artwork* can be missing: then `cover` prints as paper + 9.0% screen with the words `NO ARTWORK` in **L1** `INK3`, centred — the way a real sleeve with a missing plate is marked, not a grey box with a `♪` in it.

**Long:** an 80-char track title follows the D1 ladder (152 → 96 → 2 lines) and ellipsizes at 96. A 40-char artist name ellipsizes at L1. The title never drops below 96, because the track title is the card.

---

### (d) Top friends card — `TOP 8`

A contact sheet: nine frames, flush, ranked.

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `edition` | 96 | 190 | 888 | 40 | **L1** `INK2` left `TOP 8`; **L2** `INK3` right `NO. 0037` |
| `grid` | 96 | 326 | 888 | 1008 | 3 × 3 cells, **296 × 336**, flush, no gutters |
| `counter` | 96 | 1398 | 888 | 48 | **L1** `INK3` left `08 KEPT CLOSE`; right `+15 MORE` when the person has more than 8 |

**Cell internals** (cell origin `cx, cy`):

| part | x | y | w | h | contents |
|---|---|---|---|---|---|
| `cell.photo` | cx | cy | 296 | 296 | cover crop, radius 0 |
| `cell.rank` | cx | cy+304 | 40 | 40 | **N1** `INK2`, `01`…`08` |
| `cell.name` | cx+44 | cy+304 | 244 | 40 | **L2**, uppercase, `INK`, 1 line, ellipsized |

- The rank sits **on paper, in the caption gutter, not on the photo** — so it is legible against any image, and the numerals make the list a ranking rather than a blob.
- 296 × 3 = 888 and 336 × 3 = 1008: the grid divides the column exactly, so there is no leftover pixel and no gutter to tune. Photographs butt against photographs — a contact sheet, not a card grid.
- **Personalised decision: the ranking, and the blank frame.** The order is the person's own `top_friends` order, printed 01–08. If they have more than 8 friends the ninth frame holds `+N` at **D3** (96) `INK2`; if they have fewer, the remaining frames are **left as bare paper**. The empty frame is the design — a contact sheet with a blank frame is honest, and it is the only card that can be personalised by what the person has *not* got.

**Hides:** the friends' handles, their counts, the "Top friends" heading (the edition line already says it), any border or ring on the portraits.

**Empty:** fewer than one friend → **the card is not offered** (`availablePromos()` gates it). 1–8 friends → frames fill left-to-right, top-to-bottom; the rest stay bare.
**Long:** a 30-char friend name ellipsizes inside 244px. Any number of friends collapses to at most 9 frames, so the grid can never overflow.

---

### (e) Long-form profile export — `FULL PROFILE`

**This card cannot exceed one screen, and that is guaranteed by arithmetic, not by an algorithm.** The slot maxima sum to the band.

| box | x | y | w | h | contents |
|---|---|---|---|---|---|
| `edition` | 96 | 190 | 888 | 40 | **L1** `INK2` `FULL PROFILE`; **L2** `INK3` `NO. 0037` |
| `portrait` | 96 | 262 | 220 | 220 | cover crop, radius 0 |
| `name` | 344 | 262 | 640 | 120 | **D2**, 1 line (96 → shrinks to 64), `INK` |
| `handle` | 344 | 394 | 640 | 40 | **L1** `INK2` |
| `stats` | 344 | 442 | 640 | 40 | **L2** `INK3`, `23 FRIENDS · 1.2k VIEWS` |
| `about` | 96 | 530 | 888 | 144 | **T1**, 2 lines, `INK` |
| `slot1` | 96 | 722 | 888 | 144 | ledger row |
| `slot2` | 96 | 890 | 888 | 144 | ledger row |
| `slot3` | 96 | 1058 | 888 | 144 | ledger row |
| `slot4` | 96 | 1226 | 888 | 144 | ledger row |
| `friends` | 96 | 1394 | 888 | 56 | 8 × Ø56 discs, 8px gaps (408 wide) |

**Ledger row internals** (`sy` = slot y): `label` at `(96, sy, 888, 24)` in **L2** `INK2`, uppercase, the person's own card title; `content` at `(96, sy+32, 888, 112)` in **T2**, 2 lines, `INK`, ellipsized.

**Budget check, in order:** 40 + 32 + 220 + 48 + 144 + 48 + (4 × 144 + 3 × 24) + 24 + 56 = 40+32+220+48+144+48+648+24+56 = **1260**, ending at 1450. The band is 1314 (190 → 1504), so 54px is left over and never used except by the optional `+N MORE` in the friends row. **Overflow is impossible: every slot has a maximum height, the maxima are fixed, and their sum is under the band.** Nothing is measured-and-dropped at render time.

- Slots are filled by the existing `RANK` order (`storyImage.js:421`) — guestbook, links, top friends, interests, gallery, text, about — so the ledger is the person's page's own table of contents, and the labels are **their** card titles, not our nouns.
- **Personalised decision: the labels and the friends strip.** A generic export says "Interests / Links / Music". This one says whatever the person called those cards, and ends with the faces of the people they keep closest, at the app's own `--target` size class.
- **Empty:** no `about` → the box collapses to 0 and every slot moves up 192px, bottom-anchored to the friends strip at 1450. No blank boxes, no "Nothing here yet."
- **Long:** a 2,000-character about → 2 lines, ellipsis. A gallery of 60 photos → one line, `12 PHOTOS`. Nothing can be long enough to break the ledger, because nothing has a variable height.
- **Hides:** anything without a slot. That is the point: this card is a *summary*, and a summary that grows is a page, not a card.

---

## 7. Safe areas and platform rules

Stories overlay the top and bottom of the frame with their own UI (account chip, caption, reply box). Both `storyImage.js:31` and `ticket.js:32` already use the same number; it is correct.

| rule | value | effect |
|---|---|---|
| Top platform band | `y < 190` | **No type, no rule, no Imprint, no sticker text.** A photograph may enter it. |
| Bottom platform band | `y > 1730` | Same. Nothing is printed there, ever — the Imprint ends at 1712. |
| Edge rule | **nothing important within 60px of any edge** | "Important" = any glyph, any rule, any part of a face. `MARGIN_X = 96` and the Imprint's 96..984 column satisfy this with 36px to spare. |
| Photo bleed | allowed | A plate may run to `x = 0`, `y = 0`, `x = 1080` and into the top band, because a photo is not information. It may **not** enter the bottom band (the folio owns the bottom). |
| Stickers | allowed to overrun | Clipped to `60, 190, 960, 1314` — the 60px edge rule applied to the only element that is allowed to look stuck on. |
| Handles / URL | never truncated to illegibility | `app.fiiyou.online/` plus a 30-char handle at L2 is ~430px inside 888. |

The 190px bands are the *platform's*, and the 60px edge rule is *ours*. The 60px rule is not a substitute for the 190px band; the stricter one wins wherever they differ.

---

## 8. Explicitly banned

Every item below has shipped in this repo at least once. Each is banned by rule, not by taste.

1. **A generic blurred background.** No `ctx.filter`, no `blurred()` (`storyImage.js:87`), no shrink-and-upscale blur, no `backdrop-filter`. The sheet is opaque paper.
2. **Any gradient wash or colour ramp.** No `create*Gradient`; no "subtle vignette"; no darkening at the bottom of a photo. The only fade is the screen at doubled density.
3. **A stack of drop shadows.** No `shadowBlur` above 0 anywhere. `scrapbook.js:352` (`blur 44`) and `ticket.js:321` (`blur 72`) are exactly the look being retired: soft shadow is the fastest way to make print look like a web card.
4. **A centred logo, wordmark, or app icon.** The app is named once, as a URL, bottom-right, at 24px. No mark, no dot-in-a-circle (`storyImage.js:763`), no "fiiyou" in a card corner.
5. **A white box with a red title.** No filled label plate behind display type (`storyImage.js:728` — the ink-filled label with knocked-out type). Type sits on paper or it does not sit.
6. **Three button types on one card** — or any button. A card has no interactive affordance and no CTA pill (`storyImage.js:504-513`). It is not a screen.
7. **Stock icons.** No `♪`, no play triangle, no equaliser bars, no verified tick, no heart, no camera. If a fact needs an icon, it is a word in the folio.
8. **Centred everything.** Display type is flush left on the 96px margin on every card. Nothing on any card is centre-aligned except the single glyph inside the empty-state roundel.
9. **Type on a busy photograph, with or without a scrim.** No text is placed on a plate. Ever. This is stricter than "add a scrim", and it is why the post card moves its byline onto paper as a roundel.
10. **Reduced-alpha text.** No `rgba(ink, 0.42)`, no `globalAlpha` on a `fillText`. Three solid inks, all ≥ 4.5:1.
11. **Rotation for decoration.** No card, block or line is rotated. (±0.5° tilt is the single most copied "handmade" tell; `SCRAPBOOK_ROTATION = -2.5` is why the scrapbook reads as a prop.) Only a person's own sticker keeps its own angle.
12. **A texture stack.** One screen. No grain *and* fibres *and* noise (`scrapbook.js:181-206` uses all three).
13. **Per-card accent placement.** No accent border, accent underline, accent numeral, accent dot or accent fill anywhere other than the Imprint. Two accent locations on one card is how a series stops reading as a series.
14. **An empty state that says "no data".** No "No photo yet", "Untitled", "Unknown title", "No top friends yet". The layout changes shape (§6a) or the card is not offered (§6c, §6d).
15. **Auto-scaling a card to fit.** No whole-card `scale()` to squeeze content in (`storyImage.js:456`). If it does not fit, the line count drops.
16. **A dead half-row.** No two-up grid with the second row half empty, no centred block with 300px of slack underneath that was not measured. Every gap is 24, 48, 64 or 96.

---

## 9. Verification

### 9.1 The matrix the owner reviews

Render one PNG per **card × state × theme**. Cards: `PROFILE`, `POST`, `ON REPEAT`, `TOP 8`, `FULL PROFILE`. States: default, long content, empty (only where §6 defines one). Themes: `Mono` (extreme dark), `Paper` (light, `#ffffff` paper so `INK` must go dark), `Sunset` (`#ff7a3d` accent, a mid-luminance paper risk), `Terminal` (`#39ff88` accent, a high-luminance accent risk).

That is 5 cards × ~2.4 states × 4 themes ≈ **48 PNGs**, named `card-<kind>-<state>-<theme>.png`.

### 9.2 How it is looked at

1. **At 1:1** in an image viewer, scrolled — for glyph quality, the 6px rule's edges, the screen's dot roundness, and whether anything has crept within 60px of an edge.
2. **At 360px wide** as a phone-sized thumbnail — for hierarchy: can you tell the five cards apart, and can you read the name and the handle, at thumb size? If the name is not legible at 360, the type scale is wrong, not the layout.
3. **Side by side, all five cards of one theme** — the only test of whether it looks like a series.
4. **The five cards of one person, and the same five of another person** — the only test of whether it looks like a template. If they are the same picture with a different photo, the system has failed, no matter how clean it is.

### 9.3 Automated (no canvas, no screenshots)

The layout functions are pure, so they get the same treatment as `tests/client/shareConceptsWindow.test.mjs`:

- every box is inside the canvas, and inside the content band if it carries type;
- no type box intersects another type box, on any card, in any state;
- `imprint` is byte-identical on all five cards (same x/y/w/h) — this is the whole system in one assertion;
- the long-form maxima sum to ≤ 1314 (§6e) — the "never exceeds one screen" guarantee;
- every `(foreground, background)` text pair on all eight `BRANDING.md` presets is ≥ 4.5:1, and every accent-against-paper is ≥ 3:1 (extend `tests/client/contrast.test.mjs`);
- no `rgba(` in any text fill, and no `shadowBlur`, `createLinearGradient` or `filter` string anywhere in the card modules (a grep test is enough, and it catches the next author).

### 9.4 The acceptance bar, in plain words

A card is done when:

- a stranger can tell, from the picture alone, that it came from the same place as the other four, and that it is about one specific person;
- the person it belongs to would recognise their own colours, their own face, their own stickers or their own words in it, without reading the caption;
- you can read the name at 360px wide without squinting;
- nothing is cut, nothing overlaps, nothing sits in the platform bands, and no word is broken mid-syllable;
- the same card rendered twice is the same file, byte for byte;
- and it looks like it was printed, not exported. If it could have been made by dragging blocks in a template editor, it is not done.

---

## 10. Five open decisions

| # | decision | recommended default |
|---|---|---|
| 1 | **Palette source:** the person's `card_color` / `text_color` / `accent_color` (so every card is theirs, and some will be ugly), or one fiiyou house palette (always clean, always the same, i.e. the thing the owner called templated)? | **The person's theme**, with the two-stage neutral fallback in §4.4. Card #1 above is the whole concept; a house palette deletes it. |
| 2 | **Accent extent:** the Imprint only (one place, always the same place), or one extra accent element per card (an accent rule, an accent fill, an accent numeral)? | **Imprint only.** The temptation to give each card "a bit of colour" is exactly how a series stops looking like a series. Revisit only after ten real cards have been reviewed side by side. |
| 3 | **Stickers on share cards:** yes (the person's own stickers, 60% scale, clipped, once, on the profile card only) or no (nothing on the sheet that the press did not put there)? | **Yes, on the profile card only**, max 5, z-ordered, clipped to `60,190,960,1314`. It is the cheapest, most personal mark available, and it is the one scrapbook idea worth keeping. |
| 4 | **Does `FULL PROFILE` ship at all?** It is a summary of a summary, and it is the card most likely to look like a résumé. | **Ship it**, because it is the only card that carries a bio and the only one useful in a chat/link-preview context rather than a story. Keep it at exactly four slots and never extend it — the moment it grows it becomes the "long page" the brief forbids. |
| 5 | **May photographs bleed into the 190px platform bands?** (a) yes — plates run edge to edge and off the top; (b) no — every plate is inside the safe area, giving 96px of paper on all four sides. | **(a) yes for the top and the sides, never the bottom.** A photograph entering the account-chip area is invisible to the platform's UI anyway, and full-bleed is what makes the post card look printed. The bottom stays paper because the folio owns it. |
