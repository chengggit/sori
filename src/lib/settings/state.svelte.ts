import {
  dictionarySettings,
  saveDictionaryOrder,
  type DictionaryProvider,
} from "$lib/dictionary/lookup";
import type { Response } from "../../envelope";

export class SettingsModel {
  order = $state<DictionaryProvider[]>(["offline", "offline:en-wiktionary"]);
  enabled = $state<DictionaryProvider[]>(["offline", "offline:en-wiktionary"]);
  builtIn = $state<{ version: string; entries: number } | null>(null);
  dictionary = $state({ loading: true, busy: false, ready: false, error: "", message: "" });
  private active = true;
  private revision = 0;
  dispose() {
    this.active = false;
  }
  async loadDictionary() {
    this.dictionary.loading = true;
    const revision = this.revision;
    try {
      const reply = await dictionarySettings();
      if (!this.active) return;
      this.dictionary.error = reply.ok ? "" : reply.error;
      if (reply.ok && reply.data && revision === this.revision) {
        this.dictionary.ready = true;
        this.order = reply.data.order;
        this.enabled = reply.data.enabled;
        this.builtIn = reply.data.builtIn ?? null;
      }
    } catch (error) {
      if (this.active) {
        this.dictionary.error = error instanceof Error ? error.message : String(error);
      }
    } finally {
      this.dictionary.loading = false;
    }
  }
  private async mutate(command: () => Promise<Response<null>>, message: string) {
    const state = this.dictionary;
    if (state.busy || state.loading || !state.ready) return;
    state.busy = true;
    state.error = state.message = "";
    try {
      const reply = await command();
      if (!this.active) return;
      if (!reply.ok) state.error = reply.error;
      else {
        await this.loadDictionary();
        if (!this.active) return;
        state.message = message;
      }
    } catch (error) {
      if (this.active) {
        state.error = error instanceof Error ? error.message : String(error);
      }
    } finally {
      state.busy = false;
    }
  }
  saveOrder(order: DictionaryProvider[], enabled: DictionaryProvider[]) {
    this.revision++;
    this.order = order;
    this.enabled = enabled;
    return this.mutate(() => saveDictionaryOrder(order, enabled), "");
  }
}
