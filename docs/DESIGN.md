# Design

Sori is a calm, content-focused workspace for Korean immersion. These are shared
conventions; component code holds specific layouts and measurements.

## Principles

| Principle        | Practice                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Content first    | Media and Korean text have the strongest visual priority; tools appear in context.                                     |
| Low friction     | Frequent actions stay reachable; secondary controls stay unobtrusive.                                                  |
| Clear hierarchy  | Use whitespace and hierarchy instead of decoration or nesting.                                                         |
| Preserve context | Keep selection, scroll, progress and adjusted layout. Appending results must not move content; manual navigation wins. |
| Accessibility    | Visible keyboard focus, clear labels, states beyond color. Check both themes, narrow widths and application zoom.      |

## Shared shell

| Area       | Convention                                                                                                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation | Shared sidebar/sheet/tooltip components. Persisted icon-only mode with Ctrl/Cmd+B; narrow windows use a modal drawer that closes after selection.                                                                                                                               |
| Header     | Page title and mobile toggle stay visible. Header and sidebar share a background; reader back links align with the Library heading.                                                                                                                                             |
| Settings   | System/light/dark themes and app zoom (Ctrl/Cmd+Shift+Plus/Minus, reset with 0). Centered sheet with General and Dictionaries categories; narrow windows stack them. The direct route uses the same controls. YouTube features need no configuration or key.                    |
| Welcome    | Two skippable steps: local imports, optional subscriptions. Keep local use prominent, with Back and a step indicator. Search failures use a readable error with Retry, never a key prompt.                                                                                      |
| Hover      | `MediaHover.svelte` is shared by Home, Explore, Library and History; keyboard focus gets the same treatment. Library item menus stay above the overlay.                                                                                                                         |
| Cards      | Home and Explore share the YouTube card/grid and link dialog. History and Continue Watching omit channel avatars; Continue Watching is one clickable row with a muted Resume arrow and remaining time under the progress bar. Hide the section when there is no latest history. |

## Typography and color

- Use Inter for UI and Noto Sans KR for Korean reading text.
- Reuse `src/lib/components/` and the OKLCH tokens in `theme.css`; Tailwind 4,
  Lucide icons and shadcn-svelte conventions cover spacing and controls.
- Media titles use weight 500 for Latin text and 600 for Korean.
- Primary actions invert between light and dark themes with a subtle shadow;
  secondary controls use the card surface. Soft green is reserved for selections,
  progress and contextual highlights.
- Text inputs, textareas and selects use `--input`, which matches the card
  surface, with `--border` coloring their edges. Fields keep one continuous accent
  focus edge, with no outer ring or size change. Invalid fields keep their
  destructive color; buttons and links get a single keyboard-focus outline.

## Motion and feedback

- Use subtle motion to explain changes; reduced-motion preferences disable it.
- Dialogs fade and scale; keep closing content mounted until its exit animation finishes.
- Step transitions follow the navigation direction.
- Scrollbars appear on activity and fade after a short delay; nested scrollable
  areas reveal their ancestors too.
- Analysis changes layout once, then animates position with a transform — never
  animate layout padding each frame.
- Show loading, errors and empty states where the action occurs; distinguish no
  content, no matches and failed operations. Give immediate drag and drop
  previews and avoid confirmation dialogs for reversible actions.

## Adaptability

- Handle resizing, application zoom and independent reader typography without
  overlap or clipped controls.
- Reflow related controls together when space is tight.
- Text areas grow to a bounded height, then scroll. The Library editor fills its
  dialog; neither uses a manual resize handle.
- Let users adjust supporting panels while the main content stays usable.
