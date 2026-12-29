<script lang="ts">
  import { BitsConfig } from "bits-ui";
  import { ArrowLeft } from "@lucide/svelte";
  import { normalizeDisplayText } from "$lib/text";
  import { onMount, onDestroy, untrack } from "svelte";
  import { SvelteURLSearchParams } from "svelte/reactivity";
  import { Discovery } from "$lib/home/discovery.svelte";
  import HomePage from "./pages/HomePage.svelte";
  import HomeSearch from "$lib/home/HomeSearch.svelte";
  import AnalysisPage from "./dev/AnalysisPage.svelte";
  import AppShell from "$lib/components/AppShell.svelte";
  import BridgePage from "./dev/BridgePage.svelte";
  import HistoryPage from "./pages/HistoryPage.svelte";
  import LibraryPage from "./pages/LibraryPage.svelte";
  import ReaderPage from "./pages/ReaderPage.svelte";
  import ReviewPage from "./pages/ReviewPage.svelte";
  import SettingsPage from "./pages/SettingsPage.svelte";
  import WatchPage from "./pages/WatchPage.svelte";
  import ExplorePage from "./pages/ExplorePage.svelte";
  import { persistUi, ui } from "$lib/ui-state.svelte";
  import { startAutoHideScrollbars } from "$lib/scrollbars";
  import ReviewTabs from "$lib/review/ReviewTabs.svelte";
  import { wordHighlights } from "$lib/vocabulary/highlights.svelte";
  import { updates } from "$lib/updates/state.svelte";

  let homeRequest = $state({ query: "", sequence: 0 });
  const homeDiscovery = new Discovery();
  onDestroy(() => homeDiscovery.destroy());
  $effect(() => {
    const request = homeRequest;
    untrack(() => void homeDiscovery.load(request.query));
  });
  let route = $state(location.hash);
  let readerTitle = $state("");
  let savedCount = $state<number | null>(null);
  let systemDark = $state(window.matchMedia("(prefers-color-scheme: dark)").matches);

  const dark = $derived(ui.appearance === "dark" || (ui.appearance === "system" && systemDark));
  const path = $derived(route.replace(/^#\/?/, "").split("?")[0]);
  const pathParts = $derived(path.split("/"));
  const page = $derived(pathParts[0] || "home");
  const shellPage = $derived(page === "vocabulary" ? "review" : page);
  const routeQuery = $derived(new SvelteURLSearchParams(route.split("?")[1] ?? ""));
  const reviewTab = $derived<"decks" | "browse">(
    page === "vocabulary" || pathParts[1] === "browse" ? "browse" : "decks",
  );
  const reviewSessionActive = $derived(page === "review" && pathParts[1] === "session");
  const reviewDeckKey = $derived(routeQuery.has("deck") ? (routeQuery.get("deck") ?? "") : null);
  const readerId = $derived(Number(routeQuery.get("id")) || 0);
  const watchId = $derived(readerId);
  const watchOrigin = $derived(routeQuery.get("from"));
  const watchYouTubeId = $derived(routeQuery.get("v") ?? "");

  $effect(() => {
    document.documentElement.classList.toggle("dark", dark);
    document.documentElement.style.zoom = String(ui.pageScale);
    document.documentElement.style.setProperty("--app-scale", String(ui.pageScale));
    persistUi();
  });

  function goTo(next: string) {
    location.hash = `#/${next}`;
    route = location.hash;
  }

  function selectReviewTab(next: "decks" | "browse") {
    goTo(next === "browse" ? "review/browse" : "review");
  }

  function studyDeck(deckKey: string | null) {
    const query = deckKey === null ? "" : `?deck=${encodeURIComponent(deckKey)}`;
    goTo(`review/session${query}`);
  }

  onMount(() => {
    const stopScrollbars = startAutoHideScrollbars();
    const stopHighlights = wordHighlights.start();
    const stopUpdates = updates.start();
    const onHashChange = () => {
      route = location.hash;
    };
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onThemeChange = (event: MediaQueryListEvent) => {
      systemDark = event.matches;
    };
    window.addEventListener("hashchange", onHashChange);
    media.addEventListener("change", onThemeChange);
    return () => {
      stopHighlights();
      stopUpdates();
      stopScrollbars();
      window.removeEventListener("hashchange", onHashChange);
      media.removeEventListener("change", onThemeChange);
    };
  });
</script>

<div id="sori-portal" class="sori-portal"></div>

<BitsConfig defaultPortalTo="#sori-portal">
  {#if route === "#bridge"}
    <BridgePage />
  {:else if route === "#analysis"}
    <AnalysisPage />
  {:else}
    <AppShell
      page={shellPage}
      discovery={homeDiscovery}
      pageScale={ui.pageScale}
      onScale={(value: number) => (ui.pageScale = value)}
      titleOverride={page === "reader"
        ? "Reader"
        : page === "watch"
          ? "Watch"
          : page === "settings"
            ? "Settings"
            : undefined}
    >
      {#snippet header()}
        {#if page === "reader"}
          <a href="#/library" class="flex shrink-0 items-center gap-2 type-body text-muted-foreground">
            <ArrowLeft size={16} /> Library
          </a>
          <span class="truncate font-[family-name:var(--font-mixed)] type-content-card-title" lang="ko">
            {normalizeDisplayText(readerTitle)}
          </span>
        {/if}
        {#if page === "home"}<HomeSearch
            onSearch={(query: string) => {
              homeRequest = { query, sequence: homeRequest.sequence + 1 };
            }}
          />{/if}
        {#if shellPage === "review" && !reviewSessionActive}<ReviewTabs
            tab={reviewTab}
            count={savedCount}
            onSelect={selectReviewTab}
          />{/if}
      {/snippet}
      {#if page === "home"}
        <HomePage discovery={homeDiscovery} />
      {:else if page === "library"}
        <LibraryPage />
      {:else if page === "reader"}
        {#key readerId}<ReaderPage
            documentId={readerId}
            onTitle={(title: string) => (readerTitle = title)}
          />{/key}
      {:else if shellPage === "review"}
        <ReviewPage
          tab={reviewTab}
          sessionActive={reviewSessionActive}
          deckKey={reviewDeckKey}
          onCount={(count: number | null) => (savedCount = count)}
          onBrowse={() => goTo("review/browse")}
          onStudy={studyDeck}
          onBack={() => goTo("review")}
        />
      {:else if page === "watch"}
        {#key `${watchId}:${watchYouTubeId}`}<WatchPage
            videoId={watchId}
            youtubeId={watchYouTubeId}
            onBack={() =>
              goTo(
                watchOrigin === "history"
                  ? "history"
                  : watchYouTubeId
                    ? watchOrigin === "explore"
                      ? "explore"
                      : "home"
                    : "library",
              )}
          />{/key}
      {:else if page === "history"}
        <HistoryPage />
      {:else if page === "explore"}
        <ExplorePage />
      {:else if page === "settings"}
        <SettingsPage />
      {/if}
    </AppShell>
  {/if}
</BitsConfig>
