import { expect, test, type Page } from "./fixtures";

type UpdateResult = {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  releaseUrl: string;
};

type SeedOptions = {
  route?: string;
  version?: string;
  development?: boolean;
  updateResult?: UpdateResult;
  updateError?: string;
  updateDelay?: number;
  lastChecked?: number | null;
  dismissed?: string;
};

const available: UpdateResult = {
  currentVersion: "0.4.0",
  latestVersion: "0.5.0",
  updateAvailable: true,
  releaseUrl: "https://github.com/chengggit/sori/releases/tag/v0.5.0",
};

async function seed(page: Page, options: SeedOptions = {}) {
  await page.addInitScript((options: SeedOptions) => {
    const host = window as any;
    host.updateResult = options.updateResult ?? {
      currentVersion: "0.4.0",
      latestVersion: "0.4.0",
      updateAvailable: false,
      releaseUrl: "https://github.com/chengggit/sori/releases/latest",
    };
    host.updateError = options.updateError ?? "";
    host.updateDelay = options.updateDelay ?? 0;
    host.updateCalls = 0;
    host.openedUrls = [];
    const lastChecked = options.lastChecked === undefined ? Date.now() : options.lastChecked;
    if (lastChecked === null) localStorage.removeItem("sori-update-last-checked");
    else localStorage.setItem("sori-update-last-checked", String(lastChecked));
    if (options.dismissed) localStorage.setItem("sori-update-dismissed-version", options.dismissed);
    else localStorage.removeItem("sori-update-dismissed-version");

    host.sori = {
      onEvent: () => () => {},
      invoke: async (channel: string, command: string) => {
        const name = channel === "core:invoke" ? command : channel;
        const ok = (data: any = null) => ({ ok: true, data, error: "" });
        const fail = (error: string) => ({ ok: false, data: null, error });
        if (channel !== "core:invoke") {
          if (name === "app:version")
            return {
              version: options.version ?? "0.4.0",
              development: options.development ?? false,
            };
          if (name === "updates:check") {
            host.updateCalls++;
            if (host.updateDelay) await new Promise((resolve) => setTimeout(resolve, host.updateDelay));
            if (host.updateError) throw new Error(host.updateError);
            return host.updateResult;
          }
          if (name === "shell:openExternal") {
            host.openedUrls.push(command);
            return null;
          }
          return null;
        }
        if (name === "review:summary")
          return ok({ due: 0, dueReviews: 0, newWords: 0, newAvailable: 0 });
        if (name === "dictionary:settings")
          return ok({ provider: "offline", order: ["offline"], enabled: ["offline"] });
        if (name === "dictionary:packs") return ok([]);
        if (name === "review:settings") return ok({ newCardsPerDay: 10, sessionLimit: 0 });
        if (name === "library:state")
          return ok({
            documents: [],
            videos: [],
            vocabulary: [],
            youtubeHistory: [],
            error: "",
          });
        if (name === "youtube:subscriptions") return ok([]);
        if (name === "youtube:feed") return ok({ videos: [] });
        if (name === "youtube:channelProfiles") return ok({});
        if (name === "review:overview")
          return ok({
            due: 0,
            dueReviews: 0,
            newWords: 0,
            newAvailable: 0,
            savedWords: 0,
            decks: [],
          });
        if (name === "vocabulary:export") return fail("Not used in this test.");
        return ok();
      },
    };
  }, options);
  await page.goto(options.route ?? "/#/settings");
}

test("Settings updates shows version, manual states, retry and release link", async ({ page }) => {
  await seed(page, { updateResult: available, updateDelay: 120 });
  const section = page.getByTestId("update-settings");
  await expect(section).toBeVisible();
  await expect(section).toContainText("Sori 0.4.0");
  await expect(section.getByRole("switch", { name: "Check for updates automatically" })).toBeChecked();
  expect(await page.evaluate(() => (window as any).updateCalls)).toBe(0);

  const check = section.getByTestId("check-updates");
  await check.click();
  await expect(check).toHaveText("Checking…");
  await expect(check).toBeDisabled();
  await expect(section.getByTestId("update-status")).toContainText("Version 0.5.0 is available.");
  await section.getByTestId("open-update-release").click();
  expect(await page.evaluate(() => (window as any).openedUrls)).toEqual([available.releaseUrl]);
  expect(await page.evaluate(() => (window as any).updateCalls)).toBe(1);

  await page.evaluate(() => {
    (window as any).updateError = "GitHub is limiting update checks. Try again later.";
  });
  await check.click();
  await expect(section.getByTestId("update-error")).toContainText("limiting update checks");
  await expect(check).toHaveText("Check for updates");
  await expect(check).toBeEnabled();

  await page.evaluate(() => {
    const host = window as any;
    host.updateError = "";
    host.updateResult = {
      currentVersion: "0.4.0",
      latestVersion: "0.4.0",
      updateAvailable: false,
      releaseUrl: "https://github.com/chengggit/sori/releases/latest",
    };
  });
  await check.click();
  await expect(section.getByTestId("update-status")).toContainText("Sori 0.4.0 is up to date.");

  const toggle = section.getByRole("switch", { name: "Check for updates automatically" });
  await toggle.click();
  expect(await page.evaluate(() => localStorage.getItem("sori-check-updates"))).toBe("false");
  await page.reload();
  await expect(
    page.getByTestId("update-settings").getByRole("switch", {
      name: "Check for updates automatically",
    }),
  ).not.toBeChecked();
});

test("automatic check runs once per day, shows the sidebar notice, opens and dismisses it", async ({
  page,
}) => {
  const old = Date.now() - 25 * 60 * 60 * 1000;
  await seed(page, { updateResult: available, lastChecked: old });
  await expect(page.getByTestId("update-notice")).toBeVisible();
  await expect(page.getByTestId("update-notice")).toContainText("0.5.0");
  expect(await page.evaluate(() => (window as any).updateCalls)).toBe(1);
  expect(
    await page.evaluate(() => Number(localStorage.getItem("sori-update-last-checked"))),
  ).toBeGreaterThan(old);

  await page.getByTestId("update-notice-link").click();
  expect(await page.evaluate(() => (window as any).openedUrls)).toEqual([available.releaseUrl]);

  await page.getByTestId("dismiss-update").click();
  await expect(page.getByTestId("update-notice")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("sori-update-dismissed-version"))).toBe(
    "0.5.0",
  );

  await page.evaluate(() => {
    (window as any).updateResult = {
      currentVersion: "0.4.0",
      latestVersion: "0.6.0",
      updateAvailable: true,
      releaseUrl: "https://github.com/chengggit/sori/releases/tag/v0.6.0",
    };
  });
  await page.getByTestId("check-updates").click();
  await expect(page.getByTestId("update-notice")).toContainText("0.6.0");
});

test("automatic check skips recent checks; manual check still works", async ({ page }) => {
  await seed(page, { updateResult: available, lastChecked: Date.now() });
  await expect(page.getByTestId("update-notice")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).updateCalls)).toBe(0);
  await page.getByTestId("check-updates").click();
  await expect(page.getByTestId("update-status")).toContainText("Version 0.5.0 is available.");
  await expect(page.getByTestId("update-notice")).toBeVisible();
});

test("automatic check skips development builds", async ({ page }) => {
  await seed(page, { updateResult: available, development: true, lastChecked: null });
  await expect(page.getByTestId("update-settings")).toContainText("Development build");
  await expect(page.getByTestId("update-notice")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).updateCalls)).toBe(0);
});
