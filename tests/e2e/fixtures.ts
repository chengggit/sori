import { test as base, expect, type WebError } from "@playwright/test";

/** Every page in the test context must finish without an uncaught exception. */
export const test = base.extend<{ uncaughtBrowserErrors: void; showWelcome: boolean }>({
  showWelcome: [false, { option: true }],
  uncaughtBrowserErrors: [
    async ({ context, showWelcome }, use) => {
      if (!showWelcome)
        await context.addInitScript(() => {
          if (location.origin === "http://127.0.0.1:5173")
            localStorage.setItem("sori-welcome-seen", "true");
        });
      const errors: string[] = [];
      const record = (error: WebError) => errors.push(error.error().stack ?? error.error().message);
      context.on("weberror", record);
      try {
        await use();
      } finally {
        context.off("weberror", record);
        expect(errors, "Uncaught browser errors").toEqual([]);
      }
    },
    { auto: true },
  ],
});
export { expect };
/** Measure geometry after fonts and finite animations on the element/its ancestors settle. */
export async function waitForLayoutAnimations(locator: import("@playwright/test").Locator) {
  await locator.evaluate(async (element) => {
    await element.ownerDocument.fonts.ready;
    const animations = new Set<Animation>();
    for (let node: Element | null = element; node; node = node.parentElement) {
      for (const animation of node.getAnimations()) {
        if (
          animation.playState === "running" &&
          animation.effect?.getComputedTiming().iterations !== Infinity
        ) {
          animations.add(animation);
        }
      }
    }
    await Promise.all([...animations].map((animation) => animation.finished.catch(() => {})));
  });
}
export type { Page, Locator } from "@playwright/test";
