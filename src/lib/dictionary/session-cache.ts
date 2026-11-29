import type { Response } from "../../envelope";
import type { DictionaryDefinition, DictionaryProvider } from "./lookup";

export const dictionarySessionKey = Symbol("dictionary reading session");
type Result = Response<DictionaryDefinition[]>;

/** Bounded, document-owned cache. Failed requests remain retryable. */
export class DictionarySessionCache {
  private entries = new Map<string, Promise<Result>>();
  constructor(private limit = 200) {}
  clear() {
    this.entries.clear();
  }
  load(
    term: string,
    provider: DictionaryProvider,
    tag: string | undefined,
    fetch: () => Promise<Result>,
  ) {
    const key = JSON.stringify([provider, term, tag ?? ""]);
    const cached = this.entries.get(key);
    if (cached) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return cached;
    }
    const pending = fetch().then(
      (reply) => {
        if (!reply.ok && this.entries.get(key) === pending) this.entries.delete(key);
        return reply;
      },
      (error) => {
        if (this.entries.get(key) === pending) this.entries.delete(key);
        throw error;
      },
    );
    this.entries.set(key, pending);
    while (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!);
    return pending;
  }
}
