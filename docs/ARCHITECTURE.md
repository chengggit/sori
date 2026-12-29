# Architecture

Three owners: **Svelte renderer** (presentation), **Electron main** (desktop
lifecycle and native integration) and **Rust core** (logic, persistence, Kiwi and
services). The module map is in [PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md).

## Ownership

| Owner                       | Responsibility                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Svelte renderer (`src/`)    | Presentation and interaction                                                                                 |
| Electron main (`electron/`) | Desktop lifecycle and native integration: windows, IPC, protocols, dialogs, caption fetching, release checks |
| Rust core (`crates/`)       | Application logic, persistence, Kiwi analysis and services for documents, media, dictionaries and YouTube    |

SQLite is the Rust core's persistence store, not a separate owner. napi-rs
(`crates/sori-node/`) is the JSON command bridge between Electron main and the
Rust core.

## Data flow

| Path                                                                                            | Used for                                                    |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Renderer → `platform` → preload → Electron main → napi-rs → Rust → SQLite / Kiwi / files / HTTP | Most commands                                               |
| Renderer → `platform` → Electron main                                                           | Caption fetching, KRDict view, dialogs, media/PDF protocols |
| Trusted frames                                                                                  | YouTube IFrame player and embedded dictionary sites         |

Packaged renderer pages are served from the privileged `sori-app://` protocol,
whose handler supplies the CSP. The managed `sori-pdf://` and
`sori-thumbnail://` resources grant CORS only to the app renderer origin.

### Command path

Every renderer-facing command enters through `platform.invoke` in `src/platform.ts`,
typed by `Command` in `src/bridge.ts`.

- **Native commands** have an explicit case in the `platform.invoke` switch, a
  channel in the preload allowlist (`electron/preload/index.cjs`) and a
  `handle(...)` registration in `electron/main/ipc.cjs`. A channel missing from
  the allowlist fails with `Unsupported IPC channel`.
- **Core commands** use the default branch (or an explicit forward such as
  `analyzeText`), which calls `core:invoke`; Electron main passes them to the Rust
  core through napi-rs. A command the Rust core does not recognize returns
  `Unknown command: <name>` in the `{ ok, data, error }` envelope.

## Invariants

