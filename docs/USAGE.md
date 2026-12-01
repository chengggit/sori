# Using Sori

## Welcome

On first launch, a welcome dialog offers document and local video imports.
Imports stay in the dialog and add items to Library. Document import offers
a TXT/PDF file picker or pasted text; video import opens a native picker. **Next**
opens optional YouTube setup, with a short Google Cloud API-key guide and a masked
key field. **Save and continue** saves the key and opens channel subscriptions;
an already configured environment key can also be used. Add channel links or
@handles, then choose **Finish** to load the Home feed.

**Back** revisits a step. **Skip setup** or **Finish** dismisses welcome for future
launches. Escape and outside clicks do not close welcome. Local reading, playback
and vocabulary need no API key.

## Home

Home shows your most recently watched local or YouTube video with saved progress
and a Resume link. Local resume works offline. The banner is hidden when there
is no watching history or the latest watched video has reached its final second;
it does not fall back to an older unfinished video. Remaining time appears below
the progress bar on the right. Its YouTube video is omitted from Home discovery
and search results while the banner is shown. Home video cards show channel pictures;
these load online with the configured YouTube API key and are cached for the app
session. Continue Watching and History show channel names without profile pictures.
View counts and relative posting dates on video cards and History share the same
batched lookup; hover the posting date for its exact date and time. Continue
Watching only shows the channel name. Unavailable metadata stays hidden. Initials
appear on cards when channel pictures are unavailable.

The search field in the header searches YouTube. With an API key configured,
Home discovers uploads from the channels managed in Explore. Refresh reloads
the feed, keeps the newest upload first and shuffles the remaining subscribed
uploads. Scrolling near the bottom automatically loads another page without
reordering existing cards. While more pages are available, incomplete rows are
buffered until they can fill the grid's current
column count (three on wide windows, two on medium windows, one on narrow
windows). The final page shows all remaining videos, including a short last
row. Failed page loads pause automatic loading and offer Retry.
Search results keep YouTube's order.
Paste YouTube link opens an embeddable
video without an API key. YouTube videos open in Watch.

Home and Explore offer **Open Settings** when no YouTube API key is configured.
This opens the Settings dialog directly to **Connections**.
With a key and no subscriptions, **Subscriptions** opens the channel manager over the current page.

Home keeps its discovery feed and loaded pages for the app session. Switching
pages keeps populated results; use Refresh to fetch new videos. Empty discovery
rechecks configuration when you return. Continue Watching
updates from local playback progress when you return.

## Library

Library separates text/PDF covers and local video cards. Search matches titles;
video cards show stored playback progress. Open a cover to read or watch. Hover
or keyboard-focus a card to reveal its item menu; touch layouts keep menus visible.

Import text opens a dialog for pasted text or a native TXT/PDF file picker.
Text entries can be edited from their item menu. PDFs remain read-only in the
text editor. Delete removes a document and any managed PDF copy; removing a video
only removes its library entry and leaves the original media file on disk.

## Reading and vocabulary

Import TXT files or PDFs, or paste text in Library. Click Korean words to
analyze them and save vocabulary with context. Meanings, notes, and tags can be
edited later; saving words with your own meaning works offline. The Analysis tab
shows Kiwi word breakdowns and parts of speech alongside dictionary definitions.
Each part, including endings, particles and auxiliaries, fetches its meaning from
the selected dictionary with the same KRDict-to-Wiktionary fallback. Grammar-part
results are filtered by part of speech. Missing entries are shown explicitly;
there are no handwritten grammar explanations. Segmentation works offline, while
fetching new meanings requires a connection. Each open document caches up to
200 recent lookup results in memory, including breakdown meanings. Repeated
lookups reuse them even after the sidebar closes. Leaving the document clears
the cache; changing dictionary settings also invalidates it. Failed requests
remain retryable.
When KRDict has no definition or returns an error, lookup tries Wiktionary.
Only Korean ranges respond to hover and clicks; foreign text, punctuation, emoji
and standalone numbers stay plain. Numbers attached to Korean, such as `3,000회`,
remain part of the word. In normal text documents, Ctrl/Cmd + scroll wheel zooms
the reading text and line spacing without changing the application zoom.

