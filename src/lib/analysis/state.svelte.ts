import type { DictionarySessionCache } from "../dictionary/session-cache";
import type { Analysis } from "../reader/analysis";
import { wholeWordTerms, wordBreakdown } from "../reader/breakdown";
import {
  dictionarySettings,
  enabledProviders,
  lookupWithFallback,
  matchesPartOfSpeech,
  type DictionaryDefinition,
  type DictionaryProvider,
} from "../dictionary/lookup";
import { editWord, findWord, removeWord, saveWord } from "../library/commands";
import type { VocabularyEntry } from "../vocabulary/types";

export type WordSource =
  { kind: "document" | "local"; id: number } | { kind: "youtube"; id: string; title: string };
export type { WordDraft } from "../vocabulary/types";
import type { WordDraft } from "../vocabulary/types";

export class AnalysisModel {
  constructor(private cache?: DictionarySessionCache) {}
  definitions = $state<DictionaryDefinition[]>([]);
  selected = $state<DictionaryDefinition | null>(null);
  saved = $state<VocabularyEntry | null>(null);
  loading = $state(false);
  error = $state("");
  saveError = $state("");
  saving = $state(false);
  matchedTerm = $state("");
  partMeanings = $state<Record<string, DictionaryDefinition[]>>({});
  partErrors = $state<Record<string, string>>({});
  partsLoading = $state(false);
  private selection = 0;
  private lookupRequest = 0;
  private analysis!: Analysis;
  private source?: WordSource;
  destroy() {
    this.selection++;
    this.lookupRequest++;
  }
  start(analysis: Analysis, source?: WordSource) {
    this.analysis = analysis;
    this.source = source;
    const selection = ++this.selection;
    this.saved = null;
    this.selected = null;
    this.saveError = "";
    this.saving = false;
    void this.lookup();
    if (source)
      void findWord(source.kind, source.id, analysis.word, analysis.context || analysis.word).then(
        (reply) => {
          if (selection !== this.selection) return;
          if (reply.ok) this.saved = reply.data;
          else this.saveError = reply.error;
        },
      );
  }
  async lookup(
    terms = this.analysis.lookupTerms ?? wholeWordTerms(this.analysis.word, this.analysis.tokens),
    tag?: string,
  ) {
    const request = ++this.lookupRequest;
    this.loading = true;
    this.error = "";
    this.definitions = [];
    this.selected = null;
    this.matchedTerm = "";
    this.partMeanings = {};
    this.partErrors = {};
    this.partsLoading = false;
    const settings = await dictionarySettings();
    if (request !== this.lookupRequest) return;
    if (!settings.ok || !settings.data) {
      this.error = settings.error || "Could not load dictionary settings.";
      this.loading = false;
      return;
    }
    const providers = enabledProviders(settings.data);
    for (const term of terms) {
      const reply = await lookupWithFallback(term, providers, tag, this.cache);
      if (request !== this.lookupRequest) return;
      if (!reply.ok) {
        this.error = reply.error;
        break;
      }
      if (reply.data?.length) {
        this.definitions = reply.data;
        this.selected = reply.data[0];
        this.matchedTerm = term;
        break;
      }
    }
    this.loading = false;
    if (!this.error) void this.lookupPartMeanings(providers, request);
  }
  private async lookupPartMeanings(providers: DictionaryProvider[], request: number) {
    const parts = [
      // Temporary deduplication inside one lookup; not reactive state.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      ...new Map(wordBreakdown(this.analysis.tokens).map((part) => [part.term, part])).values(),
    ];
    this.partsLoading = true;
    await Promise.all(
      parts.map(async ({ term, tag }) => {
        if (term === this.matchedTerm && this.definitions.length) {
          const matching = this.definitions.filter((definition) =>
            matchesPartOfSpeech(definition, tag),
          );
          if (matching.length) {
            this.partMeanings[term] = matching;
            return;
          }
        }
        const reply = await lookupWithFallback(term, providers, tag, this.cache);
        if (request !== this.lookupRequest) return;
        if (reply.ok) this.partMeanings[term] = reply.data ?? [];
        else this.partErrors[term] = reply.error;
      }),
    );
    if (request === this.lookupRequest) this.partsLoading = false;
  }
  async save(draft: WordDraft) {
    if (!this.source || this.saving) return false;
    if (!draft.meaning && draft.note) {
      this.saveError = "Enter a meaning to save a note.";
      return false;
    }
    const selection = this.selection;
    this.saving = true;
    this.saveError = "";
    const custom = !this.selected || draft.meaning !== this.selected.text;
    const definition: DictionaryDefinition = {
      ...(this.selected ?? { term: draft.word, partOfSpeech: "", sourceUrl: "" }),
      text: draft.meaning,
      note: draft.note || null,
      custom,
      sourceUrl: custom ? "" : (this.selected?.sourceUrl ?? ""),
    };
    const reply = this.saved
      ? await editWord(this.saved.id, {
          normalizedForm: draft.word,
          meaning: draft.meaning,
          note: draft.note,
          tags: draft.tags,
        })
      : await saveWord(
          this.source.kind,
          this.source.id,
          {
            word: this.analysis.word,
            normalizedForm: draft.word,
            context: this.analysis.context || this.analysis.word,
            definition: draft.meaning ? definition : null,
            tags: draft.tags,
          },
          this.source.kind === "youtube" ? this.source.title : "",
        );
    if (selection !== this.selection) return false;
    this.saving = false;
    if (!reply.ok) {
      this.saveError = reply.error;
      return false;
    }
    const found = await findWord(
      this.source.kind,
      this.source.id,
      this.analysis.word,
      this.analysis.context || this.analysis.word,
    );
    if (selection !== this.selection) return false;
    if (!found.ok) {
      this.saveError = found.error;
      return false;
    }
    this.saved = found.data;
    return true;
  }
  async remove() {
    if (!this.saved || this.saving) return false;
    const selection = this.selection;
    this.saving = true;
    this.saveError = "";
    const reply = await removeWord(this.saved.id);
    if (selection !== this.selection) return false;
    this.saving = false;
    if (!reply.ok) {
      this.saveError = reply.error;
      return false;
    }
    this.saved = null;
    return true;
  }
}
