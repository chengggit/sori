import { expect, test, waitForLayoutAnimations, type Page } from "./fixtures";

async function seed(page: Page, route = "/#/settings", failing = false, vocabEntries: any[] = []) {
  await page.addInitScript(
    ({ failing, vocabEntries }) => {
      const host = window as any;
      host.settingsCore = { provider: "wiktionary", krdict: "", installedPacks: [] as any[] };
      host.settingsFail = failing;
      host.settingsMutationFail = false;
      host.settingsSlow = false;
      host.settingsCalls = [];
      host.reviewSettings = { newCardsPerDay: 10, sessionLimit: 0 };
      host.reviewSettingsFail = failing;
      host.reviewSaveFail = false;
      host.settingsVocabulary = structuredClone(vocabEntries);
      host.settingsExports = [];
      host.settingsExportFail = false;
      host.settingsExportCancel = false;
      host.settingsImportCancel = false;
      host.settingsImportPath = "/tmp/vocabulary-backup.json";
      host.settingsImportFail = false;
      host.settingsImportResult = { imported: 0, skipped: 0 };
      host.settingsImportEntries = [];
      let listeners: ((payload: any) => void)[] = [];
      host.emitSettingsLibraryChange = () => listeners.forEach((fn) => fn({ name: "library-changed" }));
      host.sori = {
        onEvent: (_channel: string, fn: (payload: any) => void) => {
          listeners.push(fn);
          return () => (listeners = listeners.filter((x) => x !== fn));
        },
        invoke: async (channel: string, command: any, payload: any) => {
          const name = channel === "core:invoke" ? command : channel;
          const input = channel === "core:invoke" ? payload : command;
          host.settingsCalls.push({ name, input });
          const state = host.settingsCore;
          const fail = (error: string) => ({ ok: false, data: null, error });
          const ok = (data: any = null) => ({ ok: true, data, error: "" });
          if (name === "dictionary:settings" && host.settingsFail)
            return fail("Could not read connection settings.");
          if (name === "dictionary:settings") {
            if (state.order)
              return ok({
                provider: state.enabled?.[0] ?? state.order[0] ?? "offline",
                order: state.order,
                enabled: state.enabled ?? [],
                hasKey: !!state.krdict,
                builtIn: { version: "2026-11", entries: 54134 },
              });
            return ok({ provider: state.provider, hasKey: !!state.krdict });
          }
          if (name === "dictionary:saveOrder") {
            if (host.settingsMutationFail) return fail("Could not save connection settings.");
            state.order = input.order;
            state.enabled = input.enabled;
            state.provider = input.enabled?.[0] ?? input.order?.[0] ?? "offline";
            return ok();
          }
          if (/^dictionary:(saveKey|removeKey|select)$/.test(name)) {
            if (host.settingsSlow) await new Promise((resolve) => setTimeout(resolve, 500));
            if (host.settingsMutationFail) return fail("Could not save connection settings.");
            if (name === "dictionary:select") {
              if (input.provider === "krdict" && !state.krdict)
                return fail("Save a KRDict API key first.");
              state.provider = input.provider;
            }
            if (name === "dictionary:saveKey") {
              if (!/^[a-f0-9]{32}$/i.test(input.key))
                return fail("KRDict keys must contain 32 hexadecimal characters.");
              state.krdict = input.key;
              if (state.enabled && !state.enabled.includes("krdict")) state.enabled.push("krdict");
            }
            if (name === "dictionary:removeKey") {
              state.krdict = "";
              if (state.enabled) state.enabled = state.enabled.filter((id: string) => id !== "krdict");
              state.provider = state.enabled?.[0] ?? "wiktionary";
            }
            setTimeout(() => listeners.forEach((fn) => fn({ name: "settings-changed" })), 20);
            return ok();
          }
          if (name === "dictionary:packs") return ok(state.installedPacks ?? []);
          if (name === "review:settings") {
            if (host.reviewSettingsFail) return fail("Could not read review limits.");
            return ok({ ...host.reviewSettings });
          }
          if (name === "review:saveSettings") {
            if (host.reviewSaveFail) return fail("Could not save review limits.");
            if (
              !Number.isInteger(input.newCardsPerDay) ||
              input.newCardsPerDay < 0 ||
              input.newCardsPerDay > 999 ||
              !Number.isInteger(input.sessionLimit) ||
              input.sessionLimit < 0 ||
              input.sessionLimit > 999
            )
              return fail("Enter limits between 0 and 999.");
            host.reviewSettings = {
              newCardsPerDay: input.newCardsPerDay,
              sessionLimit: input.sessionLimit,
            };
            host.emitSettingsLibraryChange();
            return ok({ ...host.reviewSettings });
          }
          if (name === "vocabulary:export") {
            if (host.settingsExportFail) throw new Error("Could not save export file.");
            if (host.settingsExportCancel) return null;
            host.settingsExports.push({ format: command.format, content: command.content });
            return `/tmp/vocabulary.${command.format}`;
          }
          if (name === "dialog:openVocabulary") {
            return host.settingsImportCancel ? null : host.settingsImportPath;
          }
          if (name === "vocabulary:import") {
            if (host.settingsImportFail) return fail("Could not import vocabulary backup.");
            if (host.settingsImportEntries?.length) {
              host.settingsVocabulary.push(...structuredClone(host.settingsImportEntries));
              host.emitSettingsLibraryChange();
            }
            return ok(structuredClone(host.settingsImportResult));
          }
          if (name === "library:state")
            return ok({
              documents: [],
              videos: [],
              vocabulary: structuredClone(host.settingsVocabulary ?? []),
              youtubeHistory: [],
              error: "",
            });
          if (name === "youtube:feed") return ok({ videos: [] });
          if (name === "youtube:subscriptions") return ok([]);
          return ok();
        },
      };
    },
    { failing, vocabEntries },
  );
  await page.goto(route);
}
const category = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Settings categories" })
    .getByRole("button", { name, exact: true });
