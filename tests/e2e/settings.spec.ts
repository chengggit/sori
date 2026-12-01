import { expect, test, type Page } from "./fixtures";

async function seed(page: Page, route = "/#/settings", failing = false) {
  await page.addInitScript(
    ({ failing }) => {
      const host = window as any;
      host.settingsCore = { provider: "wiktionary", krdict: "", youtube: "", environment: true };
      host.settingsFail = failing;
      host.settingsMutationFail = false;
      host.settingsSlow = false;
      host.settingsCalls = [];
      let listeners: ((payload: any) => void)[] = [];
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
          if (["dictionary:settings", "youtube:settings"].includes(name) && host.settingsFail)
            return fail("Could not read connection settings.");
          if (name === "dictionary:settings")
            return ok({ provider: state.provider, hasKey: !!state.krdict, key: state.krdict || null });
          if (name === "youtube:settings")
            return ok({
              hasKey: !!state.youtube || state.environment,
              saved: !!state.youtube,
              key: state.youtube || null,
            });
          if (/^(dictionary|youtube):(saveKey|removeKey|select)$/.test(name)) {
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
            }
            if (name === "dictionary:removeKey") {
              state.krdict = "";
              state.provider = "wiktionary";
            }
            if (name === "youtube:saveKey") state.youtube = input.key;
            if (name === "youtube:removeKey") state.youtube = "";
            setTimeout(() => listeners.forEach((fn) => fn({ name: "settings-changed" })), 20);
            return ok();
          }
          if (name === "library:state")
            return ok({ documents: [], videos: [], vocabulary: [], youtubeHistory: [], error: "" });
          if (name === "youtube:feed") return ok({ videos: [], nextPageTokens: {} });
          if (name === "youtube:subscriptions") return ok([]);
          return ok();
        },
      };
    },
    { failing },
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
  await category(page, "Connections").click();
  await expect(dialog.getByLabel("YouTube API key", { exact: true })).toHaveAttribute(
    "placeholder",
    "Using the environment API key",
  );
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

