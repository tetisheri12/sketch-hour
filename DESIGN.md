# Sketch Hour design guide

How Sketch Hour looks, moves and reads. Read this before changing anything people see, and follow it
over any general design habit. If a change needs to break a rule here, change this file in the same commit.

The source of truth for values is the CSS: `app/assets/styles.css` (tokens, app), `site.css` (site pages),
`sketchbook.css` (home page). This file says what the tokens are for and when to use what.

---

## 1. The idea in one line

**A sketchbook page with a working tool taped into it.** The hand-drawn things (unique drawings, handwriting,
torn paper, tape) give it character; the tool itself (player, timer, buttons, fields) stays plain, quiet and exact.
Never the other way round: no hand-drawn buttons, no decorative tool chrome.

- Calm, warm and unhurried, like a life-drawing class.
- One loose, playful piece per section at most. Everything else sits straight.
- If it looks like a template, an AI site or a SaaS landing page, it is wrong.

## 2. Colour

Palette sampled from the girl-and-bird pastel. Hex values live in the CSS; roles are what matter.

| Name | Hex | Use for | Never for |
|---|---|---|---|
| Ink | `#323230` | headings, main buttons, drawings, chosen chips | large backgrounds in light mode |
| Text | `#51606f` | body text | headings |
| Text weak | `#5f6270` | captions, meta (5.6:1 on paper) | anything smaller than 12px |
| Dusk blue | `#6168b2` | handwriting (`--pen`), marks, highlights | body text |
| Link | `#4c5296` | links (passes on paper) | |
| Lavender grey | `#757692` | charts, schedule strip, progress | text on paper below 18px |
| Linen | `#f5eedb` | paper notes, soft fills | |
| Paper | `#fbf8f2` | page background | |
| Salmon | `#e27e6b` | tape, the second-button outline, small accents | **text** |
| Sage | `#b4c39a` | tape, small accents | **text** |
| Pale oak / blush | `#cfa09b` | tape, last-seconds warning | **text** |
| Brick | `#b0524a` | delete / danger only | decoration |

Rules
- Salmon, sage and blush are tape-and-accent colours. They never carry text.
- One gradient only (`--grad`: dusk blue → lavender grey → pale oak), and only on progress bars and the timer bar.
- Dark mode is a real theme, not an inversion: paper `#141519`, ink becomes `#f4f1ea`. Drawings keep a cream
  paper card (`#f3eddf`) behind them in dark mode so pencil lines still read.
- The session player is its own dark stage (`--stage-*` tokens) in both themes. Don't bring page styles into it.

## 3. Type

| Role | Font | Weight | Notes |
|---|---|---|---|
| Headings | Bricolage Grotesque | 700 | letter-spacing −0.015em, `text-wrap: balance` |
| Body, UI | Open Sans | 400 / 600 | 16px base, line-height 1.5 |
| Handwriting | Sketchhour Hand (the Sketch Hour handwriting font), Caveat fallback | 400–700 | colour `--pen` |
| Numbers | Bricolage, `tabular-nums` | 700 | clocks, stats |

Scale: 56 / 44 / 32 / 24 / 19 / 16 / 14 / 12 px (`--size-1` … `--size-tiny`).

Handwriting is for margin notes, captions on drawings, and short asides ("loosen up", "really look").
It is never used for headings, buttons, form labels or anything longer than one line.
The font has no synthetic bold (`font-weight: 400 700` on the `@font-face`); don't add `font-weight: bold` to fake it.

## 4. Space and layout

- Spacing steps: 4, 8, 12, 16, 24, 48, 96 (`--s1` … `--s7`). Use these, not new numbers.
- Content width: about 1240px max; 16px side gutter on phones (more with safe areas).
- Rows of media line up: equal bottoms, shared edges with the text column above (see the session screenshot
  and the time-lapse on the home page). Tilts are the exception, not the default.
- Phone (≤ 640): one column. Tablet upright (761–1023): the app's top bar must fit in one row, so the status
  pill shows only its dot. Nothing may make the page wider than the screen.

## 5. Surfaces

