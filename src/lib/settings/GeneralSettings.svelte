<script lang="ts">
  import { Select } from "$lib/components/ui/select";
  import { Switch } from "$lib/components/ui/switch";
  import { appearanceOptions, type Appearance } from "$lib/appearance";
  import { ui } from "$lib/ui-state.svelte";
  import UpdateSettings from "./UpdateSettings.svelte";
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
    <div class="reading-setting">
      <div class="reading-copy">
        <span class="type-label">Highlight saved and known words</span>
        <p class="hint type-hint">
          Saved words are colored blue; known words (reviewed with an interval of 21 days or more) are
          colored green.
        </p>
      </div>
      <div class="reading-toggle">
        <Switch
          label="Highlight saved and known words"
          showLabel={false}
          bind:checked={ui.highlightWords}
        />
      </div>
    </div>
  </section>
  <UpdateSettings />
</div>

<style>
  .general-settings {
    display: grid;
    gap: 24px;
  }
  .reading-setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 16px;
  }
  .reading-copy {
    display: grid;
    gap: 4px;
  }
</style>
