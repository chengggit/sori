# Builds and releases

This guide covers CI validation, package artifacts and manual GitHub releases.
The workflow is [Electron builds](../.github/workflows/build-electron.yml).

## CI events

| Event                                         | Validation               | Packages, checksums and package uploads |
| --------------------------------------------- | ------------------------ | --------------------------------------- |
| Pull request                                  | Selected affected checks | No                                      |
| Push to `main`                                | Selected affected checks | No                                      |
| Manual `workflow_dispatch` on a branch or tag | Linux, Windows and macOS | No                                      |
| Push of a `v*` tag                            | Linux, Windows and macOS | Yes, after validation                   |

PRs and pushes to `main` select checks from the changed files:

| Changed files                                                                       | Validation                                                                              |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Documentation only                                                                  | No builds or tests                                                                      |
| Renderer code, frontend tests or fixtures                                           | Typecheck, unit tests, renderer build and browser tests on Linux                        |
| Rust code or native smoke scripts                                                   | Clippy, core tests, addon build and native/database/media smokes on all three platforms |
| Electron code                                                                       | Native checks on all platforms, plus Electron and renderer checks on Linux              |
| Electron tests only                                                                 | Electron tests on Linux                                                                 |
| Kiwi setup or licenses                                                              | Native checks on all platforms and setup tests on Linux                                 |
| Script tests only                                                                   | Script/setup tests on Linux                                                             |
| Shared bridge contracts, dependencies, build/CI configuration or unrecognized paths | Full validation on all platforms                                                        |

Mixed changes select the union of affected checks. Formatting runs once on Linux
for non-documentation changes. Database upgrade checks use temporary libraries to
verify older SQLite schemas remain readable without losing existing data; they
are not a test of migrating the application framework.

Manual runs and version tags always select full validation. Only `v*` tag pushes
package and upload artifacts. Ordinary branch pushes do not start a separate
push run; an open PR receives its PR checks. Documentation exemptions cover root
Markdown files, `docs/**`, and Markdown release notes under `.github/releases/`.

The detection job and all three required platform checks always report a result.
Platforms with no selected checks use lightweight Linux jobs without toolchain
installation, avoiding Windows/macOS runner queues for frontend-only changes.
Workflow-level path filters are avoided so required checks cannot remain pending.
Unknown files, empty diffs and missing event history select full validation;
Git/detection failures fail the required checks rather than skipping validation.

Keep these check names stable: repository rules require them before a PR can merge:

- `Ubuntu 24.04 LTS x86_64 (check)`
- `Windows x86_64 (check)`
- `macOS arm64 (check)`

Tag jobs use the `(package)` suffix. The Package, Checksums and artifact-upload
steps all require a push event and a `refs/tags/v` ref. Manual runs never package,
even when a tag is selected. Failed required checks must be resolved rather than
bypassed; the repository currently permits squash merging.

## Package artifacts

| Runner                     | Package                        | Workflow artifact       |
| -------------------------- | ------------------------------ | ----------------------- |
| Ubuntu 24.04 LTS x86_64    | AppImage                       | `electron-ubuntu-24.04` |
| Windows Server 2022 x86_64 | Per-user NSIS `.exe` installer | `electron-windows-2022` |
| macOS 15 arm64             | `.dmg`                         | `electron-macos-15`     |

Each tag artifact contains its platform package and `SHA256SUMS.txt`. Missing
package artifacts fail the upload step. Packages bundle the app icon, native
addon, Kiwi library/models and static FFmpeg/FFprobe binaries. Windows builds are
unsigned; macOS builds are not notarized.

Local packaging remains available independently of CI:

```sh
npm run package
npm run checksums
```

The first command builds the release addon, renderer and installer into
`release/`. The second hashes the package files in that directory; it does not
build them. These local commands do not publish anything.

## Version tags and publication

1. Set the intended app version in `package.json` and its lockfile metadata.
   Installer filenames use that version and `electron-builder.yml`'s
   `artifactName`; the version tag should match it, for example `vX.Y.Z`.
2. Copy [the Electron release template](../.github/releases/ELECTRON-TEMPLATE.md)
   to `.github/releases/<tag>.md`. Fill in the changes, platform checks and known
   limitations, then commit the notes before tagging.
3. Complete integration review and required CI checks. Create and push the
   intended `v*` tag from the reviewed release commit.
4. Wait for all three tag jobs to pass and download their workflow artifacts.
   Test the actual packages, not only the renderer/browser fixtures.
5. Verify each platform's checksum manifest. Each archive uses the same manifest
   filename, so keep the archives separate when extracting. To publish a single
   combined manifest, collect all package files in `release/` and run
   `npm run checksums` again over that combined directory.
6. Create the GitHub release manually with the tag, the committed notes as its
   description, all platform packages and the combined `SHA256SUMS.txt`. Review
   the assets and checksums before publishing.

CI does not create a draft release, attach the notes to a release or publish one.
Those Qt-era automation steps were not carried into this Electron workflow.

## Before publishing

- Verify a packaged app opens an existing library, plays a local MKV, reads a
  PDF, analyzes Korean text and saves vocabulary. Use a copy or temporary library
  for any smoke check that writes data; never reset a user's library.
- Check checksums against the actual attached package files.
- Confirm bundled dependency notices for Kiwi, FFmpeg, fonts and icons.
- Record any platform behavior or live online responses not exercised.
- Arrange Windows signing and macOS Developer ID signing/notarization if the
  release needs them; neither is configured by default.

## Known release limitations

- Standalone Python and the optional caption helper dependency are not bundled.
  Caption fetching needs a suitable local Python environment; see
  [the helper setup](../DEVELOPING.md#optional-youtube-caption-helper).
- macOS packaging targets arm64 only.
- Local playback depends on Chromium's supported codecs; alternate audio-track
  selection is not exposed in the current UI.
- Production renderer builds currently report a large-chunk advisory.
