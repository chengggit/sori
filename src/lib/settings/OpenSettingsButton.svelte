<script lang="ts">
  import { Settings } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import { getOpenSettings } from "./dialog-context";

  const openSettings = getOpenSettings();
</script>

<Button variant="outline" size="sm" onclick={() => openSettings("connections")}>
  <Settings size={15} />Open Settings
</Button>
