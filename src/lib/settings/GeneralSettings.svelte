<script lang="ts">
  import { Select } from "$lib/components/ui/select";
  import { appearanceOptions, type Appearance } from "$lib/appearance";
  import { ui } from "$lib/ui-state.svelte";
</script>

<section class="settings-form" data-testid="appearance-settings" aria-label="General settings">
  <fieldset>
    <legend>Appearance</legend>
    <Select
      label="Appearance"
      value={ui.appearance}
      options={appearanceOptions}
      data-testid="settings-theme"
      onValueChange={(value) => (ui.appearance = value as Appearance)}
    />
  </fieldset>
</section>
