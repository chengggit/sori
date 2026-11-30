# Building and developing Sori

To build Sori for yourself, follow [Build from source](#build-from-source).
For code changes, use [Development](#development) and [Testing](#testing).
PR guidance is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Contents

- [Dependencies](#dependencies)
- [Build from source](#build-from-source)
- [Development](#development)
- [Library data](#library-data)
- [Windows development](#windows-development)
- [Testing](#testing)
- [Optional YouTube caption helper](#optional-youtube-caption-helper)
- [Additional options](#additional-options)

## Dependencies

- Node.js 24+ and npm
- Rust stable and Cargo ([rustup](https://rustup.rs/))
- Python 3.11+ with venv/pip if you use the optional caption helper
- Git and Bash (PowerShell works on Windows)

Packages bundle static FFmpeg and FFprobe binaries. Development builds use
FFmpeg and FFprobe from PATH for video metadata, thumbnails and subtitle extraction.

## Build from source

```sh
git clone https://github.com/chengggit/sori.git
cd sori
npm ci
npm run setup:kiwi
npm run package
npm run checksums
```

The package target builds the renderer, the release napi addon, and a platform
package in `release/`. Run `npm run checksums` separately to write
`release/SHA256SUMS.txt`.

- **Linux x86_64:** AppImage. Without FUSE, use `APPIMAGE_EXTRACT_AND_RUN=1`.
- **macOS arm64:** DMG.
- **Windows x86_64:** per-user NSIS installer.

Packages are unsigned; macOS packages are not notarized. For releases see
[RELEASING.md](docs/RELEASING.md).

To build without packaging:

```sh
npm run native
npm run build
```

To launch the development app, use `npm run dev` as described below. Local
`npm run package` builds a package independently of CI.

## Development

Run from the repository root:

```sh
npm run dev          # builds the debug addon, Vite, and Electron
```

`SORI_DATA_DIR` overrides the [library directory](#library-data). Smoke checks
use temporary directories to keep your real library untouched.

UI work happens in `src`: routed screens live in `pages/`, feature
helpers and components in `lib/`, and diagnostics in `dev/`. Electron main and
preload live in `electron/`. Keep renderer desktop calls behind
`src/platform.ts`. The [desktop layout guide](docs/PROJECT_STRUCTURE.md) maps each
module to its owner.

## Library data

Sori stores `library.sqlite3`, managed PDFs and thumbnails in its library directory:

| Platform | Default directory                                                          |
| -------- | -------------------------------------------------------------------------- |
| Linux    | `$XDG_DATA_HOME/com.sori.app`, or `~/.local/share/com.sori.app` when unset |
| Windows  | `%APPDATA%/com.sori.app`                                                   |
| macOS    | `~/Library/Application Support/com.sori.app`                               |

Set `SORI_DATA_DIR` to use a different directory. Smoke checks use temporary
libraries; run any manual smoke check with a temporary `SORI_DATA_DIR`.

## Windows development

Use PowerShell with Node 24 LTS and a stable Rust toolchain. Prepare Kiwi with
`npm run setup:kiwi`, then run `npm run dev`.

## Testing

```sh
npm run test:setup       # CI routing and Kiwi setup checks (temporary directories)
npm run lint:rust        # Clippy for all Rust targets; warnings fail CI
npm run test:core        # Rust domain tests
npm run test:native      # Kiwi analysis through the addon
npm run test:thumbnail   # background thumbnails keep the library responsive
npm run test:http-bridge # real HTTP client dispatch with offline proxy failures
npm run test:persistence # CRUD through the bridge on a temp DB
node scripts/smoke-watch.mjs # Watch transcripts, sidecars and vocabulary on temp DBs
npm run test:migration   # database upgrade compatibility (temporary DB)
npm run test:unit        # Vitest helpers
npm run test:electron    # Electron IPC/security regressions (no display)
npm run test:e2e         # Playwright renderer tests
npm run format:check             # Prettier (with Svelte plugin)
```

The script suite includes packaging file-filter compatibility checks. Packaging
tooling uses an npm override for patched `minimatch`; when updating these
dependencies, verify the filters and a directory package with
`npx electron-builder --dir --publish never`.

Build the debug addon with `npm run native` before native or persistence smokes.
Playwright needs a browser once: `npx playwright install chromium`. On Linux,
`npx playwright install-deps chromium` installs the browser's system dependencies.
Browser specs import `test` and `expect` from `tests/e2e/fixtures.ts`; its automatic
fixture fails tests on uncaught exceptions from any page in the browser context.
Browser fixtures do not replace real Electron or packaged-app checks.

CI validates PRs, pushes to `main` and manual runs; only `v*` tag pushes package
and upload artifacts. The exact matrix and commands live in
[the workflow](.github/workflows/build-electron.yml). See
[RELEASING.md](docs/RELEASING.md) for the tag and publication process.

CI caches npm downloads, Cargo dependencies and build outputs, and prepared Kiwi
resources. Rust caches account for the toolchain and dependency lockfile; both
Rust and Kiwi caches are separated by runner image and architecture. Changes to
the Kiwi setup script invalidate its resource cache. Setup and all validation
still run after restoring caches, and cache misses rebuild normally.

## Optional YouTube caption helper

Caption listing/fetching requires Python and the pinned helper dependency. In a
Linux/macOS source checkout:

```sh
python3 -m venv .venv-youtube
.venv-youtube/bin/python -m pip install -r scripts/requirements-youtube.txt
.venv-youtube/bin/python -m unittest discover -s tests/python
```

On Windows, use `python -m venv .venv-youtube`, then the interpreter at
`.venv-youtube/Scripts/python.exe` for the pip and unittest commands. The native
core detects this development environment; `SORI_PYTHON` can select a different
interpreter with the same dependency installed. Standalone Python is not bundled
in Electron packages. Missing helper dependencies do not block local playback or
saved transcripts.

## Additional options

- `SORI_DATA_DIR=/path/to/dir` — use a different library directory.
- `SORI_ENV_FILE=/path/to/.env.local` — point the YouTube key fallback at a
  specific file.
- `SORI_YOUTUBE_API_KEY=...` — environment fallback when no key is saved.
- `SORI_PYTHON=/path/to/python` — interpreter for the optional caption helper.
- `SORI_SMOKE_HASH=<route>` — internal harness for packaged smoke checks.
- `KIWI_DESTINATION=/path/to/kiwi` — override the setup resource directory.
- `SORI_ALLOW_DOWNLOADS=OFF` — require already prepared Kiwi resources; setup
  fails without downloading if the pinned version, platform, or required files
  are missing. These environment variables apply to `npm run setup:kiwi`.

Debugging: attach a debugger to Electron's main process. Press Ctrl+Shift+I
(Cmd+Shift+I on macOS) in the app to toggle renderer DevTools; no menu bar or
in-app status bar is added. Development and packaged windows both omit the
native menu bar. Rust changes require `npm run native` to rebuild the addon.