test("KRDict selection, validation, replacement and removal show canonical state", async ({ page }) => {
  await seed(page);
  await category(page, "Dictionaries").click();
  const provider = page.getByRole("combobox", { name: "Analysis provider" });
  const key = page.getByLabel("KRDict API key", { exact: true });
  const saved = "0123456789abcdef0123456789abcdef";
  await expect(key).toHaveCount(0);
  await choose(page, "Analysis provider", "KRDict");
  await expect(provider).toHaveText("KRDict");
  await expect(key).toBeVisible();
  await expect(key).toHaveAttribute("type", "password");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await key.fill("bad");
  await key.press("Enter");
  await expect(page.getByRole("alert")).toContainText("32 hexadecimal");
  await expect(key).toHaveValue("bad");
  await key.fill(saved);
  await key.press("Enter");
  await expect(key).toHaveValue(saved);
  await expect(page.getByText("KRDict API key saved.", { exact: true })).toBeVisible();
  await expect(provider).toHaveText("KRDict");
  const replacement = "fedcba9876543210fedcba9876543210";
  await key.fill(replacement);
  await key.press("Enter");
  await expect(key).toHaveValue(replacement);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).settingsMutationFail = true;
  });
  await key.fill("");
  await key.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await expect(provider).toHaveText("KRDict");
  await expect(key).toHaveValue("");
  await page.evaluate(() => {
    (window as any).settingsMutationFail = false;
  });
  await key.press("Enter");
  await expect(provider).toHaveText("Wiktionary");
  await expect(key).toHaveCount(0);
  await expect(page.getByText("KRDict key removed.", { exact: true })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("YouTube keys retain failed drafts, support replacement and restore the environment fallback", async ({
  page,
}) => {
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  await category(page, "Connections").click();
  const key = page.getByLabel("YouTube API key", { exact: true });
  await expect(key).toHaveAttribute("placeholder", "Using the environment API key");
  await expect(key).toHaveAttribute("type", "password");
  await key.fill("fake-youtube-key");
  await page.evaluate(() => {
    (window as any).settingsMutationFail = true;
  });
  await key.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await expect(key).toHaveValue("fake-youtube-key");
  await page.evaluate(() => {
    (window as any).settingsMutationFail = false;
    (window as any).settingsSlow = true;
  });
  await key.press("Enter");
  await expect(key).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toBeVisible();
  await expect(key).toBeEnabled();
  await expect(key).toHaveValue("fake-youtube-key");
  await expect(page.getByText("YouTube API key saved.", { exact: true })).toBeVisible();
  await key.fill("replacement-key");
  await key.press("Enter");
  await expect(key).toHaveValue("replacement-key");
  await key.fill("");
  await key.press("Enter");
  await expect(key).toHaveValue("");
  await expect(key).toHaveAttribute("placeholder", "Using the environment API key");
  await expect(page.getByText("Saved YouTube key removed.", { exact: true })).toBeVisible();
});

test("Embedded dictionaries can be disabled/re-enabled, reordered and custom URLs validated", async ({
  page,
}) => {
  await seed(page);
  await category(page, "Dictionaries").click();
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
  await category(page, "Dictionaries").click();
  await expect(page.getByRole("checkbox", { name: "Example", exact: true })).toBeChecked();
  await page.getByRole("button", { name: "Remove Example", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Example", exact: true })).toHaveCount(0);
});

test("Embedded tabs show a raised drag preview and slide only the replaced row", async ({ page }) => {
  await seed(page);
  await category(page, "Dictionaries").click();
  const handle = page.getByRole("button", { name: "Reorder Naver", exact: true });
  const box = (await handle.boundingBox())!;
  const rows = page.locator('[data-testid="embed-settings"] .embed-list li:not(.drag-placeholder)');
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

test("Settings load failures stay separate from offline preferences and recover per section", async ({
  page,
}) => {
  await seed(page, "/#/settings", true);
  await chooseAppearance(page, "Light");
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await category(page, "Dictionaries").click();
  await expect(page.getByRole("alert")).toHaveText("Could not read connection settings.");
  const provider = page.getByRole("combobox", { name: "Analysis provider" });
  await expect(provider).toBeDisabled();
  await page.evaluate(() => {
    (window as any).settingsFail = false;
  });
  await page.getByRole("button", { name: "Retry dictionary settings" }).click();
  await expect(provider).toBeEnabled();
  await choose(page, "Analysis provider", "KRDict");
  await expect(page.getByLabel("KRDict API key", { exact: true })).toBeEnabled();
  await category(page, "Connections").click();
  await expect(page.getByRole("alert")).toHaveText("Could not read connection settings.");
  await page.getByRole("button", { name: "Retry YouTube settings" }).click();
  await expect(page.getByLabel("YouTube API key", { exact: true })).toHaveAttribute(
    "placeholder",
    "Using the environment API key",
  );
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

test("Settings captures General, Dictionaries, Connections, dark, narrow and zoomed layouts", async ({
  page,
}) => {
  await seed(page, "/#/library");
  await page.getByTestId("nav-settings").click();
  await page.screenshot({ path: "test-results/settings-baseline/general.png", animations: "disabled" });
  await category(page, "Dictionaries").click();
  await page.screenshot({
    path: "test-results/settings-baseline/dictionaries.png",
    animations: "disabled",
  });
  await category(page, "Connections").click();
  await page.screenshot({
    path: "test-results/settings-baseline/connections.png",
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

test("YouTube key changes refresh the page beneath Settings without navigation", async ({ page }) => {
  await seed(page, "/#/explore");
  const search = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await expect(search).toBeEnabled();
  await page.getByTestId("nav-settings").click();
  await category(page, "Connections").click();
  const key = page.getByLabel("YouTube API key", { exact: true });
  await key.fill("fake-key");
  await key.press("Enter");
  await expect(page.getByText("YouTube API key saved.", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    (window as any).settingsCore.environment = false;
  });
  await key.fill("");
  await key.press("Enter");
  await expect(key).toHaveAttribute("placeholder", "Paste your YouTube Data API key");
  await page.keyboard.press("Escape");
  await expect(search).toBeDisabled();
  await page.getByTestId("nav-settings").click();
  await category(page, "Connections").click();
  await key.fill("fake-key");
  await key.press("Enter");
  await expect(page.getByText("YouTube API key saved.", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(search).toBeEnabled();
  await expect(page).toHaveURL(/#\/explore$/);
});

test("dictionary rows drag from text or whitespace while only checkbox clicks toggle", async ({
  page,
}) => {
  await seed(page);
  await category(page, "Dictionaries").click();
  const rows = page.locator('[data-testid="embed-settings"] .embed-list li:not(.drag-placeholder)');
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
