---
version: beta
name: Digital Depot — workshop tool
description: |
  Digital Depot is a job tracker for Malaysian body-and-paint workshops (bengkel).
  It is used on phones in bright workshop light by owners, workers and customers,
  so it follows Apple's iOS conventions people already know: grouped grey
  background, white cards, large titles, bottom sheets and the phone's own font.
  Apple blue for actions and progress; floating white cards; one coloured app-style
  icon per page. Status colours in text only ever mean money or time.
  Nothing decorative may cost speed on a cheap phone.
  Tokens live in tailwind.config.js; shared component classes live in src/index.css.

colors:
  primary: "#0068D6"
  primary-deep: "#0055B3"
  on-primary: "#ffffff"
  ink: "#1D1D1F"
  body: "#2C2C2E"
  charcoal: "#424245"
  mute: "#67676C"
  ash: "#6A6A6F"
  stone: "#AEAEB2"
  canvas: "#F5F5F7"
  surface-bone: "#EDEDF0"
  surface-card: "#ffffff"
  surface-dark: "#2C2C2E"
  surface-deep: "#1C1C1E"
  on-dark: "#F5F5F7"
  on-dark-mute: "rgba(245,245,247,0.72)"
  hairline: "#E5E5EA"
  hairline-strong: "#1C1C1E"
  divider-dark: "rgba(245,245,247,0.14)"
  success: "#146C45"
  warning: "#B45309"
  danger: "#B91C1C"

typography:
  display-hero:
    fontFamily: system (San Francisco / Roboto)
    fontSize: clamp(40px, 4.8vw, 67px)
    fontWeight: 700
    lineHeight: 1.02
    letterSpacing: -0.01em
  display-page:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 34px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.01em
  title:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 16px–20px
    fontWeight: 700
    lineHeight: 1.3
  figure:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 24px–30px
    fontWeight: 700
    lineHeight: 1
    fontFeature: tabular-nums
  body-md:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.5
  body-lg:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 13px
    fontWeight: 600
    lineHeight: 1.35
  kicker:
    fontFamily: system (San Francisco / Roboto)
    fontSize: 15px
    fontWeight: 500
  plate:
    fontFamily: system (San Francisco / Roboto)
    fontWeight: 700
    letterSpacing: 0.04em
    textTransform: uppercase

rounded:
  sm: 6px
  md: 10px
  lg: 16px
  xl: 14px
  2xl: 22px
  full: 9999px

components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    hover: "{colors.primary-deep}"
    rounded: "{rounded.full}"
    minHeight: 44px
  button-on-dark:
    backgroundColor: "#ffffff"
    textColor: "{colors.ink}"
    use: primary action on surface-deep bands (landing close, footer)
  button-secondary:
    backgroundColor: "{colors.surface-bone}"
    textColor: "{colors.ink}"
    border: none
  button-advance:
    backgroundColor: primary at 10%
    textColor: "{colors.primary}"
    border: 1px solid primary at 25%
  segmented-control:
    track: rgb(118 118 128 / .12), {rounded.xl}
    selected: white thumb, {colors.ink} text, shadow-thumb
  card:
    className: .card
    backgroundColor: "{colors.surface-card}"
    rounded: "{rounded.2xl}"
    shadow: shadow-card (soft, two layers); no border
  app-icon:
    className: .app-icon + .tone-*
    note: white lucide icon on a rounded square with a soft top-to-bottom gradient; one tone per page (src/lib/pages.js)
  text-input:
    backgroundColor: "{colors.canvas}"
    border: 1px solid {colors.hairline}
    focus: border {colors.primary} + 2px ring primary at 20%
  plate:
    className: .plate
    backgroundColor: "{colors.ink}"
    textColor: "#ffffff"
    typography: "{typography.plate}"
    note: sized in em, so `plate text-2xl` / `plate text-[13px]` scale the whole chip
  status-badge:
    className: .pill + .pill-red | .pill-amber | .pill-green | .pill-blue | .pill-purple | .pill-gray
    note: a dot and a word on a light tint, no border; unpaid red, deposit amber, paid green
  info-callout:
    backgroundColor: primary at 5%
    border: 1px solid primary at 20%
  sidebar:
    backgroundColor: "#FBFBFD"
    item: "{colors.charcoal}"
    item-active: primary at 10%, {colors.primary} text
---

## Overview

The interface should feel like a well-made workshop tool, not a startup landing
page. It digitises the paper job card that hangs on a car in the bay, so it
keeps number plates that look like number plates. Everything else behaves like
the apps that came with the phone.

## Colour

- **Blue (`primary`)** is the only action colour. Use it for primary actions,
  progress (stage bar), links, selected-but-not-final states and informational
  callouts. It is deliberately not red, amber or green.
- **Status colours carry meaning, never decoration.** Red = unpaid, overdue,
  destructive, error. Amber = deposit / partly paid, stale, warning. Green = paid,
  ready, success. Do not use them for text emphasis or categories.
- **Icon tones** (`.tone-*`) belong to the white-on-colour app icons and the dots in
  filters. Each page owns one tone, listed once in `src/lib/pages.js`; it helps people
  recognise a page and never replaces its name.
