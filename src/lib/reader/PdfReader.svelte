<script lang="ts">
  import { onMount } from "svelte";
  import { ArrowLeft, ArrowRight, Minus, Plus } from "@lucide/svelte";
  import { Button } from "$lib/components/ui/button";
  import {
    getDocument,
    GlobalWorkerOptions,
    TextLayer,
    type PDFDocumentProxy,
    type RenderTask,
    type PDFPageProxy,
  } from "pdfjs-dist";
  import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";
  import "pdfjs-dist/web/pdf_viewer.css";
  import { sentenceContext } from "$lib/text";
  import { ui } from "$lib/ui-state.svelte";
  import { wordHighlights } from "$lib/vocabulary/highlights.svelte";
  import { termsHighlightTier, type HighlightIndex } from "$lib/vocabulary/highlighting";
  import { pdfViewActive } from "./pdf-view";
  import { pdfWordRanges, type PdfWordRange } from "./pdf-text";
  GlobalWorkerOptions.workerSrc = workerSrc;
  let {
    documentId,
    position,
    onProgress,
    onWord,
    selectionActive = false,
  }: {
    documentId: number;
    position: number;
    onProgress: (position: number) => void;
    onWord: (word: string, context: string) => void;
    selectionActive?: boolean;
  } = $props();
  let selectedRange: { page: number; span: number; start: number; end: number } | null = null;
  $effect(() => {
    if (!selectionActive) {
      container
        ?.querySelectorAll<HTMLElement>(".pdf-word-selected")
        .forEach((line) => (line.hidden = true));
    }
  });
  let pdf: PDFDocumentProxy | null = null;
  let pageCount = $state(0),
    currentPage = $state(1);
  let mode = $state<"book" | "scroll">("book");
  let zoom = $state(1),
    error = $state(""),
    loading = $state(true);
  let container: HTMLDivElement;
  let workspace: HTMLDivElement;
  let generation = 0,
    disposed = false,
    layingOut = false;
  type PageSlot = {
    number: number;
    host: HTMLDivElement;
    version: number;
    rendered: boolean;
    task?: RenderTask;
    layer?: TextLayer;
    page?: PDFPageProxy;
    words?: { span: HTMLElement; ranges: PdfWordRange[] }[];
    washLayer?: HTMLDivElement;
  };
  let slots: PageSlot[] = [];
  $effect(() => {
    const enabled = ui.highlightWords;
    const index = wordHighlights.index;
    for (const slot of slots) drawWashes(slot, enabled, index);
  });
  // Page scheduling bookkeeping for the imperative pdf.js layout.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  let wanted = new Set<number>();
  let workerGeneration = 0;
  // Measured page sizes used by the imperative pdf.js layout.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const sizes = new Map<number, { width: number; height: number }>();
  let resizeTimer: ReturnType<typeof setTimeout>;
  let saveTimer: ReturnType<typeof setTimeout>;
  let lastPosition = 0;
  function save() {
    clearTimeout(saveTimer);
    if (!pageCount) return;
    const value = pageCount > 1 ? (currentPage - 1) / (pageCount - 1) : 0;
    if (value !== lastPosition) {
      lastPosition = value;
      onProgress(value);
    }
  }
  onMount(() => {
    pdfViewActive.set(true);
    lastPosition = position;
    const task = getDocument({ url: `sori-pdf://pdf/${documentId}.pdf` });
    void task.promise
      .then(async (loaded) => {
        if (disposed) return;
        pdf = loaded;
        pageCount = loaded.numPages;
        currentPage = Math.round(Math.max(0, Math.min(1, position)) * Math.max(0, pageCount - 1)) + 1;
        await renderPages();
      })
      .catch((cause) => {
        if (!disposed) {
          error = String(cause);
          loading = false;
        }
      });
    let oldWidth = 0,
      oldHeight = 0;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (Math.abs(width - oldWidth) < 1 && Math.abs(height - oldHeight) < 1) return;
      oldWidth = width;
      oldHeight = height;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => void renderPages(), 100);
    });
    observer.observe(container);
    workspace.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onZoomKey, true);
    window.addEventListener("pagehide", save);
    return () => {
      pdfViewActive.set(false);
      save();
      disposed = true;
      generation++;
      slots.forEach(releasePage);
      observer.disconnect();
      workspace.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onZoomKey, true);
      clearTimeout(resizeTimer);
      clearTimeout(saveTimer);
      window.removeEventListener("pagehide", save);
      void task.destroy();
    };
  });
  function drawWashes(slot: PageSlot, enabled: boolean, index: HighlightIndex) {
    const layer = slot.washLayer;
    if (!layer) return;
    layer.replaceChildren();
    if (!enabled || !index.size) return;
    const bounds = slot.host.getBoundingClientRect();
    if (!slot.host.offsetWidth || !slot.host.offsetHeight) return;
    const scaleX = bounds.width / slot.host.offsetWidth;
    const scaleY = bounds.height / slot.host.offsetHeight;
    for (const { span, ranges } of slot.words ?? []) {
      const node = span.firstChild;
      if (!(node instanceof Text)) continue;
      for (const word of ranges) {
        const tier = termsHighlightTier(word.terms, index);
        if (!tier || word.end > node.length) continue;
        const range = document.createRange();
        range.setStart(node, word.start);
        range.setEnd(node, word.end);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          const box = document.createElement("div");
          box.className = "pdf-word-wash";
          box.dataset.highlight = tier;
          box.style.left = `${(rect.left - bounds.left) / scaleX}px`;
          box.style.top = `${(rect.top - bounds.top) / scaleY}px`;
          box.style.width = `${rect.width / scaleX}px`;
          box.style.height = `${rect.height / scaleY}px`;
          layer.append(box);
        }
      }
    }
  }
  function releasePage(slot: PageSlot) {
    slot.version++;
    slot.rendered = false;
    slot.task?.cancel();
    slot.layer?.cancel();
    slot.task = undefined;
    slot.layer = undefined;
    slot.words = undefined;
    slot.washLayer = undefined;
    for (const canvas of slot.host.querySelectorAll("canvas")) canvas.width = canvas.height = 0;
    slot.host.replaceChildren();
    slot.page?.cleanup();
  }
  function dimensions(base: { width: number; height: number }) {
    const availableWidth = Math.max(100, container.clientWidth - 48);
    const scale =
      (mode === "book"
        ? Math.min(
            availableWidth / base.width,
            Math.max(100, container.clientHeight - 48) / base.height,
          )
        : Math.min(920, availableWidth) / base.width) * zoom;
    return { scale, width: base.width * scale, height: base.height * scale };
  }
  async function renderPages() {
    if (!pdf || !container || disposed) return;
    const token = ++generation;
    slots.forEach(releasePage);
    slots = [];
    wanted.clear();
    layingOut = true;
    loading = true;
    error = "";
    // pdf.js renders into this container directly; Svelte does not own its children.
    // eslint-disable-next-line svelte/no-dom-manipulating
    container.replaceChildren();
    const anchor = currentPage;
    try {
      const page = await pdf.getPage(anchor);
      if (disposed || token !== generation) return;
      const base = page.getViewport({ scale: 1 });
      sizes.set(anchor, { width: base.width, height: base.height });
      const numbers = mode === "book" ? [anchor] : Array.from({ length: pageCount }, (_, i) => i + 1);
      for (const number of numbers) {
        const size = dimensions(sizes.get(number) ?? base);
        const host = document.createElement("div");
        host.dataset.page = String(number);
        host.style.cssText = `position:relative;flex-shrink:0;background:white;width:${size.width}px;height:${size.height}px;`;
        // pdf.js pages are appended imperatively alongside their canvas/text layers.
        // eslint-disable-next-line svelte/no-dom-manipulating
        container.append(host);
        slots.push({ number, host, version: 0, rendered: false });
      }
      const host = slots.find((slot) => slot.number === anchor)?.host;
      container.scrollTop = mode === "scroll" && host ? host.offsetTop - 18 : 0;
    } catch (cause) {
      if (!disposed && token === generation) error = String(cause);
    } finally {
      if (!disposed && token === generation) {
        layingOut = false;
        renderNearby();
      }
    }
  }
  function renderNearby() {
    if (disposed || layingOut) return;
    const bounds = container.getBoundingClientRect();
    const margin = container.clientHeight;
    wanted = new Set(
      slots
        .filter(({ host }) => {
          const rect = host.getBoundingClientRect();
          return rect.bottom >= bounds.top - margin && rect.top <= bounds.bottom + margin;
        })
        .map((slot) => slot.number),
    );
    for (const slot of slots) if (!wanted.has(slot.number) && slot.rendered) releasePage(slot);
    if (workerGeneration === generation) return;
    const token = generation;
    workerGeneration = token;
    void (async () => {
      try {
        while (!disposed && token === generation) {
          const slot = slots.find((slot) => wanted.has(slot.number) && !slot.rendered);
          if (!slot) break;
          slot.rendered = true;
          const version = ++slot.version;
          const isCurrent = () => !disposed && token === generation && slot.version === version;
          try {
            await renderPage(slot, isCurrent);
            if (isCurrent()) renderNearby();
          } catch (cause) {
            if (isCurrent()) error = String(cause);
          } finally {
            if (!isCurrent()) slot.page?.cleanup();
          }
        }
      } finally {
        if (token === generation) {
          workerGeneration = 0;
          loading = false;
        }
      }
    })();
  }
  async function renderPage(slot: PageSlot, isCurrent: () => boolean) {
    const { number, host } = slot;
    const page = await pdf!.getPage(number);
    if (!isCurrent()) {
      page.cleanup();
      return;
    }
    slot.page = page;
    const base = page.getViewport({ scale: 1 });
    sizes.set(number, { width: base.width, height: base.height });
    const size = dimensions(base);
    // Replace estimated geometry with the actual page size without moving the reading anchor.
    const anchor = slots.find((entry) => entry.number === currentPage)?.host;
    const before = anchor?.offsetTop ?? 0;
    host.style.width = `${size.width}px`;
    host.style.height = `${size.height}px`;
    if (mode === "scroll" && anchor) container.scrollTop += anchor.offsetTop - before;
    const viewport = page.getViewport({ scale: size.scale });
    const canvas = document.createElement("canvas");
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.ceil(viewport.width * ratio);
    canvas.height = Math.ceil(viewport.height * ratio);
    canvas.style.cssText = `display:block;width:${viewport.width}px;height:${viewport.height}px`;
    host.append(canvas);
    slot.task = page.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
    await slot.task.promise;
    if (!isCurrent()) return;
    const layer = document.createElement("div");
    layer.className = "textLayer";
    // The standalone TextLayer needs the scale normally supplied by PDFViewer.
    layer.style.setProperty("--total-scale-factor", String(viewport.scale));
    host.append(layer);
    const content = await page.getTextContent();
    if (!isCurrent()) return;
    const textLayer = new TextLayer({ textContentSource: content, container: layer, viewport });
    slot.layer = textLayer;
    await textLayer.render();
    if (!isCurrent()) return;
    const washLayer = document.createElement("div");
    washLayer.className = "pdf-wash-layer";
    washLayer.setAttribute("aria-hidden", "true");
    host.append(washLayer);
    slot.washLayer = washLayer;
    // Per-page word lookup for DOM text spans; not reactive state.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const clickable = new Map<HTMLElement, PdfWordRange[]>();
    const lineStarts: number[] = [];
    const pageText = textLayer.textDivs.map((span) => span.textContent ?? "").join("\n");
    // Include attached numeric prefixes in the clickable Korean ranges.
    void pdfWordRanges(pageText, isCurrent)
      .then((ranges) => {
        if (!isCurrent()) return;
        let offset = 0;
        const words: { span: HTMLElement; ranges: PdfWordRange[] }[] = [];
        textLayer.textDivs.forEach((span, spanIndex) => {
          const end = offset + (span.textContent?.length ?? 0);
          lineStarts[spanIndex] = offset;
          const spanRanges = ranges
            .filter((range) => range.start >= offset && range.end <= end)
            .map((range) => ({ ...range, start: range.start - offset, end: range.end - offset }));
          clickable.set(span, spanRanges);
          if (spanRanges.length) words.push({ span, ranges: spanRanges });
          offset = end + 1;
        });
        slot.words = words;
        drawWashes(slot, ui.highlightWords, wordHighlights.index);
      })
      .catch((cause) => {
        if (isCurrent()) error = String(cause);
      });
    function wordAt(event: MouseEvent) {
      const target = event.target;
      const caret = document.caretPositionFromPoint(event.clientX, event.clientY);
      if (
        !(target instanceof HTMLElement) ||
        !caret ||
        caret.offsetNode.nodeType !== Node.TEXT_NODE ||
        !target.contains(caret.offsetNode)
      )
        return;
      for (const word of clickable.get(target) ?? []) {
        // At a word boundary the caret can point to the end of the preceding word.
        if (caret.offset < word.start || caret.offset > word.end) continue;
        const range = document.createRange();
        range.setStart(caret.offsetNode, word.start);
        range.setEnd(caret.offsetNode, word.end);
        const rect = range.getBoundingClientRect();
        if (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        )
          return {
            rect,
            text: range.toString(),
            span: textLayer.textDivs.indexOf(target),
            start: word.start,
            end: word.end,
          };
      }
    }
    const underline = document.createElement("div");
    underline.className = "pdf-word-hover";
    underline.hidden = true;
    host.append(underline);
    function drawUnderline(line: HTMLElement, rect: DOMRect) {
      const bounds = host.getBoundingClientRect();
      const scaleX = bounds.width / host.offsetWidth;
      const scaleY = bounds.height / host.offsetHeight;
      line.style.left = `${(rect.left - bounds.left) / scaleX}px`;
      line.style.top = `${(rect.bottom - bounds.top) / scaleY}px`;
      line.style.width = `${rect.width / scaleX}px`;
      // Use the displayed text height, not a fixed border that overwhelms fit-to-page text.
      line.style.setProperty("--dot-size", `${Math.max(0.75, (rect.height / scaleY) * 0.12)}px`);
      line.hidden = false;
    }
    const selectedLine = document.createElement("div");
    selectedLine.className = "pdf-word-hover pdf-word-selected";
    selectedLine.hidden = true;
    host.append(selectedLine);
    if (selectionActive && selectedRange?.page === number) {
      const node = textLayer.textDivs[selectedRange.span]?.firstChild;
      if (node && selectedRange.end <= (node.textContent?.length ?? 0)) {
        const range = document.createRange();
        range.setStart(node, selectedRange.start);
        range.setEnd(node, selectedRange.end);
        drawUnderline(selectedLine, range.getBoundingClientRect());
      }
    }
    layer.addEventListener("pointermove", (event) => {
      const hit = wordAt(event);
      layer.style.cursor = hit ? "pointer" : "text";
      if (!hit) {
        underline.hidden = true;
        return;
      }
      drawUnderline(underline, hit.rect);
    });
    layer.addEventListener("pointerleave", () => (underline.hidden = true));
    layer.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      if (target === layer) {
        if (mode === "book") {
          const bounds = host.getBoundingClientRect();
          const edge = Math.min(56, bounds.width * 0.08);
          if (event.clientX <= bounds.left + edge) goTo(currentPage - 1);
          else if (event.clientX >= bounds.right - edge) goTo(currentPage + 1);
        }
        return;
      }
      const hit = wordAt(event);
      if (hit) {
        container
          .querySelectorAll<HTMLElement>(".pdf-word-selected")
          .forEach((line) => (line.hidden = true));
        selectedRange = { page: number, span: hit.span, start: hit.start, end: hit.end };
        drawUnderline(selectedLine, hit.rect);
        const lineStart = lineStarts[hit.span] ?? 0;
        onWord(hit.text, sentenceContext(pageText, lineStart + hit.start, lineStart + hit.end));
      }
    });
  }
  function goTo(page: number) {
    const next = Math.max(1, Math.min(pageCount, page));
    if (!pageCount || next === currentPage) return;
    currentPage = next;
    save();
    void renderPages();
  }
  function setMode(next: "book" | "scroll") {
    save();
    mode = next;
    void renderPages();
  }
  function setZoom(value: number) {
    zoom = Math.max(0.5, Math.min(2, Math.round(value * 10) / 10));
    void renderPages();
  }
  function onWheel(event: WheelEvent) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom(zoom - Math.sign(event.deltaY) * 0.1);
  }
  function onZoomKey(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.isComposing)
      return;
    const direction = ["Equal", "NumpadAdd"].includes(event.code)
      ? 1
      : ["Minus", "NumpadSubtract"].includes(event.code)
        ? -1
        : 0;
    if (!direction && !["Digit0", "Numpad0"].includes(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    setZoom(direction ? zoom + direction * 0.1 : 1);
  }
  function onScroll() {
    if (mode !== "scroll" || layingOut) return;
    const top = container.getBoundingClientRect().top;
    const hosts = [...container.querySelectorAll<HTMLElement>("[data-page]")];
    const visible = hosts.find((host) => host.getBoundingClientRect().bottom > top + 40);
    if (visible) currentPage = Number(visible.dataset.page);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 500);
    renderNearby();
  }
  function onKey(event: KeyboardEvent) {
    if (
      mode !== "book" ||
      event.defaultPrevented ||
      (event.target instanceof HTMLElement &&
        event.target.closest("button,input,textarea,select,[data-testid=analysis-panel]"))
    )
      return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      goTo(currentPage + (event.key === "ArrowLeft" ? -1 : 1));
    }
  }
