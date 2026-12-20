import {
  dictionarySettings,
  saveDictionaryOrder,
  type DictionaryProvider,
} from "$lib/dictionary/lookup";

export class SettingsModel {
  order = $state<DictionaryProvider[]>(["offline", "offline:en-wiktionary"]);
  enabled = $state<DictionaryProvider[]>(["offline", "offline:en-wiktionary"]);
  builtIn = $state<{ version: string; entries: number } | null>(null);
  dictionary = $state({ loading: true, busy: false, ready: false, error: "", message: "" });
  private active = true;
  private revision = 0;
  private orderSave: Promise<void> | null = null;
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
  saveOrder(order: DictionaryProvider[], enabled: DictionaryProvider[]) {
    this.revision++;
    this.order = order;
    this.enabled = enabled;
    // Capture this call's snapshot: queued writes must land in call order,
    // even if model.order/model.enabled are replaced by a later toggle.
    const orderSnapshot = [...order];
    const enabledSnapshot = [...enabled];
    const run = async () => {
      // No busy/loading here: busy hides the dialog close button and
      // loading flashes a status line, so order saves stay silent.
      try {
        const reply = await saveDictionaryOrder(orderSnapshot, enabledSnapshot);
        if (!this.active) return;
        if (!reply.ok) {
          this.dictionary.error = reply.error;
          await this.loadDictionary();
          if (this.active) this.dictionary.error = reply.error;
        } else {
          this.dictionary.error = "";
        }
      } catch (error) {
        if (!this.active) return;
        const message = error instanceof Error ? error.message : String(error);
        this.dictionary.error = message;
        await this.loadDictionary();
        if (this.active) this.dictionary.error = message;
      }
    };
    const task = (this.orderSave ?? Promise.resolve()).then(run, run);
    this.orderSave = task;
    void task.then(() => {
      if (this.orderSave === task) this.orderSave = null;
    });
    return task;
  }
}