Vocabulary lists your saved words with search, type filters and sorting. Click a
word to open its details on the right; drag the divider to resize it, or focus
the divider and use Left/Right. Escape closes the details. The three-dot menu
offers **Edit** and **Remove**; removal asks for confirmation. Editing the
dictionary form, meaning, tags or note keeps the original word and source context.
A note needs a meaning. Saved context and meanings remain after removing their
source document or video from Library.

PDFs offer **Book** and **Scroll** views. In Book view, turn pages with the
toolbar arrows, Left/Right keys, or blank areas near the left/right page edges.
Click-to-turn zones occupy the outer 8% on each side, capped at 56px; clicking
the middle of a page does not turn it.
Book fits the page to the window; Scroll lists wider pages continuously. The
mode toggle preserves the current page. Use the −/+ buttons, Ctrl/Cmd + Shift +
Plus/Minus, Ctrl/Cmd + scroll wheel, or click the percentage to reset to 100%. In
PDF view those shortcuts zoom the document instead of the app. Scanned PDFs
can be viewed, but word selection requires an embedded text layer.

Reading and player progress are saved locally and restored when you reopen an
item.

## Watching

| Control                 | Action                      |
| ----------------------- | --------------------------- |
| Space                   | Play/pause                  |
| Left/Right              | Seek five seconds           |
| F / Esc                 | Enter/exit fullscreen       |
| C                       | Show/hide captions          |
| Transcript timestamp    | Seek to that line           |
| Caption/transcript word | Look up and save vocabulary |

Local Watch uses controls over the video: timeline, play/pause, mute, volume,
CC and fullscreen. Controls fade during playback and remain visible while paused.
Open **CC** for primary/secondary tracks, **Show subtitles**, and **Add subtitle
files**. Attached SRT/VTT content is saved locally and restored on reopening.

The transcript sits below the video. Its timestamps seek; Korean words open the
analysis sidebar. Manual scrolling pauses following and offers **Resume follow**;
following also resumes after five seconds without interaction. **Add transcript**
imports a UTF-8 TXT file. Switch between text and timed subtitles, or use the
three-dot menu to replace/remove the text. Text reading position is saved locally.

Clicking a caption word pauses playback and opens a compact definition popup.
Use its bookmark to save quickly, or **Open full analysis** for meanings, tags,
notes and dictionary tabs. Closing lookup resumes playback only if it was playing
when lookup began. Fullscreen keeps lookup tools inside the player.

YouTube opens in the same Watch layout with its embedded player controls and
cached/fetched transcript. Its playback and codec support remain controlled by
YouTube. Local playback uses Chromium's supported codecs; alternate local audio
track selection is not currently exposed.

The sidebar's Sources section appears only on Analysis. Embedded dictionary hints
hide after the frame loads. KRDict loads its mobile website in an isolated
Electron browser view. This website tab works without an API key. It follows
sidebar resizing and zoom, hides behind app dialogs and when inactive, and closes
after the sidebar has remained dismissed for 30 seconds. Open in browser is
available.

## History

History combines local and YouTube watch records, newest first by their saved
watch timestamps. Local imports without a watch record stay in Library until
playback progress is recorded. Duration badges and progress bars use stored
values; videos with an unknown duration show the time watched instead.

Open a row to resume in Watch; Back returns to History and restores your list
position for this app session. If an original local
video was moved or removed, History keeps the record and shows the error without
leaving the list. History reads saved titles and progress locally; YouTube
playback and remote thumbnails still need a connection. Local thumbnails are
prepared as rows come into view. YouTube rows show channel names, view counts and
relative posting dates when online metadata is available; they omit channel
profile pictures. Those optional fields can be absent offline without affecting
saved progress or the ability to open a row.

## Word analysis and saving

Click a Korean word in Reader or a Watch transcript to open the shared panel.
Analysis looks up the selected word and its dictionary form automatically. Click
a meaning to select it, then use the bookmark button to open Save word. You can
change the word, meaning, comma-separated tags and optional note before saving.
Words can also be saved with your own meaning offline, or without a meaning.
Open a filled bookmark to edit or remove the saved entry.

Dictionary tabs stay beside Analysis. Papago is included by default. Use arrow keys to switch tabs and drag
to reorder the enabled dictionaries. The save draft survives tab
switches; inactive embedded pages are released after 30 seconds. Closing the sidebar
keeps its loaded tabs hidden for 30 seconds so reopening can reuse them. Selected
reading words remain underlined while analysis is open. If a dictionary
refuses embedding, use Open in browser. Embedded pages use slim 4px scrollbars.
Sources lists the loaded definition links.

