<script lang="ts">
  import { Select } from "$lib/components/ui/select";
  import { appearanceOptions, type Appearance } from "$lib/appearance";
  import { ui } from "$lib/ui-state.svelte";
</script>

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