</script>

<svelte:window onkeydown={onKey} />
<div class="pdf-workspace" bind:this={workspace}>
  <div class="toolbar">
    {#if mode === "book"}<Button
        variant="ghost"
        size="icon-sm"
        aria-label="Previous page"
        disabled={currentPage <= 1}
        onclick={() => goTo(currentPage - 1)}
      >
        <ArrowLeft size={16} />
      </Button>{/if}
    <span class="type-meta" data-testid="pdf-page">
      Page {currentPage} / {pageCount}
    </span>
    {#if mode === "book"}<Button
        variant="ghost"
        size="icon-sm"
        aria-label="Next page"
        disabled={currentPage >= pageCount}
        onclick={() => goTo(currentPage + 1)}
      >
        <ArrowRight size={16} />
      </Button>{/if}
    <div class="ml-auto flex items-center gap-2">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Zoom out"
        disabled={zoom <= 0.5}
        onclick={() => setZoom(zoom - 0.1)}
      >
        <Minus size={16} />
      </Button>
      <button type="button" class="type-meta" aria-label="Reset PDF zoom" onclick={() => setZoom(1)}>
        {Math.round(zoom * 100)}%
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Zoom in"
        disabled={zoom >= 2}
        onclick={() => setZoom(zoom + 0.1)}
      >
        <Plus size={16} />
      </Button>
      <Button variant="outline" size="sm" onclick={() => setMode(mode === "book" ? "scroll" : "book")}>
        {mode === "book" ? "Scroll" : "Book"}
      </Button>
    </div>
  </div>
  {#if error}<p class="px-5 type-body text-destructive" role="alert" data-testid="pdf-error">
      {error}
    </p>{/if}
  {#if loading}<span class="sr-only" role="status">Loading PDF…</span>{/if}
  <div bind:this={container} data-testid="pdf-container" class="pdf-pages" onscroll={onScroll}></div>
</div>

<style>
  .pdf-workspace {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 14px;
    flex-shrink: 0;
  }
  .pdf-pages {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 16px 24px 24px;
  }
  .pdf-pages :global(.textLayer span) {
    cursor: inherit;
  }
  .pdf-pages :global(.pdf-wash-layer) {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 1;
  }
  .pdf-pages :global(.pdf-word-wash) {
    position: absolute;
    background: var(--highlight-saved-paper);
    mix-blend-mode: multiply;
  }
  .pdf-pages :global(.pdf-word-wash[data-highlight="known"]) {
    background: var(--highlight-known-paper);
  }
  .pdf-pages :global(.pdf-word-hover) {
    position: absolute;
    pointer-events: none;
    height: var(--dot-size);
    background-image: radial-gradient(circle closest-side, #000 90%, transparent 100%);
    background-size: calc(var(--dot-size) * 2) var(--dot-size);
    background-repeat: repeat-x;
    z-index: 2;
  }
</style>
