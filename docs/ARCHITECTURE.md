# Architecture

## Data flow and ownership

```text
Svelte renderer → Platform → preload bridge → Electron main → napi-rs → Rust services → SQLite / Kiwi / local files / HTTP
```

Layer responsibilities are listed in `AGENTS.md`. Additional constraints:

- Every fallible operation uses the `{ ok, data, error }` envelope from
  `bridge.rs`. Mutations and absent lookups may return null data.
- UI calls `src/platform.ts`; it never imports Electron or Node.
  This keeps desktop integration out of components.
- The napi bridge dispatches synchronous core commands with `spawn_blocking` so
  blocking HTTP clients, SQLite, filesystem and media work stay off async workers.
- Async commands are Promises at the bridge boundary; superseded results are
  discarded by the caller where relevant.
- Properties and player controls are lifecycle APIs, not operation results.
- Thumbnail probes/capture run outside the library mutex, serialized by a separate
  job lock. Completion briefly reacquires the library lock to refresh metadata;
  concurrent progress updates are preserved and removed videos are not recreated.
- Imported files and local SQLite data remain authoritative.
- Renderer and protocol handlers outlive individual views. Exposed video records
  belong to their invoking window and Watch session: leaving Watch revokes its URL,
  and renderer closure/crashes revoke all records for that window. Already-open
  streams can finish after revocation; new requests for the URL return 404.

## Repository layout

- `electron/main/` owns Electron lifecycle, IPC, protocols and security.
- `electron/preload/index.cjs` exposes the sandboxed bridge.
- `src/` is the Svelte renderer: `pages/` holds routed screens,
  `dev/` holds diagnostics, and `lib/` holds feature helpers/components and shared UI.
- `crates/sori-core/` owns application logic; `crates/sori-node/` is its napi binding.
- Root `scripts/`, `resources/`, `assets/` and `tests/fixtures/` are shared by
  native builds, packaging and integration checks.

The repository contains one npm application and a Cargo workspace. Main/preload
run as CommonJS; Vite bundles the renderer.
Generated `native/`, `dist/`, and `release/` stay outside source directories.
See the [desktop layout guide](PROJECT_STRUCTURE.md) for individual modules.

## Services and command dispatcher

`crates/sori-core` owns application services, persistence and Korean analysis.
`crates/sori-node` exposes `init`,
`initLibrary` and `invoke(command, payload)` through napi-rs.

| Module                                          | Responsibility                                             |
| ----------------------------------------------- | ---------------------------------------------------------- |
| `db.rs`, `schema.sql`                           | SQLite initialization and schema updates                   |
| `library_service.rs`                            | Library state and domain operations; no UI dependency      |
| `documents.rs`, `document_import.rs`            | TXT/PDF import validation and storage                      |
| `vocabulary.rs`                                 | Saved words, meanings, tags, and source snapshots          |
| `nlp.rs`                                        | Dedicated Kiwi thread with UTF-16 token offsets            |
| `src/lib/reader/{tokens,breakdown,progress}.ts` | Bounded passage splitting and token grouping               |
| `src/lib/video/subtitles.ts`                    | SRT/VTT parsing; Rust keeps only bounded subprocess output |
| `video_library.rs`                              | Canonical video paths, ffprobe/FFmpeg helpers, checkpoints |
| `youtube.rs` + `youtube/*`                      | HTTP orchestration, parsing, settings and local store      |
| `dictionary.rs`, `krdict.rs`                    | Wiktionary and KRDict lookup                               |
| `youtube_transcript.rs`                         | Caption validation, attached text and persistent cache     |

## Persistence

