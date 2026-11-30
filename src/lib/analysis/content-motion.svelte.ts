import { onDestroy, tick, untrack } from "svelte";

/** Resize once, then visually move the content from its previous position. */
export function animateContentShift(open: () => boolean, content: () => HTMLElement | null) {
  let initialized = false;
  let generation = 0;
  let animation: Animation | undefined;
  $effect.pre(() => {
    open();
    const current = ++generation;
    const element = untrack(content);
    if (!initialized) {
      initialized = true;
      return;
    }
    if (!element) return;
    const before = element.getBoundingClientRect();
    void tick().then(() => {
      if (current !== generation || !element.isConnected) return;
      animation?.cancel();
      animation = undefined;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const after = element.getBoundingClientRect();
      const offset =
        (before.left + before.width / 2 - after.left - after.width / 2) /
        (parseFloat(getComputedStyle(document.documentElement).zoom) || 1);
      if (Math.abs(offset) < 0.5) return;
      animation = element.animate(
        [{ transform: `translateX(${offset}px)` }, { transform: "translateX(0)" }],
        { duration: 200, easing: "ease" },
      );
    });
  });
  onDestroy(() => {
    generation++;
    animation?.cancel();
  });
}
