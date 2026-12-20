# Design

Sori is a sage canvas with white surfaces, green used sparingly; content is loud and chrome is quiet.

These rules apply to every screen and component. Tokens live in
`src/theme.css`; Tailwind exposes them in `src/app.css`.

## Scales

All scale values use even pixels; odd values and in-between font weights are
not part of the system. Exemptions from the even-number rule: 1px borders,
hairlines, dividers and focus outlines. No other values are exempt. A missing
value is added to the scale and token layer before use; arbitrary bracket
utilities and ad-hoc CSS numbers are not introduced. When a value falls
between two scale steps, spacing rounds up and font sizes use the step matching
the element's role (caption, body, title).

### Spacing — padding, margin, gap, offsets

| px  | Tailwind step | Use                                   |
| --- | ------------- | ------------------------------------- |
| 2   | `0.5`         | Micro badge vertical padding          |
| 4   | `1`           | Tight icon/text gap                   |
| 8   | `2`           | Standard inline gap, compact padding  |
| 12  | `3`           | Input padding, control gap            |
| 16  | `4`           | Card padding, standard gap            |
| 24  | `6`           | Section gap, grid gap, page padding-y |
| 32  | `8`           | Page gutter, large padding            |
| 48  | `12`          | Page section break, large padding     |
| 64  | `16`          | Display spacing                       |

## Type

UI text uses Inter (`--font-ui`); Korean reading text uses Noto Sans KR
(`--font-korean`); mixed titles use `--font-mixed`.
Text is styled by role. A role fixes size, line height, weight and color
together, and components use the role utility instead of picking values.

### Roles

| Role                  | Utility                   | Size / line height                 | Weight | Color                                             |
| --------------------- | ------------------------- | ---------------------------------- | ------ | ------------------------------------------------- |
| Display prompt        | `type-display`            | 32 / 40                            | 600    | `--foreground`                                    |
| Large prompt          | `type-prompt`             | 28 / 36                            | 600    | `--foreground`                                    |
| Page / dialog title   | `type-title`              | 18 / 24                            | 600    | `--foreground`                                    |
| Large dialog title    | `type-title-lg`           | 24 / 32                            | 600    | `--foreground`                                    |
| Content display       | `type-content-display`    | 32 / 40                            | 500    | `--foreground`                                    |
| Content heading       | `type-content-heading`    | 24 / 32                            | 500    | `--foreground`                                    |
| Content title         | `type-content-title`      | 18 / 24                            | 500    | `--foreground`                                    |
| Content card title    | `type-content-card-title` | 16 / 24                            | 500    | `--foreground`                                    |
| Emphasised body       | `type-body-lg`            | 16 / 24                            | 400    | `--foreground`                                    |
| Body                  | `type-body`               | 14 / 20                            | 400    | `--foreground`                                    |
| Media title           | `type-media-title`        | 14 / 20                            | 500    | `--foreground`                                    |
| Button / menu item    | `type-button`             | 12 / 16                            | 400    | `--foreground`                                    |
| Label / small heading | `type-label`              | 12 / 16                            | 500    | `--foreground`                                    |
| Meta / helper         | `type-meta`               | 12 / 16                            | 400    | `--muted-foreground`                              |
| Eyebrow               | `type-eyebrow`            | 12 / 16, uppercase, tracking 0.1em | 500    | `--muted-foreground` (`--foreground` on `--hero`) |
| Micro badge           | `type-micro`              | 10 / 16                            | 500    | per badge                                         |
| Hint                  | `type-hint`               | 10 / 16                            | 400    | `--muted-foreground`                              |
| Small input           | `type-input-sm`           | 12 / 16                            | 400    | `--foreground`                                    |
| Wordmark              | `type-wordmark`           | 18 / 24                            | 700    | `--foreground`                                    |