- Database: `library.sqlite3` in the platform-specific
  [library directory](../DEVELOPING.md#library-data). `SORI_DATA_DIR` overrides it.
- Each operation owns a connection, enables foreign keys, and uses a five-second
  busy timeout.
- `schema.sql` covers media, progress, vocabulary/meanings/tags, transcripts,
  YouTube subscriptions/history, and settings.
- Initialization creates tables with `IF NOT EXISTS` and ensures the
  `pdf_path`, `duration` and `thumbnail` columns exist in one transaction.
- Saved words retain source title, context, and meaning snapshots after source
  removal. Videos stay at their original paths; PDFs are copied into managed
  `pdfs/` storage.
- Tests use temporary libraries, never the user's database.

## Settings presentation

`lib/onboarding` owns the welcome steps and a local UI dismissal flag. Welcome imports through the existing typed document/video commands and native
pickers while retaining its current step.
Welcome reuses SettingsModel for YouTube keys and the shared Subscriptions model
and content for channel management. Keys and subscriptions remain Rust-owned;
only welcome dismissal is persisted in renderer preferences. AppShell owns the
dialog lifecycle.

`src/lib/settings/SettingsContent.svelte` is shared by the sidebar-opened dialog
and direct Settings route. Its model isolates dictionary/YouTube request errors,
busy states and success feedback, discards results after disposal, and rereads
canonical settings after mutations. Settings replies include saved key values
for editing; password inputs mask them in the trusted renderer and clear drafts
on disposal. YouTube environment fallback keys are not populated into those
fields. Keys remain in Rust-owned `app_settings`, not renderer persistence; local
UI preferences use the existing UI store. Do not log or embed keys in static
renderer assets.

Successful dictionary/YouTube configuration mutations emit `settings-changed`
through the preload event bridge. Mounted discovery models refresh configuration
without navigating away from Home or Explore. Failed mutations emit no event.

## Shared analysis panel

`src/lib/reader/AnalysisPanel.svelte` hosts the tab strip, word heading, dictionary
view and docked save form for Reader and Watch. `src/lib/analysis/state.svelte.ts`
owns superseded-request handling, ordered lemma lookup, KRDict empty/error
fallback to Wiktionary, and vocabulary save/edit/remove operations through typed services.
Source word/context and Kiwi UTF-16 offsets remain unchanged.

`src/lib/vocabulary/WordForm.svelte` supplies the fields for the docked save panel
and Vocabulary's edit dialog. VocabularyModel owns list refreshes, selection by
ID and mutation feedback; typed commands still delegate all storage and editing
rules to Rust. Source/context snapshots remain readable when their media is
removed. Search and type/sort helpers operate on that canonical library state.

Inactive dictionary frames are retained for 30 seconds; tab switches preserve
save drafts. Closing the sidebar also retains loaded tabs for 30 seconds. Dragging
reorders the reader/Watch tabs; arrow keys switch tabs without reordering them.
Settings additionally supports Up/Down reordering on the focused grip.
HTTPS frames support user-defined lookup templates; third-party response headers
are preserved. Sites can refuse embedding, so Open in browser remains available.
Other resource origins, sandboxing and top-level IPC sender checks stay restricted.

## Explore and discovery

The shared Subscriptions model debounces channel suggestions for 500 ms, ignores
superseded/disposed responses and bounds its five-minute search cache to 40 queries.
`youtube:searchChannels` runs in Rust, searches for up to six channels and enriches
results with handles and trusted profile pictures. Selecting a result adds its
channel ID through the existing subscription command; search results never write
to SQLite. The same input serves onboarding, Home and Explore.

Home and Explore share YouTube VideoCard/VideoGrid and MediaHover. The paste-link
dialog is opened from Home; Explore manages topics, search and subscriptions.
Explore's page only handles presentation and scroll events;
`lib/explore/state.svelte.ts` owns selection, subscription mutations and a
short-lived in-memory view snapshot. Canonical subscriptions/settings stay in
Rust. Explore snapshots hold only topic/search results and expire after 15
minutes or a configured-key state change. Home's Discovery instance instead
belongs to App and survives page navigation for the app session.

The shared Discovery model owns search/feed request generations, configuration
errors, and deduplicated append-only pagination. Search uses one page cursor;
feeds use per-channel cursors and omit exhausted channels. Repeated response
cursors stop pagination. Disposed models reject late configuration/results.
Explore-origin Watch links carry a return destination so Back restores browsing.
Home manual refresh rereads key/channel configuration and reloads the first results
page. Home and Explore share a compact loading indicator at the top of the grid;
loaded cards remain available until the refreshed response succeeds.
Rust returns subscription uploads newest-first. On an initial feed or refresh,
Discovery deduplicates them, pins the newest upload and shuffles the tail.
`lib/youtube/feed.ts` owns this presentation ordering; search and
appended pages preserve their returned order, and existing cards never reshuffle
during pagination.
Home's `DiscoveryResults` triggers pagination near the scroll container's end,
with one request at a time and no automatic retry after failure. It buffers a
partial row for the actual responsive column count (three, two or one). The
current Continue Watching YouTube ID is filtered before row buffering, without
mutating cached discovery pages. Exhaustion or a request error reveals the
remainder. Loading additional pages
uses inline footer feedback instead of the initial/refresh overlay.

## Viewing history

`lib/history` combines watched local `VideoSummary` rows with typed YouTube
history from `library:state`. Both `local_watch_history.watched_at` and
`youtube_watch_history.watched_at` are native Unix seconds. Rows sort together
without manufacturing dates; local rows with no watch timestamp are excluded.
Same-second ties preserve the existing source ordering. Zero progress is valid
when a watch record exists.

History reads cached titles/progress offline and requests local thumbnail/duration
jobs serially for visible rows. Enrichment patches metadata fields without
replacing newer progress. Artwork failures use the shared fallback/hover
presentation. A normal local-row activation checks `video:read` before navigation;
missing media stays in the list with an error. Disposed/superseded loads and open
requests cannot change the current view. Returning from Watch reloads native state;
library-change notifications also refresh mounted History.

Visible YouTube cards and History rows share `youtube:videoDetails`, a Rust-owned
batch lookup of up to 50 video IDs. It fetches publication times/view counts and
channel artwork; unavailable fields remain absent. `lib/youtube/profile-cache.ts`
deduplicates requests and retains up to 300 video results in memory for the app
session. Failed requests can retry. Chromium manages image caching independently.
Subscriptions use `youtube:channelProfiles` with channel IDs. These derived
metadata caches never replace library/history records or create a new data store.

## Reading and analysis

- TXT import: UTF-8, at most 2 MiB; paste-as-text is stored as a TXT document.
- PDF import: at most 50 MiB; page-only storage in `pdfs/`.
- PDF display uses pdf.js in Book and Scroll views. Clickable words require an
  embedded text layer; scanned PDFs still render. Scroll mode keeps lightweight
  page placeholders and renders/evicts nearby canvas and text layers. Dense page
  analysis uses bounded passages with page-wide UTF-16 offsets.
- Analysis input is bounded to 16 KiB and rejects null characters.
- Source offsets are UTF-16 code units, matching JavaScript `slice()`.
- `dictionary/session-cache.ts` holds up to 200 provider/term/POS lookup promises
  per open document, including breakdown meanings. Leaving the document or
  changing dictionary settings clears it; failed lookups stay retryable.
- Kiwi is loaded lazily on a dedicated owning thread using pinned local models.

Reader and Watch share `analysis/content-motion.svelte.ts`: a single layout
resize is followed by a transform animation from the previous content position.
PDF resizing therefore does not run on every animation frame. Reduced motion
skips the visual movement.

## Media and progress

- Chromium `<video>` plays local media through the privileged `sori-media://`
  Range protocol.
- Local resume thumbnails use `sori-thumbnail://video/<id>.jpg`, restricted to
  managed JPEGs under the library thumbnail directory. Rust prepares missing
  metadata/thumbnails through `video:thumbnail`; imported media stays in place.
- FFprobe inspects tracks; FFmpeg extracts text subtitles. Both are bundled in
  packages and fall back to PATH in development.
- `WatchSession` owns source loading, track generations, captions and attached
  text for local and YouTube Watch. Superseded/disposed jobs cannot apply results.
  Caption/transcript passages tokenize lazily through the shared TokenPassage.
- Subtitle generations reject results from previously opened media.
- SRT/VTT attachments save their original text through Rust; reopening restores
  the sidecar. A native TXT picker feeds Rust's existing video/YouTube transcript
  validation and persistence services, including separate text reading progress.
- Caption lookup uses the shared AnalysisModel in a compact popup; full analysis
  uses the shared sidebar. Fullscreen tools remain within the fullscreen element.
- Home/Explore playback links route to Watch. YouTube keeps its IFrame API player,
  while local playback keeps the managed Range protocol. Online metadata loads
  independently of locally stored resume state and cached captions.
- Playback and reading checkpoints are debounced and flushed on leave.
- YouTube uses the embedded IFrame API. Data API calls run in Rust; caption
  listing and fetching run in Electron main through `youtube-transcript-plus`,
  while Rust keeps validation and the persistent Korean cache. Online features
  are optional and never required for core workflows.

## Build, packaging, and validation

- npm builds the renderer; Cargo builds the Rust core and napi addon.
- `npm run setup:kiwi` explicitly prepares pinned Kiwi resources through
  `scripts/setup-kiwi.mjs`; ordinary builds do not download them.
- electron-builder produces AppImage, per-user NSIS installer, and DMG with the
  app icon, ASAR, unpacked native addon, Kiwi resources and FFmpeg binaries.
- CI selects affected checks for PRs and main pushes. Native checks run on
  Ubuntu 24.04 LTS, Windows x86_64 and macOS arm64; portable checks run on Linux.
  Manual runs, version tags and shared build/configuration changes run full
  validation. Only `v*` tag pushes package and upload SHA-256 manifests and
  installers. GitHub releases are created and published manually. The `(check)`
  platform job names are required by repository rules. See [RELEASING.md](RELEASING.md).
- Signing/notarization are separate release steps and are not configured.

### KRDict website view

`electron/main/dictionary-view.cjs` owns an isolated `WebContentsView` for the
KRDict mobile website, whose framing restrictions prevent iframe embedding.
The renderer requests it through `platform` and the trusted top-level IPC route.
The view has no preload or Node integration, uses a separate nonpersistent
session, denies permissions/downloads, and restricts navigation to HTTPS KRDict.
Svelte reports visible bounds during sidebar animation, resizing, scrolling and
zoom. Inactive tabs and application dialogs hide the view; sidebar disposal,
window closure and renderer failure close its web contents. View IDs prevent a
disposed component's cleanup from closing the active view. Website loading states
are sent through the event envelope. API-based Analysis lookup is separate.

Dictionary website scrollbars are styled by `dictionary-scrollbars.cjs`. It applies
CSS only to HTTPS child frames directly under the app, excluding YouTube, and to
the isolated KRDict view. The sites retain their original response policies; no
Node or application bridge is exposed to those pages.
