import { test as base, expect, type WebError } from "@playwright/test";

/** Every page in the test context must finish without an uncaught exception. */
export const test = base.extend<{ uncaughtBrowserErrors: void }>({
  uncaughtBrowserErrors: [
    async ({ context }, use) => {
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
export type { Page, Locator } from "@playwright/test";