Input text is `type-body` on desktop and `type-body-lg` on touch widths;
compact inputs (settings number fields, embedded-tab add row) use
`type-input-sm` instead.
Weight 600 is reserved for the main header dividers: the page title,
dialog titles (including the large dialog title) and display prompts.
Section headings, content titles, media titles, labels and badges use
weight 500; button, hint and body text use 400. The brand wordmark
(`type-wordmark`) is the only text at weight 700.

Colour may be overridden with a colour token for state or surface:
destructive errors, muted body text, inverted tooltips, on-hero labels
and per-badge colours. Size, line height and weight come from the role;
override colour only. Interactive state (selected, active, current,
hover) may also change weight to 500 on top of the resting role.

### Hierarchy rules

- A child differs from its parent by at least one of: one size step, weight,
  or color. A child never repeats its parent's role.
- Within one component, rank reads top to bottom: title, body, meta. Two
  adjacent levels never share size, weight and color.
- Secondary text (counts, subtitles, timestamps, helper text) always uses
  `type-meta`: smaller than the body beside it and muted.
- Text roles are set on the element that owns the text, never on a wrapper
  that children inherit from.
- Main header dividers are 600; buttons, hints and body text are 400;
  section headings, content titles and prompts are 500 (the content-*
  roles). A title is never the same weight as the body at the same size.
- Color never carries rank alone; size or weight changes with it.

### Scale

Sizes and weights outside these tables are not part of the system; the role
table above decides which one applies.

| Size | Line height |
| ---- | ----------- |
| 10px | 16px        |
| 12px | 16px        |
| 14px | 20px        |
| 16px | 24px        |
| 18px | 24px        |
| 20px | 28px        |
| 24px | 32px        |
| 28px | 36px        |
| 32px | 40px        |

| Weight | Tailwind        |
| ------ | --------------- |
| 400    | `font-normal`   |
| 500    | `font-medium`   |
| 600    | `font-semibold` |
| 700    | `font-bold`     |

The 20px step is reserved for display body and video titles in the Watch
workspace; it is not a general-purpose heading size.

### Radius

| Radius | Use                                               |
| ------ | ------------------------------------------------- |
| 8px    | Media duration badges on covers                   |
| 10px   | Buttons, select triggers, menus, menu items       |
| 12px   | Inputs, textareas, nav items, media covers, cards |
| 20px   | Highlight/hero panels, dialogs, sheets            |
| full   | Avatars, badges/pills, progress bars              |

### Control heights

| Height | Use                                                 |
| ------ | --------------------------------------------------- |
| 24px   | `xs` button, `icon-xs` button                       |
| 32px   | `sm` button, `icon-sm` button, compact controls     |
| 36px   | Default button/icon button, input, select, nav item |
| 40px   | `lg` button, `icon-lg` button                       |
| 48px   | Large menu item                                     |

### Color tokens

| Role                | Token                                                      | Utility / use                                        |
| ------------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| Canvas              | `--background`                                             | `bg-background`; sage-tinted light / near-black dark |
| Chrome              | `--sidebar`                                                | `bg-sidebar`; sidebar and header                     |
| Surfaces            | `--card`, `--input`                                        | `bg-card`, `bg-input`; white / dark surface          |
| Soft green surfaces | `--hero`, `--chip`, `--sidebar-selection`, `--accent-soft` | Highlight panels, tracks, active selection           |
| Ink                 | `--foreground`, `--muted-foreground`                       | Primary text, secondary/meta text                    |
| Lines               | `--border`, `--sidebar-border`                             | Hairline borders                                     |
| Primary             | `--primary`, `--primary-foreground`                        | Inverted ink for primary actions and count badges    |
| Green accents       | `--dashboard-accent`, `--dashboard-progress`, `--accent`   | Media marks/type labels, progress fill, focus edge   |
| Hover               | `--neutral-hover`                                          | Neutral hover fill                                   |
| Destructive         | `--destructive`                                            | Errors, destructive actions                          |

Colors are never hard-coded in components. A new color is added as a token to
both `:root` and `:root.dark` in `src/theme.css`; `.dark` on `<html>` drives the
swap.

## Components

### Card

