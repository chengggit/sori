import {
  dictionarySettings,
  removeDictionaryKey,
  saveDictionaryKey,
  saveDictionaryOrder,
  type DictionaryProvider,
} from "$lib/dictionary/lookup";
import type { Response } from "../../envelope";

export class SettingsModel {
  order = $state<DictionaryProvider[]>(["offline", "wiktionary", "krdict"]);
  enabled = $state<DictionaryProvider[]>(["offline", "wiktionary"]);
  builtIn = $state<{ version: string; entries: number } | null>(null);
  krdictKey = $state("");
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
      this.order = reply.data.order;
      this.enabled = reply.data.enabled;
      this.builtIn = reply.data.builtIn ?? null;
      this.hasKrdictKey = reply.data.hasKey;
      this.krdictKey = "";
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
  saveOrder(order: DictionaryProvider[], enabled: DictionaryProvider[]) {
    this.order = order;
    this.enabled = enabled;
    return this.mutate(() => saveDictionaryOrder(order, enabled), "");
  }
  commitKrdict() {
    const key = this.krdictKey.trim();
    if (!key) return Promise.resolve();
    return this.saveKrdict(key);
  }
  private saveKrdict(key: string) {
    return this.mutate(() => saveDictionaryKey(key), "KRDict API key saved.");
  }
  removeKrdict() {
    return this.mutate(removeDictionaryKey, "KRDict key removed.");
  }
}
