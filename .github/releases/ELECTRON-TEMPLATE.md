# Sori Electron release (TEMPLATE)

Copy this file to `.github/releases/<version>.md` and fill it in before tagging
an Electron release. A `v*` tag push builds package artifacts after validation.
Use this file as the description when creating the GitHub release manually; CI
does not create or publish the release.

## What's included

- Local reading, watching, Korean analysis and vocabulary, all offline.
- Embedded dictionaries and optional YouTube features.

## Platform notes

- Linux AppImage, Windows per-user installer, and macOS DMG.
- Windows builds are unsigned; macOS builds are not notarized.
- Packages bundle Kiwi resources and FFmpeg/FFprobe; verify SHA256SUMS.txt.

## Known limitations

- Review the known limitations in [the release guide](../../docs/RELEASING.md)
  and record any additional issues found while validating these packages.
