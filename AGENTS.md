# Sori

Local-first Korean immersion desktop app: Electron + Svelte renderer, Rust core
via napi-rs, with SQLite for local data. Product scope is in `docs/PRODUCT.md`;
ownership, data flow and invariants are in `docs/ARCHITECTURE.md`.

## Documentation

Read only the documentation relevant to the task. Treat these documents as the
documentation index and source of truth; inspect other files when needed.

- `README.md` — overview, capabilities, install caveats and limitations.
- `docs/PRODUCT.md` — scope, user workflows and online features.
- `docs/ARCHITECTURE.md` — ownership, data flow, invariants and persistence.
- `docs/PROJECT_STRUCTURE.md` — repository and module layout.
- `docs/DESIGN.md` — UI principles and shared practices.
- `docs/USAGE.md` — user controls and optional online features.
- `DEVELOPING.md` — setup, build commands and testing.
- `CONTRIBUTING.md` — contribution workflow and conventions.
- `docs/RELEASING.md` — CI artifacts and release packaging.

## Svelte tooling

- For Svelte/SvelteKit tasks, use `list-sections` and `get-documentation` to
  consult relevant official docs.
- Use `svelte-code-writer` and `svelte-core-bestpractices` when working with
  Svelte code.
- Always run `svelte-autofixer` before finishing Svelte code changes; resolve
  reported issues.
- Use `svelte-file-editor` for focused component authoring or review when
  appropriate.
- Only use `playground-link` for standalone snippets, never project files.

## Working rules

- Inspect affected code and follow established patterns.
- Prefer existing components, utilities and dependencies over introducing new ones.
- Ship the simplest complete solution; avoid expanding the task's scope.
- Native commands require a `platform.invoke` case, a preload allowlist entry
  and an Electron main handler.
- Core commands fall through to `core:invoke`; unrecognized commands fail in
  the Rust core. See `docs/ARCHITECTURE.md`.
- Never silently reset a library; tests use temporary databases only.
- Never present placeholders as finished functionality.
- Run relevant checks and report changes, validation and known limitations.
- When a lint rule cannot be satisfied, stop and ask; never add a lint-disable
  comment.
- Update documentation when behavior changes, except DESIGN.md. Describe
  current behavior, requirements and interfaces; omit project history,
  migration narratives and comparisons with previous implementations.
- Update DESIGN.md only when a global rule changes (a scale value, a token, a
  shared component spec, the page container) or when explicitly ask. Never
  document a specific screen, feature or one-off layout there; put that in a
  code comment next to the code, or don't document it.
- Before adding a line to DESIGN.md, ask: "would this still be true if this
  screen were deleted?" If not, it doesn't belong.
- If a design seems to need a size, weight or color outside the type roles, stop and ask. Describe the case and propose options; do not improvise.
- Text roles are set on the element that owns the text, never on a wrapper.
