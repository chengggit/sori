const HIDDEN_DELAY_MS = 700;

/** Reveal native scrollbar thumbs while scrolling or moving the pointer over scrollable content. */
export function startAutoHideScrollbars() {
  const timers = new Map<Element, ReturnType<typeof setTimeout>>();
  const animations = new Map<Element, Animation>();
  let frame = 0;
  let path: EventTarget[] = [];
  function fade(element: Element, visible: boolean) {
    const from = getComputedStyle(element).getPropertyValue("--sori-scrollbar-opacity").trim() || "0";
    animations.get(element)?.cancel();
    const animation = element.animate(
      [{ "--sori-scrollbar-opacity": from }, { "--sori-scrollbar-opacity": visible ? "1" : "0" }],
      {
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : visible ? 120 : 280,
        easing: "ease-out",
        fill: "forwards",
      },
    );
    animations.set(element, animation);
    if (!visible)
      animation.onfinish = () => {
        animation.cancel();
        animations.delete(element);
      };
  }

  function reveal(element: Element) {
    element.classList.add("auto-hide-scrollbar");
    if (!element.classList.contains("is-scrolling")) fade(element, true);
    element.classList.add("is-scrolling");
    clearTimeout(timers.get(element));
    timers.set(
      element,
      setTimeout(() => {
        element.classList.remove("is-scrolling");
        fade(element, false);
        timers.delete(element);
      }, HIDDEN_DELAY_MS),
    );
  }

  function onScroll(event: Event) {
    const target = event.target === document ? document.scrollingElement : event.target;
    if (target instanceof Element) reveal(target);
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType === "touch") return;
    path = event.composedPath();
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const target of path) {
        if (!(target instanceof Element)) continue;
        const vertical = target.scrollHeight > target.clientHeight + 1;
        const horizontal = target.scrollWidth > target.clientWidth + 1;
        if (!vertical && !horizontal) continue;
        if (target === document.scrollingElement) {
          reveal(target);
          continue;
        }
        const style = getComputedStyle(target);
        if (
          (vertical && /^(auto|scroll|overlay)$/.test(style.overflowY)) ||
          (horizontal && /^(auto|scroll|overlay)$/.test(style.overflowX))
        )
          reveal(target);
      }
      path = [];
    });
  }

  document.addEventListener("scroll", onScroll, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  return () => {
    document.removeEventListener("scroll", onScroll, true);
    document.removeEventListener("pointermove", onPointerMove);
    cancelAnimationFrame(frame);
    for (const [element, timer] of timers) {
      clearTimeout(timer);
      element.classList.remove("is-scrolling");
    }
    timers.clear();
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
    document
      .querySelectorAll(".auto-hide-scrollbar")
      .forEach((element) => element.classList.remove("auto-hide-scrollbar"));
    path = [];
  };
}
