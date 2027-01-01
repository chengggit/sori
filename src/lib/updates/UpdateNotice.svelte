<script lang="ts">
  import { Download, X } from "@lucide/svelte";
  import * as Sidebar from "$lib/components/ui/sidebar";
  import { updates } from "./state.svelte";
</script>

{#if updates.showNotice}
  <Sidebar.MenuItem>
    <div class="update-notice" data-testid="update-notice">
      <button
        type="button"
        class="update-link"
        onclick={() => void updates.openRelease()}
        aria-label={`Update available: version ${updates.latestVersion}. View release`}
        title={`Update available: ${updates.latestVersion}`}
        data-testid="update-notice-link"
      >
        <Download size={16} aria-hidden="true" />
        <span class="type-label group-data-[collapsible=icon]:hidden">Update available</span>
        <span class="update-version type-meta group-data-[collapsible=icon]:hidden">
          {updates.latestVersion}
        </span>
      </button>
      <button
        type="button"
        class="update-dismiss"
        onclick={() => updates.dismiss()}
        aria-label={`Dismiss update ${updates.latestVersion}`}
        data-testid="dismiss-update"
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  </Sidebar.MenuItem>
{/if}

<style>
  .update-notice {
    display: flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
  }
  .update-link {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: 8px;
    height: 36px;
    padding: 0 8px;
    border-radius: 10px;
    color: var(--foreground);
    text-align: left;
    cursor: pointer;
  }
  .update-link:hover,
  .update-dismiss:hover {
    background: var(--neutral-hover);
  }
  .update-link:focus-visible,
  .update-dismiss:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .update-link :global(svg) {
    flex-shrink: 0;
    color: var(--muted-foreground);
  }
  .update-version {
    margin-left: auto;
  }
  .update-dismiss {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 8px;
    color: var(--muted-foreground);
    cursor: pointer;
  }
</style>
