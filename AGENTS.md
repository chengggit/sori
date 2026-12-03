# Sori

Local-first Korean immersion desktop app built with Electron, Svelte and Rust.
Users import TXT/PDF documents and local videos, read or watch them, analyze
Korean words with Kiwi, and save vocabulary with meanings and source context.
Reading, local playback, analysis, vocabulary and progress work offline without
AI, an account or a remote server.

Optional online features include dictionary lookups, embedded dictionary websites,
YouTube playback, search, subscriptions and captions. YouTube search/discovery is
keyless and best-effort, owned by the Rust scraper; caption listing and fetching
run in Electron main via `youtube-transcript-plus`, with validation and cache in
Rust.
SQLite stores library records, vocabulary, progress, transcripts and service
settings. Managed PDFs and thumbnails live in the library directory; imported
videos stay at their source paths. See `DEVELOPING.md` for platform data paths.

## Read before changing code

- `DEVELOPING.md` — setup, build commands, and testing.
- `CONTRIBUTING.md` — contribution workflow and conventions.
- `docs/PRODUCT.md` — scope and user workflows (product source of truth).
- `docs/ARCHITECTURE.md` — ownership, data flow, and constraints.
- `docs/DESIGN.md` — UI principles and shared practices.
- `docs/USAGE.md` — user controls and optional online features.
- `docs/RELEASING.md` — CI artifacts and release packaging.

Read relevant existing files; do not assume missing documentation exists.

## Ownership

| Layer    | Responsibility                                                    |
| -------- | ----------------------------------------------------------------- |
| Svelte   | Presentation and interaction (`src`)                              |
| Electron | Window lifecycle, protocol handlers, native dialogs, preload IPC  |
| Rust     | Application logic, persistence, media/dictionary/YouTube services |
| napi-rs  | JSON command bridge between Electron main and the Rust core       |
| Kiwi     | Korean morphological analysis and tokenization                    |
| SQLite   | Local application data                                            |

## Working rules

- Ship the simplest complete solution; work on one feature at a time.
- Inspect affected code and follow established patterns.
- Reuse components, utilities, and dependencies. Keep logic out of presentation.
- UI code calls `platform` (`src/platform.ts`), never Electron or Node directly.
  Native-only commands also need a case in the `platform.invoke` switch; anything
  unlisted falls through to `core:invoke` and fails there as an unknown command.
- Keep fallible operations in the `{ ok, data, error }` envelope.
- One owner per data store: SQLite lives only in Rust.
- Keep long filesystem, network, analysis and media jobs off the UI path.
- Imported files and local SQLite data remain authoritative.
- Never silently reset a library; tests use temporary databases only.
- Never present placeholders as finished functionality.
- Run relevant checks; report changes, validation, and known limitations.
- Update documentation when significant decisions change.
- Describe current behavior, requirements and interfaces. Omit project history,
  migration narratives and comparisons with previous implementations. Document
  dependencies that are required and controls that exist.
