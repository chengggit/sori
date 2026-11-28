import {
  dictionarySettings,
  removeDictionaryKey,
  saveDictionaryKey,
  selectDictionary,
  type DictionaryProvider,
} from "$lib/dictionary/lookup";
import { removeYouTubeKey, saveYouTubeKey, youtubeSettings } from "$lib/youtube/commands";
import type { Response } from "../../envelope";

export class SettingsModel {
  provider = $state<DictionaryProvider>("wiktionary");
  krdictKey = $state("");
  youtubeKey = $state("");
  savedKrdictKey = $state("");
  savedYoutubeKey = $state("");
  hasKrdictKey = $state(false);
  hasYoutubeKey = $state(false);
  hasYoutubeSavedKey = $state(false);
  dictionary = $state({ loading: true, busy: false, ready: false, error: "", message: "" });
  youtube = $state({ loading: true, busy: false, ready: false, error: "", message: "" });
  private active = true;
  dispose() {
    this.active = false;
    this.krdictKey = this.youtubeKey = "";
  }
  async loadDictionary() {
    this.dictionary.loading = true;
    const reply = await dictionarySettings();
    if (!this.active) return;
    this.dictionary.loading = false;
    this.dictionary.error = reply.ok ? "" : reply.error;
    if (reply.ok && reply.data) {
      this.dictionary.ready = true;
      this.provider = reply.data.provider;
      this.hasKrdictKey = reply.data.hasKey;
      this.savedKrdictKey = reply.data.key ?? "";
      this.krdictKey = this.savedKrdictKey;
    }
  }
  async loadYoutube() {
    this.youtube.loading = true;
    const reply = await youtubeSettings();
    if (!this.active) return;
    this.youtube.loading = false;
    this.youtube.error = reply.ok ? "" : reply.error;
    if (reply.ok && reply.data) {
      this.youtube.ready = true;
      this.hasYoutubeKey = reply.data.hasKey;
      this.hasYoutubeSavedKey = reply.data.saved;
      this.savedYoutubeKey = reply.data.key ?? "";
      this.youtubeKey = this.savedYoutubeKey;
    }
  }
  private async mutate(
    section: "dictionary" | "youtube",
    command: () => Promise<Response<null>>,
    message: string,
  ) {
    const state = this[section];
    if (state.busy || state.loading || !state.ready) return;
    state.busy = true;
    state.error = state.message = "";
    const reply = await command();
    if (!this.active) return;
    if (!reply.ok) state.error = reply.error;
    else {
      if (section === "dictionary") {
        await this.loadDictionary();
      } else {
        await this.loadYoutube();
      }
      if (!this.active) return;
      state.message = message;
    }
    state.busy = false;
  }
  chooseProvider(provider: DictionaryProvider) {
    return this.mutate("dictionary", () => selectDictionary(provider), "Analysis dictionary updated.");
  }
  commitKrdict(selectAfterSave = false) {
    const key = this.krdictKey.trim();
    if (key === this.savedKrdictKey) return Promise.resolve();
    return key ? this.saveKrdict(key, selectAfterSave) : this.removeKrdict();
  }
  private saveKrdict(key: string, selectAfterSave: boolean) {
    return this.mutate(
      "dictionary",
      async () => {
        const saved = await saveDictionaryKey(key);
        return saved.ok && selectAfterSave ? selectDictionary("krdict") : saved;
      },
      selectAfterSave ? "KRDict key saved. Analysis dictionary updated." : "KRDict API key saved.",
    );
  }
  removeKrdict() {
    return this.mutate("dictionary", removeDictionaryKey, "KRDict key removed.");
  }
  commitYoutube() {
    const key = this.youtubeKey.trim();
    if (key === this.savedYoutubeKey) return Promise.resolve();
    return key ? this.saveYoutube(key) : this.removeYoutube();
  }
  private saveYoutube(key: string) {
    return this.mutate("youtube", () => saveYouTubeKey(key), "YouTube API key saved.");
  }
  removeYoutube() {
    return this.mutate("youtube", removeYouTubeKey, "Saved YouTube key removed.");
  }
}