| Surface | Look | Where |
|---|---|---|
| **Print** | square corners, no border, `--print-shadow` (0 18px 40px, 12%) | screenshots, the time-lapse, drawing cards in "How a class runs" |
| **Polaroid** | white frame with a deeper bottom, small shadow, slight tilt allowed | before/after scrubbers |
| **Card** | white, radius 20px (`--r-lg`), hairline ring shadow | app panels (setup, practice log) |
| **Paper note** | real scanned paper texture, no outline | stickies / notes (being replaced with Sketch Hour's own scanned paper) |
| **Torn paper** | a Sketch Hour paper cut-out with its own drop shadow | the *one* loose element in a section |

Rules
- Prints and drawing cards: square corners, shadow, no outline. Rounded corners are for UI, not for artwork.
- Tape and clips never cover information: not the timer bar, not buttons, not text.
- Use Sketch Hour's own drawn elements (tape, clips, paper) over CSS imitations. The SVG tape, pin and checkbox in
  `img/drawings/extra-*.svg` are placeholders until his drawings arrive.

## 6. Hand-drawn assets

- Files live in `app/assets/img/drawings/`: black lines on transparent, drawn by hand for Sketch Hour.
- The page colours them through a CSS mask (`.drw` with `--src`), so a new drawing with the same file name drops
  straight in, in any theme. Name pattern: `mark-*` (arrows, underline, star), `icon-*`, `class-*`, `closing-*`, `extra-*`.
- Coloured elements (tape, clips, paper) are PNG/WebP with transparency, drawn flat and straight; tilt and shadow are
  added in CSS so one drawing can be reused at different angles.
- Drawings use the site palette (the Procreate swatches file "Sketch Hour").
- Real references: our own photos, public-domain stills, CC0/CC-BY (with credit). Not Unsplash/Pexels in bulk
  (their licences forbid building a competing library). No 3D mannequins: they look stiff.

## 7. Components

**Buttons** — the home page buttons are the standard everywhere.
- Main: ink fill, paper-coloured text, 8px corners, 44px tall, label weight 500, optional 16px line icon on the left.
- Second: transparent, 1px salmon outline, ink text.
- One main button per view. Everything else is a second button or a text link.
- Hover: the fill fades to 82% or the outline darkens. Nothing moves on hover.
- Press: `scale(0.97)` over ~160ms (see Motion).
- On touch screens every target is at least 44×44px (chips 42px tall, switches 46×28).

**Chips** (sources, durations) — plain until chosen; chosen = ink. Counts in a smaller, lighter weight.
While something is still loading show "…", never "0".

**Fields** — 1px hairline border, 10px corners, focus = link-colour border + soft 3px ring. Numbers are clamped to
their real range and the field shows the value actually used; say why in a short toast if input was changed.

**Toasts** — one line, plain words, says what happened and what to do.

**Player** — dark stage, big tabular clock, round 44px+ controls. Keyboard hints for mouse users,
"Swipe to skip · Tap to show or hide controls" on touch screens. No animation on skip, pause or pose change.

## 8. Motion

Based on Emil Kowalski's design-engineering rules (MIT, github.com/emilkowalski/skills).

- **How often decides whether it animates.** Seen many times a session (skip, pause, chip toggle, tab switch): no
  animation or a ≤150ms colour change. Occasional (toast, end screen, menus): a short entrance. Rare (first visit,
  the polaroid nudge, the time-lapse): can take longer because it explains something.
- **Never animate keyboard actions.**
- Durations: press 100–160ms, hover/colour 100–150ms, popovers 150–250ms, toasts/sheets up to 400ms.
  Exits faster than entrances.
- Easing: `cubic-bezier(0.23, 1, 0.32, 1)` for things entering; `ease` for colour; never `ease-in` for UI.
- Entrances start at `opacity: 0; scale(0.95)`, never `scale(0)`.
- Animate only `transform` and `opacity` (the clip-path scrubbers are the deliberate exception).
- Name the properties in `transition`; never `transition: all`.
- Hover effects go inside `@media (hover: hover) and (pointer: fine)` so taps on iPad don't leave buttons stuck in hover.
- `prefers-reduced-motion`: remove movement, keep opacity/colour. Videos don't autoplay; show the poster.

## 9. Words

- Short, plain, friendly. Say what happens, not how clever it is.
- Sentence case everywhere. No exclamation marks in the UI.
- Handwritten notes are lowercase asides ("one minute, start to finish").
- Don't promise what isn't true (privacy page: no tracking until there is; then say exactly what).

## 10. Accessibility

- Text contrast ≥ 4.5:1 (large ≥ 3:1) in both themes. Check `--text-weak` and handwriting on paper.
- Every control has a name (sliders get `aria-label`, icon buttons get labels).
- Decorative drawings are `aria-hidden="true"` / `alt=""`.
- Focus is always visible.

## 11. Not done yet (the code still differs from this guide)

- App and site-page buttons still use the older style (10px corners, grey outline, label 600); the home page has the standard.
- Buttons press with `translateY(1px)` instead of `scale(0.97)`.
- Hover effects are not yet inside the `(hover: hover) and (pointer: fine)` query.
- Stickies and the tape/pin/checkbox are placeholders until the hand-drawn paper and tape arrive.

## 12. Checklist before shipping a visual change

1. Light and dark mode both checked.
2. 375px phone, 810px upright iPad, 1280px desktop: no sideways scroll, nothing cut off.
3. Touch: targets ≥ 44px, no hover-only information.
4. No new colours, sizes or spacings outside the tokens.
5. At most one loose/tilted element in the section; tape covers nothing important.
6. Motion follows section 8; reduced-motion checked.