| Property      | Spec                                                                   |
| ------------- | ---------------------------------------------------------------------- |
| Surface       | `--card`; highlight variant uses `--hero` fill and `--chip` border     |
| Border/radius | Hairline `--border`; 12px (highlight variant 20px)                     |
| Padding/gap   | 24px padding, 16px gap (highlight variant 24px 24px 32px)              |
| Type          | Title 16px/24px at 500; body 14px/20px at 400; meta 12px/16px muted    |
| State         | No lift or hover transform; interactive children own their hover/focus |

### Button

| Property | Spec                                                                                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Base     | Inline-flex centered, gap 8px, radius 10px, height 36px, padding-x 12px, 12px/16px at 400, icon 16px                                                                                     |
| Sizes    | `xs` 24px (padding-x 8px, icon 12px); `sm` 32px; default 36px; `lg` 40px; icon 24/32/36/40px                                                                                             |
| Variants | default `--primary`/`--primary-foreground` + `shadow-xs`; outline `--card` + `--border`; ghost transparent with `--neutral-hover`; destructive `--destructive` tint/text; link underline |
| States   | Disabled opacity 50; focus 2px `--accent` outline, offset 2px; active press without layout shift                                                                                         |

### Input

| Property       | Spec                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| Geometry       | Height 36px, radius 12px, padding-x 12px; leading icon 16px with 32px left padding                      |
| Surface/border | `--input` fill with hairline `--border`                                                                 |
| Type           | 14px/20px at 400; mixed-script text uses `--font-mixed`; placeholder `--muted-foreground`               |
| Focus          | `--accent` border plus inset accent edge; no outer ring and no size change; invalid `--destructive`     |
| Textarea       | Same surface/radius; 12px padding; 14px/20px; grows to a bounded height, then scrolls; no resize handle |

### Nav item

| Property | Spec                                                                                                |
| -------- | --------------------------------------------------------------------------------------------------- |
| Geometry | Height 36px, radius 12px, padding-x 12px, gap 8px, icon 16px; nav group inset 16px                  |
| Type     | 12px/16px; 400 inactive, 500 active                                                                 |
| State    | Hover/active fill `--sidebar-selection`; text/icon `--foreground`; no green label                   |
| Badge    | Count pill 10px/16px at 500, `--primary` fill, `--primary-foreground`, padding 2px 8px, full radius |
| Shell    | Sidebar 208px (`13rem`), `--sidebar` background, hairline `--sidebar-border`; collapsed rail 48px   |

### Eyebrow label

| Property | Spec                                                              |
| -------- | ----------------------------------------------------------------- |
| Type     | 12px/16px at 500, uppercase, tracking 0.1em                       |
| Color    | `--muted-foreground` on canvas; `--foreground` on `--hero` panels |
| Layout   | Own line; all-caps text only, no sentence punctuation             |

### Progress bar

| Property | Spec                                                                       |
| -------- | -------------------------------------------------------------------------- |
| Height   | 4px on media covers; 8px in panels/hero rows                               |
| Color    | `--dashboard-progress` fill; `--chip` track (transparent over artwork)     |
| Shape    | Full radius; width is percent progress; no looping animation               |
| A11y     | `progressbar` role with value min/max, or native `<progress>` with a label |

### Media card

| Part             | Document                                                                                                                                      | Video                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Fixed width      | 220px                                                                                                                                         | 340px                                                                     |
| Cover            | 3:4, radius 12px, `--hero` fill, watermark initial, type badge top-left 10px/16px at 500 on `--card` in `--dashboard-accent`, padding 2px 8px | 16:9, radius 12px, black/`--chip` fill, thumbnail contained               |
| Cover state      | Shared hover overlay and focus ring; 4px progress track at the cover bottom                                                                   | Shared hover overlay; 4px progress track at the cover bottom when started |
| Caption (shared) | Margin-top 8px; title 14px/20px, weight 500, 2-line clamp; metadata margin-top 4px, 12px/16px `--muted-foreground`                            | Same caption block as document: title plus time/watched/not-started meta  |
| Shelf            | Auto-fill grid, 24px column and row gaps; narrow widths reflow to two document columns and one video column                                   | Same gaps as document shelf                                               |
| Actions          | Top-right overlay, 32px `icon-sm` button revealed on hover/focus-within; menu stays above overlay                                             | Same as document                                                          |

