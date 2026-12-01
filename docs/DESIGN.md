# Design

Sori is a calm, content-focused workspace for Korean immersion. Reading and
watching should feel comfortable for long sessions, with learning tools close
at hand. This guide defines shared principles; component code holds specific
layouts and measurements.

## Content first

- Give media and Korean text the strongest visual priority.
- Reveal analysis, definitions, and vocabulary tools in context.
- Keep frequent actions easy to reach and secondary controls unobtrusive.
- Use clear hierarchy and whitespace; avoid unnecessary decoration and nesting.

## Consistency

- Reuse `src/lib/components/` and the OKLCH tokens in `theme.css`.
- Use Tailwind 4, Lucide icons and shadcn-svelte conventions for consistent
  spacing, typography, colors and control behavior.
- Use Inter for UI and Noto Sans KR for Korean reading text by default.
- Design light and dark themes together, with comfortable line height and contrast.
- Primary actions use dark buttons with light text in light mode and the inverse
  in dark mode, with a subtle shadow. Secondary controls use the card background.
  Reserve soft green for selections, progress and contextual highlights.
  Continue Watching is one clickable row with a muted Resume arrow beside the
  title. Hover and keyboard focus highlight the row and reveal the thumbnail's
  play overlay.
- Media titles use weight 500 for Latin and 600 for Korean text. Shared inputs
  and search buttons use the contrasting card surface.

## Shared shell

The shell uses shared Svelte sidebar, sheet and tooltip components.
Desktop navigation supports a persisted icon-only mode and Ctrl/Cmd+B; narrow
windows use a modal navigation drawer that closes after selecting a page.
The header keeps the page title and mobile navigation toggle in view. Header and
sidebar share a background; reader back links align with the Library heading.
Navigation labels are not text-selectable; search inputs remain selectable.

Settings provides system/light/dark themes and application zoom.
Ctrl/Cmd+Shift+Plus/Minus changes zoom; Ctrl/Cmd+Shift+0 resets it. Shell height
accounts for application zoom so footer controls remain reachable. Settings
opens over the current page in a centered sheet with General, Dictionaries and
Connections categories. Categories move above the controls in narrow windows;
each category scrolls independently. The direct Settings route uses the same
controls. Home and Explore share channel management in a dialog.

First-launch welcome uses a centered dialog with three steps: local imports,
optional YouTube API-key setup, and subscriptions. Imports keep welcome open; skipping or finishing dismisses
welcome. Keep local use prominent and online
setup skippable, with Back and a visible step indicator.
Next and Back slide and fade the step content in the direction of navigation,
with a gentle height adjustment. Controls remain outside the sliding content;
reduced-motion preferences switch steps instantly.
Shared dialogs and their backdrops fade over 180 ms on opening and closing.
Centered dialogs also grow slightly on open and shrink on close. Keep closing content mounted
until the exit animation finishes; reduced-motion preferences disable these effects.

Home, Explore and Library share `MediaHover.svelte` for thumbnail dimming, gentle artwork
zoom and the scale-in play/read badge. Keyboard focus reveals the same treatment;
Home and Explore also share their YouTube card/grid and link dialog.
Library item menus remain above the overlay and hold it open. Reduced-motion
preferences disable these transitions.

YouTube grids show three columns on wide windows, two below 1000px and one below
600px. Cards place a circular channel avatar beside the title and channel/metadata
block. Views and relative posting dates share a spaced row with the channel name,
wrapping when needed. History and Continue Watching omit channel avatars; Continue
Watching also omits views/dates and keeps the remaining time below the full-width
progress bar. Hide that banner for absent or completed latest history.

## Adaptability

- Support window resizing, application zoom, and independent reader typography
  without overlap or clipped controls.
- Reflow related controls together when space is tight.
- Reveal scrollbars while scrolling or moving the pointer over scrollable content;
  fade them in over 120 ms and out over 280 ms after 700 ms of inactivity.
  Reduced-motion preferences disable the fade. Nested scrollable areas reveal their own
  scrollbars and those of their scrollable ancestors.
- Text areas grow with their contents up to a bounded height, then scroll.
  The Library text editor fills its dialog's available space. Neither uses a
  manual resize handle.
- Let users adjust supporting panels while keeping the main content usable.
- Keep media zoom independent of the surrounding interface.

## Preserve context

- Retain selection, scroll position, progress, and user-adjusted layout where
  appropriate.
- Opening learning tools should preserve the user's playback state.
- Appending results must not move existing content or reset the user's position.
- Respect manual navigation; automatic scrolling should not fight the user.

## Feedback and control

- Show loading, errors, and empty states where the action occurs.
- Distinguish no content, no matches, and a failed operation.
- Give immediate feedback for actions, including clear drag and drop previews.
  Dictionary tabs use the raised card/shadow treatment from Settings reordering;
  neighboring tabs slide horizontally into the vacated space.
- Use subtle motion to explain changes without distracting from the content.
  Opening/closing analysis updates content layout once, then animates its visual
  position with a transform. Do not animate layout padding each frame; honor
  reduced-motion preferences.
- Avoid confirmation dialogs for reversible actions.

## Focus styles

Text inputs, textareas and selects share one continuous accent focus edge: a
border color and inset stroke, with no outer outline or ring and no size change.
Invalid fields keep their destructive color. Buttons and links use a single
keyboard-focus outline; shared controls do not add a second ring on top.

## Accessibility

- Support keyboard navigation with visible focus and clear control labels.
- Provide hover, pressed, and disabled states without relying on color alone.
- Keep text legible and interactive targets comfortable to use.
- Check changed flows in both themes, at narrow widths, and with application zoom.
