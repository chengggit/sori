import {
  dictionarySettings,
  removeDictionaryKey,
  saveDictionaryKey,
  selectDictionary,
  type DictionaryProvider,
} from "$lib/dictionary/lookup";
import type { Response } from "../../envelope";

export class SettingsModel {
  provider = $state<DictionaryProvider>("wiktionary");
  krdictKey = $state("");
  savedKrdictKey = $state("");
  hasKrdictKey = $state(false);
  dictionary = $state({ loading: true, busy: false, ready: false, error: "", message: "" });
  private active = true;
  dispose() {
    this.active = false;
    this.krdictKey = "";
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
  private async mutate(command: () => Promise<Response<null>>, message: string) {
    const state = this.dictionary;
    if (state.busy || state.loading || !state.ready) return;
    state.busy = true;
    state.error = state.message = "";
    const reply = await command();
    if (!this.active) return;
    if (!reply.ok) state.error = reply.error;
    else {
      await this.loadDictionary();
      if (!this.active) return;
      state.message = message;
    }
    state.busy = false;
  }
  chooseProvider(provider: DictionaryProvider) {
    return this.mutate(() => selectDictionary(provider), "");
  }
  commitKrdict(selectAfterSave = false) {
    const key = this.krdictKey.trim();
    if (key === this.savedKrdictKey) return Promise.resolve();
    return key ? this.saveKrdict(key, selectAfterSave) : this.removeKrdict();
  }
  private saveKrdict(key: string, selectAfterSave: boolean) {
    return this.mutate(async () => {
      const saved = await saveDictionaryKey(key);
      return saved.ok && selectAfterSave ? selectDictionary("krdict") : saved;
    }, "KRDict API key saved.");
  }
  removeKrdict() {
    return this.mutate(removeDictionaryKey, "KRDict key removed.");
  }
}
