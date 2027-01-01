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

| Area     | Capabilities                                                                                                                                                                                   |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Library  | Import, organize, inspect, resume, and remove supported local media                                                                                                                            |
| Reading  | Read TXT/PDF content, select Korean words, highlight saved and known words, and retain reading progress                                                                                        |
| Watching | Play local videos with interactive subtitles, highlight words in transcripts and captions, and retain playback progress                                                                        |
| Analysis | Analyze Korean words and morphemes locally with Kiwi                                                                                                                                           |
| Review   | Save words and selected meanings; browse/edit/remove entries; import or export JSON/CSV vocabulary; configure review limits; study filter decks with scheduled flashcards and repetition state |
| Storage  | Persist library, vocabulary, and progress locally                                                                                                                                              |

## Dictionaries

- The built-in Basic Korean Dictionary pack provides Korean-to-English definitions
  offline and is the default provider. (The same dictionary was previously available
  online through the KRDict API; the bundled pack replaces that provider.)
- Providers form a user-ordered priority list: lookups try each enabled dictionary in
  order until one has a definition. If every provider fails, the last error remains
  visible.
- Saved meanings and attribution remain available offline.
- Full entries open in the browser. Embedded tabs support Naver, KRDict, Papago,
  and custom lookup URLs, with a saved, user-controlled order.
- The KRDict tab loads its mobile website in an isolated Electron browser view
  without an API key. Other dictionary tabs use iframes.

Dictionary definitions are separate from local morphological analysis. Breakdown
segments come from Kiwi, while meanings for stems/endings/particles come from the
first dictionary in the priority order that has them; there are no handwritten
grammar notes.
Recent lookup results are cached only for the open document session.

## Word highlighting

- Saved words are colored blue and known words are colored green in the TXT
  reader, both video transcripts, and live Korean captions. PDF pages show the
  two tiers as tinted washes behind the word so the rendered text stays sharp.
- A saved word is known once its current review interval is at least 21 days.
  A due word stays known; an Again grade returns it to the learning tier.
- Matching uses local morphological analysis: saved surface forms, attached
  particles, and normalized dictionary forms match. Multi-word saved phrases
  and non-Korean blocks are not matched.
- Highlighting is on by default, works offline, and can be turned off under
  Settings → General → Reading.

## YouTube

- Play pasted embeddable links online.
- Search and channel discovery are best-effort: Rust reads public YouTube pages
  on the user's device and surfaces readable failures with a retry affordance
  instead of placeholder results.
- Fetch available Korean captions first, select a second language on demand, and
  reuse saved Korean transcripts offline.
- Show subscribed uploads on Home from each channel's uploads playlist, with
  Shorts and ongoing live streams omitted; public RSS is the fallback when a
  playlist page is unavailable. The feed keeps each channel's newest uploads,
  about 300 videos in total shared across subscriptions and at least five from
  every channel that loads. Search videos and manage subscriptions from Home. If
  some channels fail while others load, keep the successful videos and show a
  non-blocking notice with Retry. There is no older-history pagination.
- Show channel avatars, views and posting dates on discovery cards when available.
  Continue Watching omits completed latest history and excludes its current video
  from Home discovery; History keeps channel names and metadata without avatars.