## Dictionaries

Choose the analysis dictionary in Settings. Wiktionary is the default and
doesn't need an API key. Selecting KRDict reveals its key field; saving a key
switches analysis to KRDict, which falls back to Wiktionary on missing definitions
or lookup errors. Saved meanings remain available offline; live lookups need internet.

Embedded lookup tabs (Naver, KRDict, Papago and named custom HTTPS templates) are
separate from the analysis provider. Enable, drag-reorder, or remove them in
Settings.

## YouTube

Open **Explore** to search YouTube or browse History, Science & nature, Food &
cooking, Comedy, Interviews, Arts & crafts, Music, and Daily life. Search and
topics require a YouTube Data API key in Settings. Home’s **Paste YouTube link**
opens an embeddable video in Watch without a developer key. A saved key takes priority
over `SORI_YOUTUBE_API_KEY` or `.env.local`; removing it restores that fallback.

**Subscriptions** opens channel management. Type one complete Korean syllable or
at least two other characters to see
channel suggestions after a short pause. Suggestions show channel pictures, names
and handles; click **Add**, or use Up/Down and Enter to add the highlighted channel.
Escape dismisses suggestions. Suggestions require a YouTube API key and a
connection. Handles, channel IDs and pasted links can also be added directly.
Recent searches are reused for five minutes while the page remains open.
The popup shows circular channel pictures and names;
profile pictures are loaded in batches and reused during the app session, with
initials if unavailable. The subscribed feed appears on Home.
Scroll near the end or use
**Load more** to append results. Failed requests offer Retry and retain loaded
pages. Search settings and channel errors remain separate.

Watch's Back action returns to Explore for videos opened there. Explore keeps
its last results and scroll position in memory for up to 15 minutes; restarting
the app clears this view state.

YouTube Watch has a captions icon over the bottom-right area of the embed. Its
primary and secondary selectors list available manual and automatic captions
without downloading every
track. Korean is selected first when available; secondary starts Off. Other tracks
are fetched when selected and reused during the watch session. Saved Korean
captions remain available offline. Selecting another primary language keeps the
saved Korean captions; other languages are cached for the current Watch session. Listing and fetching captions use the optional
YouTube transcript helper; a failed request shows an error and the list can be retried.
Python and the helper dependency are not bundled. Source setup and `SORI_PYTHON`
configuration are described in [DEVELOPING.md](../DEVELOPING.md#optional-youtube-caption-helper).
The captions and fullscreen icons fade after about 2.5 seconds of inactivity during
playback and reappear on pointer movement. Use Sori's fullscreen icon beside captions
to keep subtitle controls and lookup available in fullscreen.

## Settings

Settings covers appearance (system/light/dark), dictionary provider and keys,
YouTube key, and embedded tab order. All preferences are stored locally.

The sidebar opens Settings over your current page. Choose **General** for
appearance, **Dictionaries** for the analysis provider, KRDict key and embedded
tabs, or **Connections** for YouTube. Escape or the close button returns to your
page. The direct `#/settings` route offers the same controls. Ctrl/Cmd + Shift +
Plus / Minus zooms the application, and 0 resets it, except in PDF view where
those keys zoom the document instead.

Keys save when you press Enter or leave their field. Saved keys appear masked in
the field, so you can edit or replace them directly. Clearing a key field and
leaving it removes the saved key; removing the KRDict key also returns analysis
to Wiktionary, and removing the YouTube key restores the environment fallback,
if configured. Failed saves keep the entered text for retry.

Embedded tabs can be disabled and re-enabled. Turning a tab off keeps its place
in the list. Drag anywhere on a dictionary row except its checkbox or remove
button, or focus the grip and press Up/Down, to change its order. Only the checkbox
toggles a tab; clicking its name does not. Row text cannot be selected.
Custom dictionaries need a name and an HTTPS URL without a
username or password; use `{word}` for the selected word.

## Offline behavior

Reading, local playback, Korean analysis, vocabulary and saved meanings work
offline. Dictionary lookups, YouTube search/discovery and caption fetching need
an internet connection. No account or AI service is ever required.
