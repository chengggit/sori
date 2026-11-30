<script lang="ts">
  let { text }: { text: string } = $props();
  const runs = $derived(text.normalize("NFC").split(/([\p{Script=Hangul}]+)/u));
</script>

{#each runs as run, index (index)}{#if /\p{Script=Hangul}/u.test(run)}<span
      lang="ko"
      class="font-semibold"
    >
      {run}
    </span>{:else}{run}{/if}{/each}
