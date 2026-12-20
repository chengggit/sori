import { test as base, expect, type WebError } from "@playwright/test";

/** Every page in the test context must finish without an uncaught exception. */
export const test = base.extend<{
  uncaughtBrowserErrors: void;
  composedHangul: void;
  showWelcome: boolean;
}>({
  showWelcome: [false, { option: true }],
  composedHangul: [
    async ({ page }, use) => {
      await use();
      const offenders = await page
        .evaluate(() =>
          document.body.innerText
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean)
            .filter((line) => /[\u1100-\u11ff\uA960-\uA97f\uD7b0-\uD7ff]/u.test(line))
            .slice(0, 8)
            .map((line) => {
              const index = line.search(/[\u1100-\u11ff\uA960-\uA97f\uD7b0-\uD7ff]/u);
              return line.slice(Math.max(0, index - 12), index + 24);
            }),
        )
        .catch(() => []);
      expect(
        offenders,
        "Visible page text contains decomposed Hangul (NFD); compose it for display.",
      ).toEqual([]);
    },
    { auto: true },
  ],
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