const choose = async (page: Page, name: string, label: string) => {
  await page.getByRole("combobox", { name, exact: true }).click();
  await page.getByRole("option", { name: label, exact: true }).click();
};
const chooseAppearance = (page: Page, label: string) => choose(page, "Appearance", label);

test("Sidebar Settings opens a dismissible sheet over the current page and restores focus", async ({
  page,
}) => {
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(dialog.getByTestId("appearance-settings")).toBeVisible();
  await expect(category(page, "Connections")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("nav-settings")).toBeFocused();
  await page.getByTestId("nav-settings").click();
  await expect(dialog.getByTestId("appearance-settings")).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("General appearance selection persists across reloads", async ({ page }) => {
  await seed(page);
  await chooseAppearance(page, "Dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await expect(page.getByRole("combobox", { name: "Appearance", exact: true })).toHaveText("Dark");
});

test("word highlighting is enabled by default and its setting persists", async ({ page }) => {
  await seed(page);
  const toggle = page.getByRole("switch", { name: "Highlight saved and known words" });
  await expect(toggle).toBeChecked();
  const label = page.getByTestId("reading-settings").getByText("Highlight saved and known words", {
    exact: true,
  });
  const labelBox = (await label.boundingBox())!;
  const toggleBox = (await toggle.boundingBox())!;
  expect(toggleBox.x).toBeGreaterThan(labelBox.x + labelBox.width);
  const hintBox = (await page.getByTestId("reading-settings").locator(".hint").boundingBox())!;
  expect(hintBox.x).toBeCloseTo(labelBox.x, 0);
  expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(toggleBox.x);
  await toggle.click();
  expect(await page.evaluate(() => localStorage.getItem("sori-highlight-words"))).toBe("false");
  await page.reload();
  await expect(page.getByRole("switch", { name: "Highlight saved and known words" })).not.toBeChecked();
  await page.getByRole("switch", { name: "Highlight saved and known words" }).click();
  expect(await page.evaluate(() => localStorage.getItem("sori-highlight-words"))).toBe("true");
});

test("settings section headings sit the same distance above their controls", async ({ page }) => {
  await seed(page);
  const headingControlGap = async (
    heading: ReturnType<Page["getByText"]>,
    control: ReturnType<Page["locator"]>,
  ) => {
    const headingBox = await heading.boundingBox();
    const controlBox = await control.boundingBox();
    expect(headingBox).not.toBeNull();
    expect(controlBox).not.toBeNull();
    return controlBox!.y - (headingBox!.y + headingBox!.height);
  };
  const appearanceGap = await headingControlGap(
    page.getByTestId("appearance-settings").getByText("Appearance", { exact: true }),
    page.getByRole("combobox", { name: "Appearance", exact: true }),
  );
  await category(page, "Analysis").click();
  const dictionaryGap = await headingControlGap(
    page.getByTestId("dictionary-settings").getByText("Dictionaries", { exact: true }),
    page.getByTestId("dictionary-settings").locator(".field").first(),
  );
  expect(dictionaryGap).toBe(14);
  expect(appearanceGap).toBe(dictionaryGap);
});

test("online KRDict provider is no longer offered alongside the built-in pack", async ({ page }) => {
  await seed(page);
  await category(page, "Analysis").click();
  // Built-in and online KRDict were the same source dictionary; only the
  // built-in row remains, and there is no API key field to fill in.
  await expect(
    page
      .getByTestId("dictionary-settings")
      .getByRole("checkbox", { name: "KRDict (한국어기초사전)", exact: true }),
  ).toHaveCount(1);
  await expect(page.getByLabel("KRDict API key", { exact: true })).toHaveCount(0);
});

test("dictionary priority can be reordered repeatedly and persists", async ({ page }) => {
  await seed(page);
  await category(page, "Analysis").click();
  const names = () =>
    page
      .locator('[data-testid="dictionary-settings"] .reorderable-list > li:not(.drag-placeholder)')
      .allInnerTexts()
      .then((texts) => texts.map((text) => text.split("\n")[0].trim()));
  const handles = () => page.getByTestId("dictionary-settings").locator(".drag-handle");
  await expect.poll(names).toEqual(["KRDict (한국어기초사전)", "Wiktionary"]);

  await handles().nth(1).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(names).toEqual(["Wiktionary", "KRDict (한국어기초사전)"]);

  await handles().nth(1).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(names).toEqual(["KRDict (한국어기초사전)", "Wiktionary"]);

  // Both reorders persisted through saveOrder (the mock seed's in-page
  // state resets on reload, so assert against the stored core state).
  await expect
    .poll(() => page.evaluate(() => (window as any).settingsCore.order))
    .toEqual(["offline", "offline:en-wiktionary"]);
});

test("bundled Wiktionary pack is enabled by default and cannot be removed", async ({ page }) => {
  await seed(page);
  await category(page, "Analysis").click();
  const section = page.getByTestId("dictionary-settings");
  const english = section.getByRole("checkbox", { name: "Wiktionary", exact: true });
  await expect(english).toBeVisible();
  await expect(english).toBeChecked();
  await expect(section.getByRole("button", { name: "Download Wiktionary", exact: true })).toHaveCount(
    0,
  );
  await expect(section.getByRole("button", { name: "Remove download", exact: true })).toHaveCount(0);

  await english.uncheck();
  await expect
    .poll(() => page.evaluate(() => (window as any).settingsCore.enabled))
    .toEqual(["offline"]);
  await english.check();
  await expect
    .poll(() => page.evaluate(() => (window as any).settingsCore.enabled))
    .toEqual(["offline", "offline:en-wiktionary"]);
});

test("Settings has no Connections category and keeps dictionary controls", async ({ page }) => {
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(category(page, "Connections")).toHaveCount(0);
  await expect(dialog.getByLabel("YouTube API key", { exact: true })).toHaveCount(0);
  await expect(category(page, "General")).toHaveAttribute("aria-current", "true");
  await expect(category(page, "Review")).toBeVisible();
  await expect(category(page, "Analysis")).toBeVisible();
  await category(page, "Analysis").click();
  await expect(dialog.getByTestId("dictionary-settings")).toBeVisible();
  await expect(
    dialog
      .getByTestId("dictionary-settings")
      .getByRole("checkbox", { name: "KRDict (한국어기초사전)", exact: true })
      .first(),
  ).toBeVisible();
});

test("Embedded dictionaries can be disabled/re-enabled, reordered and custom URLs validated", async ({
  page,
}) => {
  await seed(page);
  await category(page, "Analysis").click();
  const stored = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("sori-embeds")!) as {
          enabled: string[];
          order: string[];
        },
    );
  await page.getByRole("checkbox", { name: "Naver", exact: true }).uncheck();
  await expect(page.getByRole("checkbox", { name: "Naver", exact: true })).not.toBeChecked();
  expect((await stored()).order).toEqual(["naver-ko", "krdict", "papago"]);
  expect((await stored()).enabled).toEqual(["krdict", "papago"]);
  await page.getByRole("checkbox", { name: "Naver", exact: true }).check();
  await page.getByRole("button", { name: "Reorder Naver", exact: true }).focus();
  await page.keyboard.press("ArrowDown");
  expect((await stored()).enabled).toEqual(["krdict", "naver-ko", "papago"]);
  const name = page.getByLabel("Dictionary name", { exact: true });
  const url = page.getByLabel("Custom lookup URL", { exact: true });
  await name.fill("Example");
  await url.fill("http://example.com/?q={word}");
  await page.getByRole("button", { name: "Add tab", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("HTTPS address");
  await url.fill("https://example.com/?q={word}");
  await page.getByRole("button", { name: "Add tab", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Example", exact: true })).toBeChecked();
  await name.fill("Duplicate");
  await url.fill("https://example.com/?q={word}");
  await page.getByRole("button", { name: "Add tab", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("That dictionary is already listed.");
  await page.reload();
  await category(page, "Analysis").click();
  await expect(page.getByRole("checkbox", { name: "Example", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Remove Example", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Example", exact: true })).toHaveCount(0);
});

test("Embedded dictionary fields match the settings surface in dark mode", async ({ page }) => {
  // Set the theme before boot so the sheet's background transition cannot race the assertion.
  await page.addInitScript(() => localStorage.setItem("sori-appearance", "dark"));
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  await category(page, "Analysis").click();
  const sheet = page.getByRole("dialog", { name: "Settings", exact: true });
  const name = page.getByLabel("Dictionary name", { exact: true });
  expect(await name.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    await sheet.evaluate((element) => getComputedStyle(element).backgroundColor),
  );
});

test("Embedded tabs show a raised drag preview and slide only the replaced row", async ({ page }) => {
  await seed(page);
  await category(page, "Analysis").click();
  const handle = page.getByRole("button", { name: "Reorder Naver", exact: true });
  const box = (await handle.boundingBox())!;
  const rows = page.locator(
    '[data-testid="embed-settings"] .reorderable-list li:not(.drag-placeholder)',
  );
  const first = (await rows.nth(0).boundingBox())!,
    second = (await rows.nth(1).boundingBox())!,
    third = (await rows.nth(2).boundingBox())!;
  const step = second.y - first.y;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + step * 2, { steps: 8 });
  await expect(page.locator('[data-testid="embed-settings"] .is-dragging')).toHaveCount(1);
  const placeholder = page.locator('[data-testid="embed-settings"] .drag-placeholder');
  await expect(placeholder).toHaveCount(1);
  await page.waitForTimeout(200);
  expect(await placeholder.evaluate((node) => (node as HTMLElement).style.transform)).toBe(
    "translateY(0px)",
  );
  expect(await rows.nth(1).evaluate((node) => (node as HTMLElement).style.transform)).toBe("");
  expect((await rows.nth(1).boundingBox())!.y).toBe(second.y);
  expect(await rows.nth(2).evaluate((node) => (node as HTMLElement).style.transform)).toContain(
    "translateY(-",
  );
  expect((await rows.nth(2).boundingBox())!.y).toBe(third.y - step);
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).enabled))
    .toEqual(["krdict", "papago", "naver-ko"]);
  await expect(page.locator('[data-testid="embed-settings"] .drag-placeholder')).toHaveCount(0);
});

test("Settings load failures stay separate from offline preferences and recover in dictionaries", async ({
  page,
}) => {
  await seed(page, "/#/settings", true);
  await chooseAppearance(page, "Light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await category(page, "Analysis").click();
  await expect(page.getByRole("alert")).toHaveText("Could not read connection settings.");
  const builtIn = page
    .getByTestId("dictionary-settings")
    .getByRole("checkbox", { name: "KRDict (한국어기초사전)", exact: true });
  await expect(builtIn).toBeDisabled();
  await page.evaluate(() => {
    (window as any).settingsFail = false;
  });
  await page.getByRole("button", { name: "Retry dictionary settings" }).click();
  await expect(builtIn).toBeChecked();
  await expect(builtIn).toBeEnabled();
  await expect(page.getByLabel("KRDict API key", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Retry YouTube settings" })).toHaveCount(0);
});

test("Mobile drawer hands Settings focus to the sheet without navigating or losing controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 600, height: 800 });
  await seed(page, "/#/library");
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await page.getByTestId("nav-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/#\/library$/);
  await expect(dialog.getByRole("button", { name: "General", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Toggle Sidebar" })).toBeFocused();
});

test("Settings captures General, Dictionaries, dark, narrow and zoomed layouts", async ({ page }) => {
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  await page.screenshot({ path: "test-results/settings-baseline/general.png", animations: "disabled" });
  await category(page, "Analysis").click();
  await page.screenshot({
    path: "test-results/settings-baseline/dictionaries.png",
    animations: "disabled",
  });
  await category(page, "General").click();
  await chooseAppearance(page, "Dark");
  await page.screenshot({ path: "test-results/settings-baseline/dark.png", animations: "disabled" });
  await page.setViewportSize({ width: 600, height: 720 });
  await page.keyboard.press("Control+Shift+Equal");
  await page.screenshot({
    path: "test-results/settings-baseline/narrow-zoom.png",
    animations: "disabled",
  });
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeInViewport();
  const box = (await dialog.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(721);
  expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
});

test("dictionary rows drag from text or whitespace while only checkbox clicks toggle", async ({
  page,
}) => {
  await seed(page);
  await category(page, "Analysis").click();
  const rows = page.locator(
    '[data-testid="embed-settings"] .reorderable-list li:not(.drag-placeholder)',
  );
  const naver = page.getByRole("checkbox", { name: "Naver", exact: true });
  await page.getByText("Naver", { exact: true }).click();
  await expect(naver).toBeChecked();
  await expect(rows.first()).toHaveCSS("user-select", "none");
  const first = (await rows.nth(0).boundingBox())!;
  const second = (await rows.nth(1).boundingBox())!;
  await page.mouse.move(first.x + first.width * 0.6, first.y + first.height / 2);
  await page.mouse.down();
  await page.mouse.move(first.x + first.width * 0.6, second.y + second.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).order))
    .toEqual(["krdict", "naver-ko", "papago"]);
  await expect(naver).toBeChecked();
  await naver.uncheck();
  const name = page.getByText("Naver", { exact: true });
  await name.hover();
  const text = (await name.boundingBox())!;
  const top = (await rows.first().boundingBox())!;
  await page.mouse.move(text.x + 8, text.y + text.height / 2);
  await page.mouse.down();
  await expect(page.locator('[data-testid="embed-settings"] .is-dragging')).toHaveCount(1);
  await page.mouse.move(text.x + 8, top.y + top.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).order))
    .toEqual(["naver-ko", "krdict", "papago"]);
  await expect(naver).not.toBeChecked();
});

test("Appearance dropdown aligns with trigger and toggles properly when page is zoomed", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("sori-page-scale", "0.8");
  });
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  await waitForLayoutAnimations(dialog);

  const trigger = page.getByRole("combobox", { name: "Appearance", exact: true });
  const triggerBox = (await trigger.boundingBox())!;
  await trigger.click();

  const listbox = page.getByRole("listbox");
  await expect(listbox).toBeVisible();
  const listboxBox = (await listbox.boundingBox())!;
  expect(Math.abs(listboxBox.x - triggerBox.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(listboxBox.width - triggerBox.width)).toBeLessThanOrEqual(2);
  expect(listboxBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);

  await trigger.click();
  await expect(listbox).toHaveCount(0);

  await chooseAppearance(page, "Dark");
  await expect(page.locator("html")).toHaveClass(/dark/);
});

test("Review limits load, validate and save through the core", async ({ page }) => {
  await seed(page);
  await category(page, "Review").click();
  const section = page.getByTestId("review-settings");
  await expect(section).toBeVisible();
  const newCards = page.getByTestId("review-new-cards");
  const sessionLimit = page.getByTestId("review-session-limit");
  await expect(newCards).toHaveValue("10");
  await expect(sessionLimit).toHaveValue("0");
  const newCardsBox = (await newCards.boundingBox())!;
  const sessionLimitBox = (await sessionLimit.boundingBox())!;
  expect(Math.abs(newCardsBox.y - sessionLimitBox.y)).toBeLessThanOrEqual(1);
  await expect(page.getByTestId("review-export")).toBeDisabled();
  await expect(page.getByTestId("review-import")).toBeEnabled();

  await newCards.fill("15");
  await newCards.press("Tab");
  await expect(page.getByTestId("review-limits-status")).toHaveText("Review limits saved.");
  await expect
    .poll(() => page.evaluate(() => (window as any).reviewSettings))
    .toEqual({ newCardsPerDay: 15, sessionLimit: 0 });

  await sessionLimit.fill("25");
  await sessionLimit.press("Tab");
  await expect
    .poll(() => page.evaluate(() => (window as any).reviewSettings))
    .toEqual({ newCardsPerDay: 15, sessionLimit: 25 });

  await newCards.fill("1000");
  await newCards.press("Tab");
  await expect(page.getByTestId("review-limits-error")).toHaveText(
    "Enter a new-card limit between 0 and 999.",
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).reviewSettings))
    .toEqual({ newCardsPerDay: 15, sessionLimit: 25 });

  await newCards.fill("7");
  await newCards.press("Tab");
  await expect(page.getByTestId("review-limits-error")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as any).reviewSettings))
    .toEqual({ newCardsPerDay: 7, sessionLimit: 25 });

  await page.evaluate(() => {
    (window as any).reviewSaveFail = true;
  });
  await sessionLimit.fill("9");
  await sessionLimit.press("Tab");
  await expect(page.getByTestId("review-limits-error")).toHaveText("Could not save review limits.");
  await expect
    .poll(() => page.evaluate(() => (window as any).reviewSettings))
    .toEqual({ newCardsPerDay: 7, sessionLimit: 25 });
});

