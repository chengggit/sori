<script lang="ts">
  import { onMount } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { Switch } from "$lib/components/ui/switch";
  import { ui } from "$lib/ui-state.svelte";
  import { updates } from "$lib/updates/state.svelte";

  onMount(() => {
    if (!updates.currentVersion) void updates.loadVersion();
  });
</script>

<section class="settings-form" data-testid="update-settings" aria-label="Updates">
  <h2 class="type-content-card-title">Updates</h2>
  <div class="update-copy">
    <span class="type-label">Current version</span>
    <p class="hint type-hint">
      {#if updates.currentVersion}Sori {updates.currentVersion}{#if updates.development}
          · Development build{/if}{:else}Version unavailable{/if}
    </p>
  </div>
  <div class="update-setting">
    <div class="update-copy">
      <span class="type-label">Check for updates automatically</span>
      <p class="hint type-hint">Checks GitHub Releases once a day. You can turn this off anytime.</p>
    </div>
    <div class="update-toggle">
      <Switch
        label="Check for updates automatically"
        showLabel={false}
        bind:checked={ui.checkUpdatesAutomatically}
      />
    </div>
  </div>
  <div class="update-actions">
    <Button
      variant="outline"
      size="sm"
      class="bg-muted hover:bg-control"
      disabled={updates.status === "checking"}
      data-testid="check-updates"
      onclick={() => void updates.check(true)}
    >
      {updates.status === "checking" ? "Checking…" : "Check for updates"}
    </Button>
    {#if updates.status === "available"}
      <Button size="sm" data-testid="open-update-release" onclick={() => void updates.openRelease()}>
        View release
      </Button>
    {/if}
  </div>
  {#if updates.status === "checking"}
    <p class="hint type-hint" role="status">Checking for updates…</p>
  {:else if updates.status === "up-to-date"}
    <p class="hint type-hint" role="status" data-testid="update-status">
      Sori {updates.currentVersion} is up to date.
    </p>
  {:else if updates.status === "available"}
    <p class="type-body" role="status" data-testid="update-status">
      Version {updates.latestVersion} is available.
    </p>
  {:else if updates.status === "error"}
    <p class="type-meta text-destructive" role="alert" data-testid="update-error">
      {updates.error}
    </p>
  {/if}
</section>

<style>
  .update-copy {
    display: grid;
    gap: 4px;
  }
  .update-setting {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 16px;
  }
  .update-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
</style>