## Page layout

One shared page container renders both the header inner row and every standard
page body, so the content's left edge is identical on every standard page.

| Part      | Spec                                                                                                                         |
| --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Container | `max-width: 1592px`, `margin-inline: auto`                                                                                   |
| Gutters   | 32px sides, 24px top/bottom; 16px sides below 640px                                                                          |
| Header    | 56px sticky, `--sidebar` background, hairline bottom border; inner row uses the same container and gutters                   |
| Page body | Page title lives in the header; body starts with its toolbar or first section; 24px section gap                              |
| Sidebar   | 208px (`13rem`), `--sidebar` background, hairline right border; 48px collapsed rail; modal drawer on narrow windows          |
| Rule      | Page-local max-widths, centered page wrappers and different gutters are not used; the shared container is the only page edge |

Layout widths get a named token; scale values never use arbitrary brackets.

## Immersive screens

Reader and Watch may use their own layouts for the reading column, video stage
and analysis sidebar. They are exempt only from the shared page container;
scales, tokens and component specs still apply.

| Item             | Rule                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Analysis sidebar | One width constant, `--analysis-sidebar-width: 500px`; the sidebar width and Reader/Watch reserved padding both reference it |
| Layout scope     | Reader and Watch arrange their own workspace; all other rules remain in force                                                |

## New screen = copy its closest sibling

A new screen copies its closest existing sibling's geometry, type, radius,
spacing, states and tokens. Only genuinely different properties change.

| Building block          | Copy                                               |
| ----------------------- | -------------------------------------------------- |
| Page chrome and title   | `AppShell` header + shared page container          |
| Media shelves and cards | Media card / feed video card + shared `MediaHover` |
| Forms and dialogs       | `Sheet`, `Button`, `Input`, `Select`               |
| Lists and rows          | `WordCard`, `HistoryRow` patterns                  |
| Tokens                  | `src/theme.css` + `src/app.css` utilities          |

A missing value is added as an even step to the scales above and the token
layer in both themes; one-off values are not invented.

## Interaction rules

| Topic    | Rule                                                                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Green    | Used only for progress fill, media marks/type labels, focus edge and soft-green surfaces; never for chrome or body copy                                       |
| Focus    | 2px `--accent` outline, offset 2px on buttons/links/nav; inputs use an inset accent edge instead                                                              |
| Motion   | Subtle 150–200ms ease; disabled under `prefers-reduced-motion`; dialogs fade/scale and stay mounted until exit; transforms are animated, never layout padding |
| Feedback | Loading, errors and empty states appear where the action occurred; no content, no matches and failure are distinguished                                       |
| Context  | Appending results does not move content; selection, scroll and progress are preserved; manual navigation wins; reversible actions do not confirm              |

## Verification checklist

- [ ] Light and dark themes: tokens only, no hard-coded colors, readable contrast.
- [ ] Narrow widths (including 390px and 640px): header toggle and sidebar drawer work; shelves reflow; no overlap or clipping.
- [ ] App zoom (80%, 100%, 125% via Ctrl/Cmd+Shift+Plus/Minus/0): `--app-height` layouts hold; no clipped controls or drifted edges.
- [ ] Shared container: header title/search/back link and page content align at the same left edge on every standard page.
- [ ] Scales: controls, gaps, type, line heights, radii and weights match the tables; default controls measure 36px, compact 32px; lint enforces the scales (`npm run lint` rejects scale arbitrary values and the 1.5/2.5/3.5 spacing steps; `npm run lint:css` rejects odd and fractional scale px values).
- [ ] States: hover, focus, active, disabled and selected work in both themes; reduced motion disables animation.
- [ ] `npm run check` and `npm run build` pass.