test("Review limits load failures retry independently", async ({ page }) => {
  await seed(page, "/#/settings", true);
  await category(page, "Review").click();
  const section = page.getByTestId("review-settings");
  await expect(section.getByRole("alert")).toContainText("Could not read review limits.");
  await page.evaluate(() => {
    (window as any).reviewSettingsFail = false;
  });
  await section.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByTestId("review-new-cards")).toHaveValue("10");
  await expect(page.getByTestId("review-session-limit")).toHaveValue("0");
});

test("Vocabulary backup exports all saved words and imports JSON with duplicate skip", async ({
  page,
}) => {
  const entries = [
    {
      id: 1,
      word: "개발했다고",
      normalizedForm: "개발하다",
      documentId: 1,
      sourceTitle: "KAIST",
      context: "새로운 기술을 개발했다고 밝혔다.",
      createdAt: 1795800000,
      definition: {
        term: "개발하다",
        partOfSpeech: "verb",
        hanja: "開發하다",
        text: "develop; exploit",
        sourceUrl: "https://krdict.korean.go.kr/eng",
        note: "Science vocabulary",
      },
      tags: ["reading", "science"],
    },
    {
      id: 2,
      word: "학교",
      normalizedForm: null,
      documentId: null,
      sourceTitle: "한국 생활",
      context: "학교에 갔어요.",
      createdAt: 1795800020,
      definition: null,
      tags: ["nouns"],
    },
  ];
  await seed(page, "/#/settings", false, entries);
  await category(page, "Review").click();
  const exportTrigger = page.getByTestId("review-export");
  const exportJson = page.getByTestId("review-export-json");
  const exportCsv = page.getByTestId("review-export-csv");
  const importButton = page.getByTestId("review-import");
  await expect(exportTrigger).toBeEnabled();

  await exportTrigger.click();
  await exportJson.click();
  await expect(page.getByTestId("review-backup-status")).toHaveText("Exported 2 words as JSON.");
  const jsonExport = await page.evaluate(() => (window as any).settingsExports.at(-1));
  expect(jsonExport.format).toBe("json");
  const parsed = JSON.parse(jsonExport.content);
  expect(parsed.format).toBe("sori-vocabulary");
  expect(parsed.version).toBe(1);
  expect(parsed.words).toHaveLength(2);
  expect(parsed.words[0]).toMatchObject({
    word: "개발했다고",
    normalizedForm: "개발하다",
    meaning: "develop; exploit",
    partOfSpeech: "verb",
    hanja: "開發하다",
    context: "새로운 기술을 개발했다고 밝혔다.",
    sourceTitle: "KAIST",
    tags: ["reading", "science"],
    note: "Science vocabulary",
  });
  expect(Number.isNaN(Date.parse(parsed.words[0].savedAt))).toBe(false);

  await exportTrigger.click();
  await exportCsv.click();
  await expect(page.getByTestId("review-backup-status")).toHaveText("Exported 2 words as CSV.");
  const csvExport = await page.evaluate(() => (window as any).settingsExports.at(-1));
  expect(csvExport.format).toBe("csv");
  expect(csvExport.content.startsWith("\ufeffWord,Normalized form,Meaning")).toBe(true);
  expect(csvExport.content).toContain("reading; science");

  await page.evaluate(() => {
    (window as any).settingsExportCancel = true;
  });
  await exportTrigger.click();
  await exportJson.click();
  await expect(page.getByTestId("review-backup-status")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).settingsExports.length)).toBe(2);

  await page.evaluate(() => {
    (window as any).settingsExportCancel = false;
    (window as any).settingsExportFail = true;
  });
  await exportTrigger.click();
  await exportCsv.click();
  await expect(page.getByTestId("review-backup-error")).toHaveText("Could not save export file.");
  await page.evaluate(() => {
    (window as any).settingsExportFail = false;
  });

  await page.evaluate(() => {
    (window as any).settingsImportCancel = true;
  });
  await importButton.click();
  await expect(page.getByTestId("review-backup-status")).toHaveCount(0);
  await expect(page.getByTestId("review-backup-error")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as any).settingsCalls.filter((call: any) => call.name === "vocabulary:import").length,
    ),
  ).toBe(0);

  await page.evaluate((base) => {
    const host = window as any;
    host.settingsImportCancel = false;
    host.settingsImportResult = { imported: 2, skipped: 1 };
    host.settingsImportEntries = [
      { ...base, id: 3, word: "새 단어", context: "새 단어야." },
      { ...base, id: 4, word: "또 다른", context: "또 다른 단어." },
    ];
  }, entries[1]);
  await importButton.click();
  await expect(page.getByTestId("review-backup-status")).toHaveText(
    "Imported 2 words. Skipped 1 word already saved.",
  );
  const importCall = await page.evaluate(() =>
    (window as any).settingsCalls.filter((call: any) => call.name === "vocabulary:import").at(-1),
  );
  expect(importCall.input).toEqual({ path: "/tmp/vocabulary-backup.json" });

  await exportTrigger.click();
  await exportJson.click();
  await expect(page.getByTestId("review-backup-status")).toHaveText("Exported 4 words as JSON.");
  const mergedExport = await page.evaluate(() => (window as any).settingsExports.at(-1));
  expect(JSON.parse(mergedExport.content).words).toHaveLength(4);

  await page.evaluate(() => {
    (window as any).settingsImportResult = { imported: 0, skipped: 2 };
    (window as any).settingsImportEntries = [];
  });
  await importButton.click();
  await expect(page.getByTestId("review-backup-status")).toHaveText(
    "No new words imported; skipped 2 words already saved.",
  );

  await page.evaluate(() => {
    (window as any).settingsImportFail = true;
  });
  await importButton.click();
  await expect(page.getByTestId("review-backup-error")).toHaveText(
    "Could not import vocabulary backup.",
  );
});
