# Sori Electron release (TEMPLATE)

Copy this file to `.github/releases/<version>.md` and fill it in before tagging
an Electron release. A `v*` tag push builds package artifacts after validation
and creates a draft release from these notes with the packages and a combined
`SHA256SUMS.txt` attached; publishing the draft is a manual step. CI does not
publish the release.

## What's new

- Describe what this release adds or changes, in user-facing terms. App-wide
  capabilities belong in the README, not in release notes.

## Known limitations

- List only limitations of what this release adds or changes. App-wide
  limitations belong in the README, not in release notes.
- Delete this section when the release has none.

This is an early release, so bug reports and feedback are very welcome. If
something breaks or feels confusing, please open an issue.
