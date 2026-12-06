# Product

Sori is a local-first desktop app for learning Korean through media.
Users choose their own content, read or watch it, explore Korean words, and save
vocabulary with its original context.

## Principles

- Prioritize immersion and independent learning.
- Core reading, watching, analysis, and vocabulary work offline without accounts or AI.
- Users own their content, library, and learning data.
- Reading and watching share one vocabulary collection.
- Online services are optional.

## Current scope

| Area       | Capabilities                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------------ |
| Library    | Import, organize, inspect, resume, and remove supported local media                              |
| Reading    | Read TXT/PDF content, select Korean words, and retain reading progress                           |
| Watching   | Play local videos with interactive subtitles and retain playback progress                        |
| Analysis   | Analyze Korean words and morphemes locally with Kiwi                                             |
| Vocabulary | Save words and selected meanings, browse/edit entries, review source context, and remove entries |
| Storage    | Persist library, vocabulary, and progress locally                                                |

## Dictionaries

- Wiktionary provides online Korean-to-English definitions without an API key.
- KRDict is an alternative API provider requiring a key. Empty results and errors fall back
  to Wiktionary; if the fallback also fails, its error remains visible.
- Saved meanings and attribution remain available offline.
- Full entries open in the browser. Embedded tabs support Naver, KRDict, Papago,
  and custom lookup URLs, with a saved, user-controlled order.
- The KRDict tab loads its mobile website in an isolated Electron browser view
  without an API key. Other dictionary tabs use iframes. The Analysis provider
  remains a separate API-backed lookup requiring a key when KRDict is selected.

Online definitions are separate from local morphological analysis. Breakdown
segments come from Kiwi, while meanings for stems/endings/particles come from the
selected dictionary and its fallback; there are no handwritten grammar notes.
Recent lookup results are cached only for the open document session.

## YouTube

- Play pasted embeddable links online without a developer API key or account.
- Search and channel discovery are keyless and best-effort: Rust reads public
  YouTube pages on the user's device and surfaces readable failures with a retry
  affordance instead of placeholder results.
- Fetch available Korean captions first, select a second language on demand, and
  reuse saved Korean transcripts offline.
- Show subscribed uploads on Home from each channel's public `UU...` uploads
  playlist, with Shorts, ongoing live streams and titled live broadcasts filtered
  out by length, badge and title; search and browse topics in Explore. The stored
  uploads playlist ID drives the feed. Public RSS is a fallback when a playlist
  page is unavailable, and there Shorts are also dropped by comparing against the
  channel's Shorts tab. If both
  fail for some channels while others load, the feed keeps the successful videos
  and shows a non-blocking notice with Retry. There is no older-history
  pagination.
- Show channel avatars, views and posting dates on discovery cards when available.
  Continue Watching omits completed latest history and excludes its current video
  from Home discovery; History keeps channel names and metadata without avatars.
