<script lang="ts">
  import { normalizeSourceUrl, openExternal } from "$lib/dictionary/lookup";
  import type { AnalysisModel } from "$lib/analysis/state.svelte";
  import { normalizeDisplayText } from "$lib/text";

  let { model }: { model: AnalysisModel } = $props();

  const sources = $derived([
    // Deduplicates the derived list; the Map itself is not reactive state.
    ...new Map(
      [
        ...model.definitions,
        ...Object.values(model.partMeanings).flat(),
        ...(model.saved?.definition ? [model.saved.definition] : []),
      ]
        .filter((definition) => definition.sourceUrl.startsWith("https://") && !definition.custom)
        .map((definition) => [
          `${normalizeSourceUrl(definition.sourceUrl)}\0${definition.term}`,
          definition,
        ]),
    ).values(),
  ]);
</script>

<details class="sources">
  <summary class="type-meta">Sources</summary>
  {#if sources.length}<div class="grid gap-2 pt-2">
      {#each sources as source (`${normalizeSourceUrl(source.sourceUrl)}\0${source.term}`)}
        <p class="type-meta">
          <a
            href={normalizeSourceUrl(source.sourceUrl)}
            class="underline"
            lang="ko"
            onclick={(event) => {
              event.preventDefault();
              void openExternal(normalizeSourceUrl(source.sourceUrl));
            }}
          >
            {normalizeDisplayText(source.term)}
          </a>
          <span>
            · {source.sourceUrl.includes("wiktionary.org") ? "Wiktionary" : "KRDict"}
          </span>
        </p>
      {/each}
      {#if sources.some((source) => !source.sourceUrl.includes("wiktionary.org"))}
        <p class="type-meta">
          KRDict definitions are from the Basic Korean Dictionary (National Institute of Korean
          Language) and licensed under
          <a
            href="https://creativecommons.org/licenses/by-sa/2.0/kr/"
            class="underline"
            onclick={(event) => {
              event.preventDefault();
              void openExternal("https://creativecommons.org/licenses/by-sa/2.0/kr/");
            }}
          >
            CC BY-SA 2.0 KR
          </a>.
        </p>
      {/if}
      {#if sources.some((source) => source.sourceUrl.includes("wiktionary.org"))}
        <p class="type-meta">
          Wiktionary definitions are licensed under
          <a
            href="https://creativecommons.org/licenses/by-sa/4.0/"
            class="underline"
            onclick={(event) => {
              event.preventDefault();
              void openExternal("https://creativecommons.org/licenses/by-sa/4.0/");
            }}
          >
            CC BY-SA 4.0
          </a>.
        </p>
      {/if}
    </div>{/if}
</details>

<style>
  .sources {
    font-family: var(--font-mixed);
    padding: 10px 20px;
    border-top: 1px solid var(--border);
    overflow-wrap: anywhere;
    max-height: 25%;
    overflow: auto;
  }
  .sources summary {
    cursor: pointer;
  }
</style>