- **Neutrals** are Apple's system greys. `canvas` is the page,
  `surface-card` (white) holds content, `surface-bone` is for insets and tracks.
- **Dark bands** (`surface-deep`: footer, closing CTA, auth panel) use
  light buttons and light focus rings; blue on near-black is too dark to read.
- Categories (expense types, EPF/SOCSO/EIS) are told apart by their label, not
  by colour — use the neutral chip (`bg-surface-bone text-charcoal`).

### Contrast

Text colours are chosen to meet WCAG AA (4.5:1) on the surfaces they sit on.
Rules that keep it so:

- Red text is `red-700`, amber text is `amber-700` (`amber-800` on `canvas`),
  green text is `badge-success`. `red-500/600` and `amber-500/600` are for icons only.
- White text needs a background at least as dark as `red-600`, `amber-700`,
  `emerald-700`, `badge-success` or `primary`.
- `ash` is the lightest colour allowed for readable text; `stone` is for
  borders, disabled fills and decoration only.
- On dark bands, text is `on-dark` at 60% opacity or more.

## Typography

- **The phone's own font** everywhere: San Francisco on Apple devices, Roboto on
  Android. Bold for titles and figures, medium/semibold for controls. Numbers use
  tabular figures (set globally on `body`).
- **System monospace** — only for literal codes (invite codes, URLs, IC/EPF
  numbers, SQL).
- `.page-kicker` is a small grey line above a large title, in sentence case.

## Number plates

Malaysian plates are white characters on black. Any vehicle identifier is set
with the `.plate` class (`src/index.css`), which draws the plate chip in em units
so it scales with the text size it is given. Plates are the fastest way for a
worker to match a card to a car, so keep them prominent on job cards.

## Shape and depth

Cards (`.card`) are white with a soft shadow and no border; `hairline` only separates
rows inside a card. Buttons are pills, inputs and tracks 14px, cards 22px. Dialogs are bottom sheets on phones
(`.sheet` inside `.sheet-backdrop`) and centred from `sm` up. Gradients are for `.app-icon` only; no glows or textures.

## Patterns

The app is used one-handed in a workshop, so the common path is short and the
rare path is one level down.

- **Navigation.** Sidebar on desktop; on phones a bottom tab bar (`.app-tabbar`)
  with the same five pages. Portal, tutorial, feedback, language and logout
  live in the menu drawer. Every page opens with `PageHeader`: a card
  with the page's icon, where you are, title, one line of help and the actions.
- **Primary action.** One per screen. On phones the dashboard's "Kerja Baru" is
  a floating `.fab` above the tab bar.
- **Filtering.** Tap-to-filter summary cards (`Stat` in `ui.jsx`) feed a single
  filter state shared with the chip row (`.chip`, `.chip-on`). A two-way
  choice (Aktif/Selesai, Walk-in/Booking, page tabs) is a `.segmented` control.
- **Job card.** Facts in fixed positions (`.job-facts`), one advance button,
  secondary actions in the bottom bar (`.job-card-actions`). Destructive
  actions are never on the card; delete lives inside the edit form.
- **Feedback.** Never `alert()` / `confirm()`. Use `useNotify()` from
  `src/context/NotifyContext.jsx`: `toast.success/error/info` for results and
  `await confirm({ title, message, tone: 'danger' })` before anything
  irreversible. Plan limits go through `usePlanGate()`, which offers the
  upgrade (`/settings#langganan`).
- **Forms.** Group long forms into titled `.form-section`s, mark required
  fields with `*`, link every visible label to its field (`htmlFor`/`id`),
  and give label-less fields (search, inline edits) an `aria-label`.

## Speed on phones

The app must stay smooth on a cheap Android phone with hundreds of jobs.

- Long lists go through `useBatches` (20 at a time, more on scroll), and filter
  text through `useDeferredValue` so typing never waits for the list.
- `.job-card` uses `content-visibility: auto`; keep it on any repeated card.
- Photos in lists are `loading="lazy" decoding="async"`, and are shrunk to 1600px
  before upload (`src/lib/storage.js`).
- No `backdrop-filter`, no `transition-all`. Animate `transform` and `opacity` only.
- Workflows longer than six stages show a one-line progress bar, not circles.
- Everyday touch targets are at least 44px; `:hover` styles apply only where a mouse exists.

## New features and the guide

`src/lib/guide.js` is the one list behind the Guide page (`/guide`) and the walkthrough
that "Cara guna" starts on every page. When a page gains something people must learn,
add a step there, its two texts in `i18n.js`, and a `data-tour` name on the element it
points at. For news, also change `NEW_FEATURES` and raise `WHATS_NEW`: the dashboard
then points everyone to the guide once. `tests/guide.test.mjs` catches a missing part.

## Do and don't

- Do keep one accent. If two blue elements compete, make one secondary.
- Do reserve red/amber/green for money and time states — not payment methods,
  categories or icons.
- Do use `.plate` for plates, `.ui-primary` / `.ui-secondary` for buttons.
- Don't invent a new tone or put an app icon on every row; use them for pages and headline figures.
- Don't use emoji as UI icons — use lucide-react icons.
- Don't add web fonts; the system font is instant and already looks native.
