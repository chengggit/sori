# Sori

Sori (소리) means **"sound"** in Korean. It's a free, open-source desktop app
for learning Korean by reading and watching videos. You bring your own content,
look up words as you go, and save them with the context you found them in.

## What you can do

- **Read** text files and PDFs, in book or scrolling view.
- **Watch** local videos with interactive subtitles, or play embeddable YouTube videos.
- **Discover** videos with YouTube search and subscriptions, and browse recent
  uploads from your channels on Home.
- **Explore words** with local Korean morphological analysis, definitions, and dictionaries.
- **Collect vocabulary** with meanings, notes, tags, and the context you found it in.
- **See your vocabulary in context** with saved words colored blue and known words
  colored green while reading, watching transcripts, and following captions.
- **Pick up where you left off** with saved reading and playback progress.

Your library, vocabulary, and progress are stored locally. Reading, playback,
Korean analysis, dictionary lookups, and saved vocabulary work offline, with no
account. YouTube features and update checks need an internet connection.

## Previews

### PDF

![](images/pdf_view.webp)

### Video

![](images/youtube_video.webp)

## Getting started

### Installation

Download the latest version from the [releases page](https://github.com/chengggit/sori/releases/latest).

Windows builds are unsigned and macOS builds are not notarized, so the system
may warn you the first time you open the app.

- **Windows:** choose **More info**, then **Run anyway**.
- **macOS:** macOS may say Sori is **damaged** or **corrupted**. That is the
  missing notarization, not a broken download. Move Sori to **Applications**,
  then clear the download flag:

  ```sh
  xattr -cr "/Applications/Sori.app"
  ```

  If it still refuses to open:

  ```sh
  sudo xattr -rd com.apple.quarantine "/Applications/Sori.app"
  ```

  Only do this for a build you trust; it removes macOS's download quarantine
  from that app. If the dialog says **unidentified developer** instead,
  right-click the app and choose **Open**.

To build and run it from source, see [DEVELOPING.md](DEVELOPING.md#build-from-source).

### Usage

Sori opens with a short welcome screen that walks you through the basics. For more details, check out the [usage guide](docs/USAGE.md).

### Known limitations

- YouTube search, subscriptions and caption fetching read public YouTube
  endpoints that can change or rate-limit, so those features can fail and ask
  you to retry. Offline features keep working.
- macOS builds target Apple silicon (arm64) only.
- Playback uses Chromium's built-in codecs, so a file that plays in another
  player may not play here.

## Privacy notice

Sori is local-first. Your library, vocabulary, progress and settings stay on your
device. There is no account, no analytics and no data collection by the project.

Dictionary lookups stay on your device. Optional online features contact
third parties from your device when you use them: embedded dictionary
websites, YouTube playback, captions and discovery, and update checks against
GitHub Releases. Update checks send only the app version and standard request
metadata; automatic checks can be turned off in Settings or during onboarding.
Each request carries only what that feature needs — a word to look up, a video
or channel ID, a search query, or the app version — and goes straight from your
device to the service. Sori does not upload your library or saved words.
Third-party services have their own terms and privacy policies, and Sori is not
affiliated with them.

## Contributing

Contributions are welcome! Feel free to open issues, share ideas, report a problem, or submit PRs. A small fix, a clearer explanation, or a bug report all help.

[CONTRIBUTING.md](CONTRIBUTING.md) is a good place to start.

## Acknowledgements

Huge thanks to these projects and the people behind them:

- [Kiwi](https://github.com/bab2min/Kiwi) & [Kiwi-rs](https://github.com/JAICHANGPARK/kiwi-rs): Korean morphological analyzer and its Rust bindings.
- [Electron](https://www.electronjs.org/) & [Svelte](https://svelte.dev/): cross-platform desktop runtime and frontend UI framework.
- [FFmpeg](https://ffmpeg.org) (ffmpeg & ffprobe): reads video metadata, extracts embedded subtitle tracks, and generates thumbnails for local videos.
- [YouTube Transcript Plus](https://github.com/ericmmartin/youtube-transcript-plus): YouTube caption and transcript extraction.
- [Wiktionary](https://www.wiktionary.org/): dictionary definitions and example sentences, licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [KRDict](https://krdict.korean.go.kr/eng) (Basic Korean Dictionary, National Institute of Korean Language): Korean dictionary definitions, licensed under [CC BY-SA 2.0 KR](https://creativecommons.org/licenses/by-sa/2.0/kr/).
- [Lute](https://github.com/LuteOrg/lute-v3): the inspiration behind Sori.

The following typefaces and icons are used in Sori: [Inter](https://rsms.me/inter/), [Noto Sans KR](https://fonts.google.com/noto/specimen/Noto+Sans+KR), [Lucide](https://lucide.dev/).

## License

Sori is licensed under [GPL-3.0](LICENSE).
