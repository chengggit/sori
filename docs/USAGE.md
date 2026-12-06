# Using Sori

A short guide to the main parts of Sori. The welcome screen on first launch
covers setup, so this page sticks to everyday use.

## Finding your way around

- **Home** shows your latest video with a **Resume** link, plus a feed from your YouTube subscriptions.
- **Library** holds your documents and local videos.
- **Explore** is for searching YouTube and managing channel subscriptions.
- **History** lists what you've watched, newest first. Open a row to pick up where you left off.
- **Vocabulary** is your saved words.

## Adding content

- **Documents:** in Library, choose **Import text** to paste text or pick a TXT or PDF file.
- **Local videos:** import them from Library. Your original file stays where it is, even if you remove it from Sori later.
- **YouTube:** use **Paste YouTube link** on Home. No API key is needed for any YouTube feature.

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

Search in **Explore**, add channels from the **Subscriptions** dialog, and see
their recent uploads in the Home feed. No API key or account is needed.

- **Search is best-effort.** It reads public YouTube pages from your device. If
  YouTube is busy or blocks a request, the error says what happened and offers
  **Retry**; Sori never shows placeholder results. Results vary with YouTube's
  responses and can include a next page of more videos.
- **Subscriptions use each channel's uploads playlist.** The feed shows a full
  page of recent uploads, with Shorts and live streams removed. There is no
  older-history pagination. Public RSS remains a fallback. If some channels fail
  while others load, the feed stays visible and shows a non-blocking notice with
  Retry. On Home, the feed-order control beside **Videos on YouTube** switches
  between **Shuffle** (newest upload pinned, the rest mixed across channels) and
  **Newest** (every channel's videos sorted together by publish date, newest
  first); Sori remembers the choice.
- **Video metadata and captions** use separate public endpoints, so they can
  keep working when search is unavailable.

## Looking up and saving words

Click a Korean word in the reader or a transcript to open the analysis panel.

1. See how the word breaks down: parts of speech, endings, particles, and definitions.
2. Click a meaning, then the bookmark to save it.
3. Add your own meaning, tags, or a note if you like. Sori keeps the sentence the word came from.

You can save a word with your own meaning, or none at all. Click a filled bookmark to edit or remove it.

## Vocabulary

Your saved words, with search, filters, and sorting. Click a word to see its
details, and use the three-dot menu to edit or remove it. Saved words keep their
context even if you delete the original document or video.

## Dictionaries and API keys

YouTube needs no key. Only the optional KRDict analysis dictionary uses one,
added in **Settings**:

| Setting             | What it does                                                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Analysis dictionary | **Wiktionary** is the default. Add a **KRDict** key to use it instead, with Wiktionary as the fallback.                      |
| Embedded tabs       | Naver, KRDict, Papago, and custom dictionaries show up beside Analysis. Turn them on or off and drag to reorder in settings. |

Custom dictionaries need a name and an HTTPS link, with `{word}` where the word goes.

The saved KRDict key is write-only: Sori never shows it again. Enter a new key
to replace it, or use **Remove key** to delete it.

We recommend KRDict as your main dictionary.
Request a key through the
[KRDict API application page](https://krdict.korean.go.kr/eng/openApi/openApiRegister),
then add it in Settings.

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
| Reading and Korean analysis   | Dictionary lookups      |
| Local video playback          | YouTube search and feed |
| Vocabulary and saved meanings | YouTube captions        |

No account or AI service is ever required.
