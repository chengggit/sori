# Builds and releases

CI validates and packages, and on a version tag it also assembles a draft
release; publication is manual. The workflow is
[Electron builds](../.github/workflows/build-electron.yml).

## CI events

| Event                                         | Validation               | Packages / uploads |
| --------------------------------------------- | ------------------------ | ------------------ |
| Pull request                                  | Selected affected checks | No                 |
| Push to `main`                                | Selected affected checks | No                 |
| Manual `workflow_dispatch` on a branch or tag | Linux, Windows and macOS | No                 |
| Push of a `v*` tag                            | Linux, Windows and macOS | Yes, after checks  |

## Check selection

Pull requests and pushes compare the changed files against the base commit. Each
changed path selects one or more check groups, mixed changes run the union, and
anything the detector does not recognise selects every group.

| Changed paths                                                                                                                                 | Checks selected                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Root `*.md`, `docs/**`, `images/**`, `.agents/**`, `.opencode/**`, `.vscode/**`, `.gitignore`, `.github/` outside `workflows/` and `actions/` | None                                                                              |
| `src/**`, `tests/e2e/**`, `tests/fixtures/**`, `assets/*.{otf,ttf,txt}`                                                                       | Frontend: typecheck, unit tests, renderer build and browser tests (Linux)         |
| `crates/**`, `scripts/smoke-*.mjs`                                                                                                            | Native: clippy, core tests, addon build and database/media smokes (all platforms) |
| `electron/**`                                                                                                                                 | Native (all platforms), plus Electron and frontend checks (Linux)                 |
| `tests/electron/**`                                                                                                                           | Electron tests (Linux)                                                            |
| `scripts/setup-kiwi.mjs`, `assets/kiwi/**`                                                                                                    | Native (all platforms) and setup tests (Linux)                                    |
| `tests/scripts/**`                                                                                                                            | Setup and script tests (Linux)                                                    |
| `src/platform.ts`, `src/bridge.ts`, dependencies, build or CI config, unknown paths                                                           | Full validation (all platforms)                                                   |

- **Full validation** means every group on every platform, including migration
  checks against temporary libraries. Manual runs, version tags, empty diffs and
  missing event history also select it, so a tag always packages after a complete
  check.
- **Static checks** — Prettier, ESLint, Stylelint and Knip run once on Linux
  whenever any non-exempt path changes; rustfmt runs with native checks. Workflow
  and action changes are not exempt and select full validation.
- **Always reported** — all three platform jobs always produce a result. A
  platform with nothing selected runs a short Linux job with no steps, so a
  skipped job never leaves a required check waiting. Detection failures fail the
  checks instead of silently passing.
- **Required checks** — `Ubuntu 24.04 LTS x86_64 (check)`,
  `Windows x86_64 (check)` and `macOS arm64 (check)`.
- **Packaging** — only a push of a `v*` tag builds packages, writes checksums and
  uploads artifacts; those jobs are named `(package)`. Manual runs never package.

## CI caching and dependency installation

- **Caches** — npm downloads, Cargo dependencies and build outputs, and prepared
  Kiwi resources. Rust and Kiwi caches are separated by runner image and
  architecture; changing the Kiwi setup script invalidates its cache. Cached runs
  still perform setup and validation.
- **Install retry** — `ffmpeg-static`'s postinstall is retried because it fetches
  short-lived signed GitHub release assets.

## Package artifacts

| Runner                     | Package                        | Workflow artifact       |
| -------------------------- | ------------------------------ | ----------------------- |
| Ubuntu 24.04 LTS x86_64    | AppImage                       | `electron-ubuntu-24.04` |
| Windows Server 2022 x86_64 | Per-user NSIS `.exe` installer | `electron-windows-2022` |
| macOS 15 arm64             | `.dmg`                         | `electron-macos-15`     |

- Each tag artifact holds its platform package and `SHA256SUMS.txt`; missing
  files fail the upload step.
- Packages include the app icon, ASAR dependencies, native addon, Kiwi
  library/models, FFmpeg/FFprobe binaries and license texts. Windows builds are
  unsigned; macOS builds are not notarized.

Build locally with:

```sh
npm run package    # release addon, renderer and installer in release/
npm run checksums  # hashes files in release/; does not build or publish
```

## Publishing

1. Set the same version in `package.json`, `package-lock.json`,
   `crates/sori-core/Cargo.toml`, `crates/sori-node/Cargo.toml` and
   `crates/Cargo.lock`. Installer filenames use the `package.json` version and
   `electron-builder.yml`'s `artifactName`; the tag matches it.
2. Copy [the template](../.github/releases/ELECTRON-TEMPLATE.md) to
   `.github/releases/<tag>.md`, fill it in and commit it before tagging. Notes
   describe this release only; app-wide capabilities and limitations belong in
   the README.
3. Finish integration review and required checks, then push the `v*` tag from
   the reviewed commit.
4. Wait for the three `(package)` jobs and the Draft release job. The draft
   job gathers the packages, builds one combined `SHA256SUMS.txt`, and
   creates a draft release from the committed notes with all packages
   attached. Test the packages — not only browser fixtures — by downloading
   them from the draft or the run artifacts.
5. Review the draft's assets and checksums before publishing. The combined
   hashes must match each platform manifest kept with the run artifacts
   (they share a filename, so verify each platform separately).
6. Publish the draft when ready. Publishing stays manual on purpose: nothing
   becomes public until a maintainer publishes it. Update checks read GitHub's
   `/releases/latest`, so the published release must be a normal (not draft or
   prerelease) release with a `v*` version tag.

## Before publishing

- **Packaged smoke** — open a copy of an existing library, play a local MKV,
  read a PDF, analyze Korean text and save vocabulary. Work on a copy or
  temporary library; never reset a user's library.
- **YouTube** — run `npm run test:youtube-live` to check live search,
  continuation, channel resolution and the uploads feed, then confirm a Korean
  caption fetch in the packaged app. These use unofficial endpoints and can
  change without notice.
- **Checksums** — verify them against the actual attached files.
- **Dictionary packs** — the workflow builds both bundled packs (KRDict and
  English Wiktionary) from their pinned snapshots into `resources/dictionaries/`,
  failing if the Kaikki pack's SHA-256 differs from
  `src/lib/dictionary/pack-catalog.ts`. Confirm both packs are present before
  packaging.
- **Notices** — confirm license texts in `resources/licenses/` and `resources/kiwi/`.
- **Gaps** — record platform behavior and live online responses not exercised.

## Build limitations

- Production renderer builds report a large-chunk advisory for the renderer
  bundle. Review it when the build output changes; it is not a release blocker
  on its own.
