<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import WelcomeDialog from "$lib/onboarding/WelcomeDialog.svelte";
  import { welcome, setShowWelcome } from "$lib/onboarding/state.svelte";
  import type { Discovery } from "$lib/home/discovery.svelte";
  import AppSidebar from "./AppSidebar.svelte";
  import SettingsDialog from "$lib/settings/SettingsDialog.svelte";
  import { setOpenSettings, type SettingsCategory } from "$lib/settings/dialog-context";
  import * as Sidebar from "$lib/components/ui/sidebar";
  import { clampPageScale } from "$lib/appearance";
  import { pdfViewActive } from "$lib/reader/pdf-view";

  let {
    page,
    pageScale,
    onScale,
    titleOverride,
    children,
    header,
    discovery,
  }: {
    page: string;
    pageScale: number;
    onScale: (value: number) => void;
    titleOverride?: string;
    children?: Snippet;
    header?: Snippet;
    discovery: Discovery;
  } = $props();

  let open = $state(localStorage.getItem("sori-sidebar-collapsed") !== "true");
  let settingsOpen = $state(false);
  let welcomeMounted = $state(welcome.open);
  $effect(() => {
    if (welcome.open) welcomeMounted = true;
  });
  let settingsCategory = $state<SettingsCategory>("general");
  function openSettings(category: SettingsCategory = "general") {
    settingsCategory = category;
    settingsOpen = true;
  }
  setOpenSettings(openSettings);
  setShowWelcome(() => {
    settingsOpen = false;
    void tick().then(() => (welcome.open = true));
  });
  const titles: Record<string, string> = {
    home: "Home",
    explore: "Explore",
    library: "Library",
    history: "History",
    vocabulary: "Vocabulary",
    settings: "Settings",
  };
  const title = $derived(titleOverride ?? titles[page] ?? "Home");
  $effect(() => localStorage.setItem("sori-sidebar-collapsed", String(!open)));

  function onZoomKey(event: KeyboardEvent) {
    if ($pdfViewActive) return;
    if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.isComposing)
      return;
    const direction = ["Equal", "NumpadAdd"].includes(event.code)
      ? 1
      : ["Minus", "NumpadSubtract"].includes(event.code)
        ? -1
        : 0;
    if (!direction && !["Digit0", "Numpad0"].includes(event.code)) return;
    event.preventDefault();
    onScale(direction ? clampPageScale(Math.round((pageScale + direction * 0.1) * 10) / 10) : 1);
  }
  onMount(() => {
    window.addEventListener("keydown", onZoomKey, true);
    return () => window.removeEventListener("keydown", onZoomKey, true);
  });
</script>

<Sidebar.Provider
  bind:open
  style="--sidebar-width: 13rem;"
  class="h-(--app-height) min-h-0 overflow-hidden"
>
  <AppSidebar
    {page}
    openSettings={() => {
      if (page !== "settings") openSettings();
    }}
  />
  <main data-testid="page-content" class="min-w-0 flex-1 overflow-auto">
    <header
      class:hidden={page === "watch"}
      class="sticky top-0 z-10 select-none border-b border-border bg-sidebar"
    >
      <div
        class="mx-auto flex h-14 items-center gap-2 px-4 sm:px-8"
        class:home-width={["home", "library", "explore", "history", "vocabulary", "reader"].includes(
          page,
        )}
        class:max-w-6xl={![
          "home",
          "library",
          "explore",
          "history",
          "vocabulary",
          "reader",
          "watch",
        ].includes(page)}
      >
        <Sidebar.Trigger class="md:hidden" />
        <h1
          data-testid="page-title"
          class="text-lg font-semibold"
          class:sr-only={page === "home" || page === "reader"}
        >
          {title}
        </h1>
        {#if page === "home" || page === "reader"}{@render header?.()}{/if}
      </div>
    </header>
    <div
      class="mx-auto"
      class:reader-workspace={page === "reader"}
      class:watch-workspace={page === "watch"}
      class:page-padding={page !== "reader" && page !== "watch"}
      class:home-width={["home", "library", "explore", "history", "vocabulary"].includes(page)}
      class:max-w-6xl={![
        "home",
        "library",
        "explore",
        "history",
        "vocabulary",
        "reader",
        "watch",
      ].includes(page)}
    >
      {@render children?.()}
    </div>
  </main>
</Sidebar.Provider>

<SettingsDialog bind:open={settingsOpen} initialCategory={settingsCategory} />
{#if welcomeMounted}<WelcomeDialog
    {discovery}
    onClosed={() => {
      if (!welcome.open) welcomeMounted = false;
    }}
  />{/if}

<style>
  .watch-workspace {
    height: var(--app-height);
  }
  .page-padding {
    padding: 24px 32px;
  }
  @media (max-width: 639px) {
    .watch-workspace {
      height: var(--app-height);
    }
    .page-padding {
      padding-inline: 16px;
    }
  }
  .reader-workspace {
    height: calc(var(--app-height) - 3.5rem);
  }
  .home-width {
    max-width: 1592px;
  }
</style>
