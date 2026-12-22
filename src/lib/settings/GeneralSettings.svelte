<script lang="ts">
  import { Select } from "$lib/components/ui/select";
  import { Checkbox } from "$lib/components/ui/checkbox";
  import { appearanceOptions, type Appearance } from "$lib/appearance";
  import { ui } from "$lib/ui-state.svelte";
</script>

<div class="general-settings">
  <section class="settings-form" data-testid="appearance-settings" aria-label="General settings">
    <h2 class="type-content-card-title">Appearance</h2>
    <Select
      label="Appearance"
      value={ui.appearance}
      options={appearanceOptions}
      data-testid="settings-theme"
      onValueChange={(value) => (ui.appearance = value as Appearance)}
    />
  </section>
  <section class="settings-form" data-testid="reading-settings" aria-label="Reading settings">
    <h2 class="type-content-card-title">Reading</h2>
    <div class="field">
      <Checkbox label="Highlight saved and known words" bind:checked={ui.highlightWords} />
      <p class="reading-hint hint type-hint">
        Saved words are colored blue; known words (reviewed with an interval of 21 days or more) are
        colored green.
      </p>
    </div>
  </section>
</div>

<style>
  .general-settings {
    display: grid;
    gap: 24px;
  }
  .reading-hint {
    padding-inline-start: 26px;
  }
</style>
