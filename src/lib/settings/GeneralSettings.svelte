<script lang="ts">
  import { Select } from "$lib/components/ui/select";
  import { appearanceOptions, type Appearance } from "$lib/appearance";
  import { ui } from "$lib/ui-state.svelte";
  import { Button } from "$lib/components/ui/button";
  import { getShowWelcome } from "$lib/onboarding/state.svelte";
  const showWelcome = getShowWelcome();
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
  <div class="grid justify-items-start gap-2">
    <h2>Getting started</h2>
    <p class="hint">Import your content or set up YouTube.</p>
    <Button variant="outline" onclick={showWelcome}>Show welcome</Button>
  </div>
</section>
