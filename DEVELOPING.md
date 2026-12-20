# Building and developing Sori

To build Sori for yourself, follow [Build from source](#build-from-source).
For code changes, see [Development](#development) and [Testing](#testing).
PR guidance is in [CONTRIBUTING.md](CONTRIBUTING.md). CI, packaging and release
details are in [RELEASING.md](docs/RELEASING.md).

## Contents

- [Dependencies](#dependencies)
- [Build from source](#build-from-source)
- [Development](#development)
- [Library data](#library-data)
- [Testing](#testing)
- [Dependency auditing](#dependency-auditing)
- [Additional options](#additional-options)

## Dependencies

- Node.js 24+ and npm
- Rust stable and Cargo ([rustup](https://rustup.rs/))
- Git

Development builds use FFmpeg and FFprobe from PATH for video metadata,
thumbnails and subtitle extraction.

## Build from source

```sh
git clone https://github.com/chengggit/sori.git
cd sori
npm ci
npm run setup:kiwi
npm run package
```

- **Linux x86_64:** AppImage. Without FUSE, use `APPIMAGE_EXTRACT_AND_RUN=1`.
- **macOS arm64:** DMG.
- **Windows x86_64:** per-user NSIS installer.

To build without packaging:

```sh
npm run native
npm run build
```

## Development

Run from the repository root:

```sh
npm run dev          # builds the debug addon, Vite, and Electron
```

`SORI_DATA_DIR` overrides the [library directory](#library-data). Smoke checks
use temporary directories to keep your real library untouched.

UI work lives in `src`, and Electron main and preload live in `electron/`. Keep
renderer desktop calls behind `src/platform.ts`. See
[PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md) for the module layout.

## Library data

Sori stores `library.sqlite3`, managed PDFs and thumbnails in its library directory:

| Platform | Default directory                                          |
| -------- | ---------------------------------------------------------- |
| Linux    | `$XDG_DATA_HOME/Sori`, or `~/.local/share/Sori` when unset |
| Windows  | `%APPDATA%/Sori`                                           |
| macOS    | `~/Library/Application Support/Sori`                       |

Set `SORI_DATA_DIR` to use a different directory. Smoke checks use temporary
libraries; run any manual smoke check with a temporary `SORI_DATA_DIR`.

## Testing

```sh
npm run test:setup       # CI routing and Kiwi setup checks (temporary directories)
npm run lint:rust        # Clippy for all Rust targets; warnings fail CI
npm run lint:css         # Stylelint for global CSS and Svelte <style> blocks
npm run test:core        # Rust domain tests
npm run test:native      # Kiwi analysis through the addon
npm run test:thumbnail   # background thumbnails keep the library responsive
npm run test:http-bridge # real HTTP client dispatch with offline proxy failures
npm run test:youtube-live # opt-in live discovery smoke
npm run test:persistence # CRUD through the bridge on a temp DB
node scripts/smoke-watch.mjs # Watch transcripts, sidecars and vocabulary on temp DBs
npm run test:migration   # database upgrade compatibility (temporary DB)
npm run test:unit        # Vitest helpers
npm run test:electron    # Electron IPC/security regressions (no display)
npm run test:e2e         # Playwright renderer tests
npm run knip             # unused files, exports and dependencies
npm run format:check     # Prettier (Svelte and Tailwind plugins)
```

Knip reads `knip.jsonc` and covers the Vite renderer, Electron main/preload,
scripts, tests and the shadcn-svelte barrels. Run `npx knip --production` to
focus on shipped code. Knip and ESLint run in CI on Linux for every non-exempt
change. The OpenCode Knip MCP server is configured in `.opencode/opencode.json`.

Stylelint uses `stylelint-config-recommended` for correctness only; Prettier
owns formatting. `stylelint.config.js` parses Svelte `<style>` blocks with
`postcss-html` and allows Svelte `:global()` plus the Tailwind v4 directives
used in `src/app.css`. Its `declaration-property-value-disallowed-list` rejects
odd-integer and fractional px values on scale properties while leaving
hairline borders, outlines, shadows and the `999px` full-radius alias alone.

ESLint runs the local `sori/no-arbitrary-tailwind-values` rule
(`eslint-rules/no-arbitrary-tailwind-values.js`) over `src`. It rejects
arbitrary bracket values on scale properties (except values containing `var()`
or `calc()`) and the off-scale spacing steps 1.5, 2.5 and 3.5 on
p/px/py/pt/pb/pl/pr, m/mx/my and gap (`0.5`, the 2px step, is allowed); `-px`
utilities and bracket variants such as `data-[state=open]:` and `min-[761px]:`
are allowed. Both lint configs carry file overrides for geometry that is not a
UI scale value: the tooltip arrow in ESLint and the checkbox tick in Stylelint.

ESLint also runs the local `sori/require-display-normalization` rule
(`eslint-rules/require-display-normalization.js`) over Svelte templates. It
rejects raw rendered text fields such as `title`, `name`, `word`, `context`,
`sourceTitle` and `text` unless they are wrapped in `normalizeDisplayText()`,
`displayWord()`, `displayTitle()` or `.normalize("NFC")`. The Playwright
fixture additionally scans visible page text after every e2e test and fails if
decomposed Hangul jamo remain, so display normalization is checked at runtime
as well.

Prettier uses `prettier-plugin-svelte` and `prettier-plugin-tailwindcss`. The
Tailwind plugin sorts utility classes in `class` attributes and inside `cn()` and
`tv()` calls, with `src/app.css` as the Tailwind v4 stylesheet.

Script tests cover packaging file filters. The `minimatch` and `tar` overrides
pin patched releases for the packager's dependency tree; re-run the audits and a
packaging check after changing them. Verify packaging changes with
`npx electron-builder --dir --publish never`.

`npm run test:youtube-live [query]` checks live search, channel resolution,
uploads-playlist feed (with RSS fallback) and metadata against live YouTube on a
temporary library. It is an
opt-in developer smoke, not a CI job: unofficial endpoints can change or
rate-limit.

Build the debug addon with `npm run native` before native smokes. Install
Playwright's browser once with `npx playwright install chromium` (on Linux also
`npx playwright install-deps chromium`). Browser specs use `tests/e2e/fixtures.ts`,
which fails on uncaught page errors; they do not replace Electron or packaged-app
checks.

CI validation, caching and packaging are described in
[RELEASING.md](docs/RELEASING.md).

## Dependency auditing

The audit scripts read the existing lockfiles and do not upgrade packages or
modify dependency versions.

```sh
npm audit          # npm advisory database; exits non-zero on findings
npm run audit:rust # RustSec advisories against crates/Cargo.lock
```

`cargo-audit` is a separate development tool:

```sh
cargo install cargo-audit --locked
```

The Rust workspace lives in `crates/`, so its lockfile is `crates/Cargo.lock`.
The script passes that path explicitly with `--file`; running `cargo audit` from
the repository root without it cannot find a lockfile. Add `-D warnings` to make
unmaintained or yanked-crate warnings fail the audit.

Audits report known advisories, not a guarantee that a dependency is safe or
unused. Review findings and remediate them deliberately; the scripts do not run
`npm audit fix`.

## Additional options

- `SORI_DATA_DIR=/path/to/dir` — use a different library directory.
- `--port=<n>` (Electron launch flag, e.g. `electron . --port=5174`) — load
  the dev renderer from a Vite server on a non-default localhost port, so two
  dev instances can run side by side; `npm run dev:electron` passes the
  default `--port=5173`. The second server must be started separately, e.g.
  `npx vite --host 127.0.0.1 --port 5174 --bypass-lock` (`--bypass-lock` keeps
  Vite's per-project dev-server lock from blocking the other instance).
  `SORI_DEV_PORT` is accepted as a fallback when the flag is absent.
- `SORI_SMOKE_HASH=<route>` — internal harness for packaged smoke checks.
- `KIWI_DESTINATION=/path/to/kiwi` — override the setup resource directory.
- `SORI_ALLOW_DOWNLOADS=OFF` — require already prepared Kiwi resources; setup
  fails without downloading if the pinned version, platform, or required files
  are missing. These environment variables apply to `npm run setup:kiwi`.

Debugging: attach a debugger to Electron's main process. Press Ctrl+Shift+I
(Cmd+Shift+I on macOS) in the app to toggle renderer DevTools. Development and packaged windows both omit the native menu bar. Rust changes require `npm run native` to rebuild the addon.
