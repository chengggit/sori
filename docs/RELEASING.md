# Builds and releases

CI validates and packages; publication is manual. The workflow is
[Electron builds](../.github/workflows/build-electron.yml).

## CI events

| Event                                         | Validation               | Packages / uploads |
| --------------------------------------------- | ------------------------ | ------------------ |
| Pull request                                  | Selected affected checks | No                 |
| Push to `main`                                | Selected affected checks | No                 |
| Manual `workflow_dispatch` on a branch or tag | Linux, Windows and macOS | No                 |
| Push of a `v*` tag                            | Linux, Windows and macOS | Yes, after checks  |

## Check selection

| Changed files                                                  | Validation                                                                     |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Documentation and local tooling                                | No builds or tests                                                             |
| Renderer, frontend tests or fixtures                           | Typecheck, unit tests, renderer build, browser tests on Linux                  |
| Rust or native smoke scripts                                   | Clippy, core tests, addon build, native/database/media smokes on all platforms |
| Electron code                                                  | Native checks on all platforms, plus Electron and renderer checks on Linux     |
| Electron tests only                                            | Electron tests on Linux                                                        |
| Kiwi setup or licenses                                         | Native checks on all platforms and setup tests on Linux                        |
| Script tests only                                              | Script/setup tests on Linux                                                    |
| Bridge contracts, dependencies, build/CI config, unknown paths | Full validation on all platforms                                               |

- **Union** — mixed changes run the union of affected checks; formatting runs
  once on Linux for non-exempt changes.
- **Static checks** — Prettier, ESLint, Stylelint and Knip run on Linux whenever
  any non-exempt path changed; Rust formatting runs with native checks.
- **Docs and tooling exemption** — root Markdown, `docs/**`, `images/**`,
  `.agents/**`, `.opencode/**`, `.vscode/**`, `.gitignore` and `.github/` files
  outside `workflows/` and `actions/` skip builds and tests. Workflow and action
  changes still run full validation.
- **Full validation** — manual runs, version tags, unknown files, empty diffs and
  missing event history. Migration checks use temporary libraries to verify
  schema initialization preserves stored documents and media.
- **Always report** — detection and all three platform checks report a result;
  platforms with no selected checks use lightweight Linux jobs. No workflow path
  filters; detection failures fail the required checks.
- **Required checks** — `Ubuntu 24.04 LTS x86_64 (check)`,
  `Windows x86_64 (check)` and `macOS arm64 (check)`. Resolve failures; squash
  merging is permitted. Branch pushes rely on the open PR's checks.
- **Tag packaging** — tag jobs use `(package)`. Packaging, checksums and uploads
  require a push to `refs/tags/v`; manual runs never package.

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

1. Set the version in `package.json` and lockfile metadata. Installer filenames
   use that version and `electron-builder.yml`'s `artifactName`; the tag matches it.
2. Copy [the template](../.github/releases/ELECTRON-TEMPLATE.md) to
   `.github/releases/<tag>.md`, fill it in and commit it before tagging. Notes
   describe this release only; app-wide capabilities and limitations belong in
   the README.
3. Finish integration review and required checks, then push the `v*` tag from
   the reviewed commit.
4. Wait for all three `(package)` jobs, download the artifacts and test the
   packages — not only browser fixtures.
5. Verify each platform manifest separately (they share a filename). For one
   combined manifest, gather all packages in `release/` and rerun
   `npm run checksums`.
6. Manually create the GitHub release with the tag, committed notes, all packages
   and the combined `SHA256SUMS.txt`. Review assets and checksums before publishing.

## Before publishing

- **Packaged smoke** — open an existing library, play a local MKV, read a PDF,
  analyze Korean text and save vocabulary. Use a copy or temporary library for
  anything that writes; never reset a user's library.
- **Checksums** — verify them against the actual attached files.
- **Notices** — confirm license texts in `resources/licenses/` and `resources/kiwi/`.
- **Gaps** — record platform behavior and live online responses not exercised.
- **Signing** — arrange Windows signing and macOS notarization if needed; neither
  is configured by default.

## Known limitations

- Caption fetching needs internet and uses unofficial YouTube endpoints; verify
  a live Korean fetch in a packaged app.
- Keyless discovery is best-effort and uses unofficial public endpoints; verify
  live search, continuation, channel resolution and the uploads feed with
  `npm run test:youtube-live` before release. YouTube can change or rate-limit
  these responses; search has no key-based fallback.
- macOS packaging targets arm64 only.
- Playback depends on Chromium's codecs; alternate audio tracks are not exposed.
- Production renderer builds report a large-chunk advisory.
