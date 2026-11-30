# Release notes

Write each version's notes in its own Markdown file, matching the tag exactly:
`v1.0.0` uses `.github/releases/v1.0.0.md`.

Commit the notes before creating and pushing the tag. Write the Markdown as you
want it to appear in the GitHub release description.

Only `v*` tag pushes upload package artifacts. PRs, main pushes and manual runs
validate without packaging. After the tag jobs pass, download each platform
artifact and verify its package against its included `SHA256SUMS.txt`. Keep the
platform manifests separate when extracting; combine all packages and regenerate
a single manifest before attaching release assets.

Create the GitHub release manually with the packages, combined checksum manifest
and the matching Markdown as its description. CI does not create a draft or
publish a release. See [ELECTRON-TEMPLATE.md](ELECTRON-TEMPLATE.md) for a starting
point and [the release guide](../../docs/RELEASING.md) for the full procedure.