- **Envelope** — every fallible operation returns `{ ok, data, error }`; absent lookups may return null data.
- **UI seam** — the renderer never imports Electron or Node; desktop calls go through `src/platform.ts` (see [Command path](#command-path)).
- **Async boundary** — core commands run with `spawn_blocking`; callers discard superseded results.
- **Authoritative data** — imported files and SQLite win; tests use temporary libraries only.
- **Media lifecycle** — exposed URLs belong to the invoking window/Watch session. Leaving Watch revokes them; closure or crash revokes all. Open streams finish; new requests return 404.
- **Thumbnail jobs** — run outside the library lock and serialized by a job lock. Completion briefly reacquires the lock; concurrent progress survives and removed videos are not recreated.
- **Caption ownership** — Electron main fetches captions; Rust validates and caches Korean transcripts in SQLite.
- **Online is optional** — core reading, watching, analysis and vocabulary work offline.

## Repository layout

The directory tree, module ownership and build artifacts are listed in
[PROJECT_STRUCTURE.md](PROJECT_STRUCTURE.md). Ownership is split between one npm
application and a Cargo workspace.

## Rust services

| Module                                                | Responsibility                                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `db.rs`, `schema.sql`                                 | SQLite initialization and schema updates                                                                          |
| `library_service.rs`                                  | library state and domain operations; no UI dependency                                                             |
| `documents.rs`, `document_import.rs`                  | TXT/PDF import validation and storage                                                                             |
| `vocabulary.rs`                                       | saved words, meanings, tags, source snapshots, review scheduling, limits, backup import and the highlight lexicon |
| `review_filter.rs`                                    | saved review-deck filter trees, validation and card matching                                                      |
| `nlp.rs`                                              | dedicated Kiwi thread with UTF-16 token offsets                                                                   |
| `progress.rs`                                         | reading positions                                                                                                 |
| `video_library.rs`                                    | canonical video paths, FFmpeg/FFprobe helpers, checkpoints                                                        |
| `library_jobs.rs`                                     | background thumbnail and metadata jobs                                                                            |
| `subtitles.rs`, `video_transcript.rs`                 | subtitle extraction helpers and attached TXT transcripts                                                          |
| `youtube.rs` + `youtube/*`                            | HTTP, parsing, settings, local store                                                                              |
| `dictionary_pack.rs`, `providers.rs`, `dictionary.rs` | Offline pack lookup, provider order settings, shared Definition type                                              |
| `youtube_transcript.rs`                               | caption validation, attached text, persistent cache                                                               |

Renderer-side helpers live in `src/lib`: `reader/{tokens,breakdown,progress}.ts`
split bounded passages and group tokens; `video/subtitles.ts` parses SRT/VTT;
Rust keeps only bounded subprocess output.

## Persistence

- **Location** — `library.sqlite3` in the platform-specific
  [library directory](../DEVELOPING.md#library-data); `SORI_DATA_DIR` overrides it.
- **Connections** — one per operation, foreign keys on, five-second busy timeout.
- **Schema** — media, progress, vocabulary/meanings/tags/review scheduling/filter decks, transcripts, YouTube
  subscriptions/history and settings. Versioned via `PRAGMA user_version`:
  initialization creates the baseline shape and applies stepwise migrations
  in one transaction, copying `library.sqlite3` to a pre-migration backup
  (`library.sqlite3.pre-v<N>.bak`) first.
- **Snapshots** — saved words keep source title, context and meaning after source
  removal. Videos stay in place; PDFs are copied into managed `pdfs/` storage.

## Renderer-owned state

| Area                | Owner                                                                 | Boundary                                                                                                                                                                                                                                                                                                 |
| ------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings / welcome  | `SettingsContent.svelte`, `lib/onboarding`                            | Dictionary provider order/enablement, review limits and vocabulary backup live in Rust `app_settings`/SQLite. Only UI preferences are persisted in the renderer. Mutations emit `settings-changed` or `library-changed` notifications.                                                                   |
| Analysis            | `AnalysisPanel.svelte`, `analysis/state.svelte.ts`, `WordForm.svelte` | Superseded requests discarded; enabled dictionary providers are tried in priority order until one has a definition. Storage rules stay in Rust.                                                                                                                                                          |
| Explore / discovery | Subscriptions and Discovery models                                    | Search results are in-memory; SQLite writes go through Rust commands. Feed ordering and the stored Shuffle/Newest preference live in `lib/youtube/feed.ts` and `feed-order.ts`.                                                                                                                          |
| History             | `lib/history`                                                         | Sorts native watch timestamps; display titles and YouTube artwork are derived in the renderer, while Rust lookups enrich duration and local thumbnail presence. Missing local media stays listed with an error.                                                                                          |
| Word highlighting   | `lib/vocabulary/highlights.svelte.ts`, `highlighting.ts`              | Reads the compact `vocabulary:lexicon` core view (saved forms plus learning/known status), keeps the strongest tier per form, and refreshes on `library-changed`. Matching reuses Kiwi tokenization and whole-word lookup terms.                                                                         |
| Updates             | `lib/updates/state.svelte.ts`, `UpdateNotice.svelte`                  | Electron main fetches GitHub's latest published release and compares versions. The renderer owns the automatic-check preference (default on, once per 24h), last-checked timestamp and dismissed version in localStorage; auto-check skips development builds, and notices appear in the sidebar footer. |

The KRDict website view keeps a separate session; other embedded dictionary
frames are HTTPS iframes with an Open in browser fallback. IPC and managed
resource origins stay restricted.

## Reading and media

| Topic          | Constraint                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Import         | TXT is UTF-8, at most 2 MiB; PDF at most 50 MiB, stored page-only in `pdfs/`.                                                                                                                                                                                                                                                                                                                                                                                                        |
| PDF display    | pdf.js Book and Scroll views; clickable words need an embedded text layer. Scroll evicts distant pages; analysis uses bounded passages with UTF-16 offsets. Highlight washes are pointer-transparent overlays above the canvas and below hover/selection lines; they use range geometry from the text layer and redraw on zoom, render, lexicon, or setting changes. Caption and PDF surfaces use fixed-contrast token variants because their backdrops do not follow the app theme. |
| Analysis input | At most 16 KiB, no null characters. Kiwi loads lazily on a dedicated thread with pinned local models.                                                                                                                                                                                                                                                                                                                                                                                |
| Local playback | Chromium `<video>` via the privileged `sori-media://` Range protocol.                                                                                                                                                                                                                                                                                                                                                                                                                |
| Thumbnails     | `sori-thumbnail://video/<id>.jpg` serves managed JPEGs only; Rust prepares missing metadata through `video:thumbnail`. Display titles and YouTube artwork URLs are presentation and stay in the renderer.                                                                                                                                                                                                                                                                            |
| Subtitles      | FFprobe inspects tracks; FFmpeg extracts text subtitles. SRT/VTT attachments keep their original text through Rust, including a native TXT picker for transcripts.                                                                                                                                                                                                                                                                                                                   |
| Watch session  | Owns source, track generations, captions and attached text. Superseded or disposed jobs cannot apply results.                                                                                                                                                                                                                                                                                                                                                                        |
| YouTube        | IFrame player; scraper in Rust owns search, channel and uploads-playlist discovery (RSS fallback); caption listing/fetching runs in Electron main. Online features are never required for core workflows.                                                                                                                                                                                                                                                                            |

Playback and reading checkpoints are debounced and flushed on leave.

The scraper is a self-contained folder at
`crates/sori-core/src/youtube/scrape/`. Its facade is the only entry point;
inside it, plain functions own HTTP, page/player/playlist/RSS parsing, channel
resolution, a short-lived cache and a per-process cooldown. It takes plain
inputs and returns plain structs or `ScrapeError`; the command layer adapts them
into `{ ok, data, error }` replies and SQLite writes. HTTP failures are
classified (rate limit, consent/block, temporary, malformed, network), pushback
is degraded rather than evaded, and a 200 response is not success until the
expected JSON is present. Search is optional and best-effort; uploads playlists
(with RSS fallback) and oEmbed metadata use separate endpoints and keep working
when search is blocked. The feed reads one uploads-playlist page per channel, so
it has no pagination, and it keeps each channel's newest uploads within a
shared budget of about 300 videos (at least five per channel), which bounds
the cards the renderer builds; video search is the only paginated discovery path, while
channel search returns the first page of suggestions for the subscription picker.
Playlist rows carry duration badges, so Shorts are dropped by length; an
unbadged row is read as an ongoing live stream and dropped when at least four in
five rows carry a badge. The RSS fallback has no durations and instead compares
ids against the channel's Shorts tab. When both playlist and RSS fail for a channel, the feed returns that channel's
failure alongside the successful videos, and Home shows a non-blocking notice
with Retry instead of hiding the partial feed.

## Build and packaging

- npm builds the renderer; Cargo builds the core and napi addon.
- `npm run setup:kiwi` explicitly prepares pinned Kiwi resources; ordinary builds do not download them.
- electron-builder produces AppImage, a per-user NSIS installer and DMG. ASAR
  holds the renderer, main process, addon and caption dependency; Kiwi, FFmpeg,
  FFprobe and license texts are extra resources.
- CI validation, required checks, packaging and manual publication are in
  [RELEASING.md](RELEASING.md).

## KRDict website view

`electron/main/dictionary-view.cjs` owns an isolated `WebContentsView` for the
KRDict mobile site, which cannot be iframed. It has no preload or Node
integration, a separate nonpersistent session, and HTTPS KRDict navigation only.
Lifecycle and visible bounds belong to the requesting view; API-based Analysis
lookup is separate. `dictionary-scrollbars.cjs` styles only app-owned child
frames, and third-party pages keep their response policies.
