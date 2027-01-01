# Using Sori

A short guide to the main parts of Sori. The welcome screen on first launch
covers setup, so this page sticks to everyday use.

## Finding your way around

- **Home** shows **Continue Watching** for your latest video, plus a feed from your YouTube subscriptions.
- **Library** holds your documents and local videos. Sort both shelves newest-first or by title with the sort button in the toolbar; document cards show how far you've read.
- **Explore** is for searching YouTube, browsing topics, and managing channel subscriptions.
- **History** lists what you've watched, newest first. Open a row to pick up where you left off.
- **Review** holds your saved words in **Decks** and **Browse**.

## Adding content

- **Documents:** in Library, choose **Import text** to paste text or pick a TXT or PDF file.
- **Local videos:** import them from Library. Your original file stays where it is, even if you remove it from Sori later.

## Reading

Open any text or PDF from Library and click a Korean word to look it up.

- **PDFs** have two views: **Book** (one page at a time, turn with the arrows, Left/Right keys, or the page edges) and **Scroll** (continuous).
- **Ctrl/Cmd + scroll** zooms the reading text.
- Your place is saved and restored when you reopen.

## Watching

Open a video from Library, Home, or History.

- **Subtitles:** open **CC** to pick tracks or add your own SRT/VTT files.
- **Transcript:** sits below the video. Click a timestamp to jump there, or click a Korean word to look it up. You can also import your own TXT transcript.
- **Caption words:** click one in the video to pause and see a quick definition. Resume closes it and keeps playing.
- **YouTube videos** work the same way, using the captions YouTube provides.

## YouTube discovery

Search or browse topics in **Explore**, add channels from the **Subscriptions**
dialog, and see their recent uploads in the Home feed. No account is needed.

- **Search** can fail when YouTube is busy or blocks requests. Sori shows what
  went wrong and offers **Retry** instead of placeholder results. Results can
  include more pages of videos.
- **Subscriptions** show recent uploads from your channels on Home, without
  Shorts or live streams. Older uploads are not shown.
- If some channels cannot load, the feed keeps the channels that did and shows a
  notice with **Retry**.
- The feed-order control beside **Videos on YouTube** switches between
  **Shuffle** (newest upload pinned, the rest mixed across channels) and
  **Newest** (all channels sorted by publish date, newest first). Sori remembers
  your choice.

## Looking up and saving words

Click a Korean word in the reader or a transcript to open the analysis panel.

1. See how the word breaks down: parts of speech, endings, particles, and definitions.
2. Click a meaning, then the bookmark to save it.
3. Add your own meaning, tags, or a note if you like. Sori keeps the sentence the word came from.

You can save a word with your own meaning, or none at all. Click a filled bookmark to edit or remove it.

Saved words are colored blue in the TXT reader, PDF reader, video transcripts,
and live captions; known words are colored green. A word becomes known once
its review interval reaches 21 days. PDF pages use a tinted wash behind the
word instead of recoloring the text. Turn highlighting off under **Settings →
General → Reading**.

## Review

Open **Review** to see **Decks** or switch to **Browse** for the full saved-word
list. The sidebar badge shows how many cards are ready.

### Decks

Today's queue shows how many reviews are due today, how many new words are
available today, and how many words are saved; **Review Now** reviews all saved
words. Create decks from **+ New → New deck** as live filters over your saved words:
combine conditions by word, type, tag, source, definition, example, or SRS
status, with `All` / `Any` groups nested as needed. Cards can match multiple
decks, and editing or adding a card updates matching decks automatically.
Decks show live **New**, **Learn**, and **Due** counts, and stay available even
when no cards match. Use a deck row’s three-dot menu to edit its name or
filters, or delete the deck; deleting removes only the filter, so cards stay
saved and can still match other decks.

Use **+ New → New card** to add a saved word directly with its type, definition,
optional example sentence, tags, and starting SRS status. Example sentences are
optional for manually added cards.

Select **Review Now** to review all due words first, then up to today's remaining new words, or
select a filter deck to review only matching cards. Press Space to reveal the
answer, then grade with 1 (**Again** — the card returns later this session), 2
(**Hard**), 3 (**Good**), or 4 (**Easy**); the buttons preview the next interval
for each rating. U undoes the last grade. Cards rotate between word → meaning,
meaning → word, and a cloze exercise using the saved sentence.
Scheduling is fully offline and stored per word.

In **Settings → Review**, you can change **New cards per day** (default 10, 0
pauses new cards; due reviews still appear) and **Cards per session** (0 means
no limit; due reviews come first). The daily new-card limit is shared across
decks and resets at local midnight.

### Browse

Browse shows your saved words with search, filters, and sorting. Click a word
to see its details, and use the three-dot menu to edit or remove it. Saved words
keep their context even if you delete the original document or video.

**Settings → Review → Vocabulary backup** exports all saved words as JSON (a
versioned backup of all entry fields) or CSV (spreadsheet-ready, semicolon-separated
tags). **Import JSON** merges a JSON backup back into your library, skipping words
already saved with the same word and context. Imported words start as new cards
and do not include review schedules or filter decks. CSV is export-only.

## Dictionaries

| Setting       | What it does                                                                                                                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dictionaries  | The built-in Basic Korean Dictionary is the default and works offline, with the bundled English Wiktionary pack enabled behind it as fallback. Drag to reorder the priority list — Sori tries dictionaries in order until one has a definition. |
| Embedded tabs | Naver, KRDict, Papago, and custom dictionaries show up beside Analysis. Turn them on or off and drag to reorder in settings.                                                                                                                    |

Custom dictionaries need a name and an HTTPS link, with `{word}` where the word goes.

## Updates

**Settings → General → Updates** shows the current version and has **Check for
updates**. Sori checks GitHub Releases automatically once a day by default; turn
this off in Settings or in the last onboarding step. When a newer version is
available, a sidebar notice links to the release page. The checker only compares
versions and opens the release page; it does not download or install updates.
Checks need an internet connection.

## Shortcuts

| Key                           | Action                                  |
| ----------------------------- | --------------------------------------- |
| Space                         | Play/pause                              |
| Left/Right                    | Seek five seconds                       |
| F / Esc                       | Enter/exit fullscreen                   |
| C                             | Show/hide captions                      |
| Ctrl/Cmd + Shift + Plus/Minus | Zoom the app (or the document, in PDFs) |

## Offline

| Works offline                 | Needs internet          |
| ----------------------------- | ----------------------- |
| Reading and Korean analysis   | YouTube search and feed |
| Dictionary lookups            | YouTube captions        |
| Local video playback          | Update checks           |
| Vocabulary and saved meanings |                         |
