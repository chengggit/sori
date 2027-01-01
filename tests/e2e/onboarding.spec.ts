import { expect, test, type Page } from "./fixtures";

test.use({ showWelcome: true });

async function seed(page: Page) {
  await page.addInitScript(() => {
    let channels: any[] = [];
    (window as any).welcomeFailChannel = false;
    (window as any).welcomeCalls = [];
    (window as any).sori = {
      onEvent: () => () => {},
      // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
      invoke: async (channel: string, command: string, payload: any) => {
        (window as any).welcomeCalls.push({ channel, command, payload });
        let data: any = null;
        if (channel === "dialog:openVideo") return (window as any).welcomeVideoPath ?? null;
        if (channel === "dialog:openDocument") return "/sample.pdf";
        if (command === "document:import" && (window as any).welcomeFailImport)
          return { ok: false, data: null, error: "Import failed." };
        if (command === "library:state")
          data = { documents: [], videos: [], vocabulary: [], youtubeHistory: [], error: "" };
        if (command === "dictionary:settings") data = { provider: "wiktionary", hasKey: false };
        if (command === "youtube:subscriptions") data = channels.map((item) => ({ ...item }));
        if (command === "youtube:addSubscription") {
          if ((window as any).welcomeFailChannel)
            return { ok: false, data: null, error: "Channel could not be added." };
          channels.push({
            channelId: "UCwelcome",
            title: "My channel",
            uploadsPlaylistId: "UUwelcome",
          });
        }
        if (command === "youtube:removeSubscription") channels = [];
        if (command === "youtube:feed") data = { videos: [] };
        if (command === "youtube:channelProfiles") data = {};
        return { ok: true, data, error: "" };
      },
    };
  });
  await page.goto("/#/home");
}

test("first launch can be skipped and stays dismissed without a settings replay control", async ({
  page,
}) => {
  await seed(page);
  await expect(page.getByRole("dialog", { name: "Welcome to Sori" })).toBeVisible();
  await page.getByRole("button", { name: "Skip setup", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("nav-settings").click();
  await expect(page.getByRole("button", { name: "Show welcome", exact: true })).toHaveCount(0);
});

test("imports stay in welcome and allow continuing setup", async ({ page }) => {
  await seed(page);
  const welcome = page.getByRole("dialog", { name: "Welcome to Sori" });
  await welcome.getByRole("button", { name: /Import a document/ }).click();
  await welcome.getByLabel("Text", { exact: true }).fill("한국어를 공부해요.");
  await welcome.getByRole("button", { name: "Import text", exact: true }).click();
  await expect(welcome.getByRole("status")).toContainText("Document added to Library");
  await expect(page).toHaveURL(/#\/home$/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem("sori-welcome-seen"))).toBe(null);
  await welcome.getByRole("button", { name: /Import a document/ }).click();
  await page.evaluate(() => {
    (window as any).welcomeFailImport = true;
  });
  await welcome.getByRole("button", { name: "Choose a text or PDF file", exact: true }).click();
  await expect(welcome.getByRole("alert")).toContainText("Import failed");
  await page.evaluate(() => {
    (window as any).welcomeFailImport = false;
  });
  await welcome.getByRole("button", { name: "Choose a text or PDF file", exact: true }).click();
  await expect(welcome.getByRole("status")).toContainText("Document added to Library");
  await welcome.getByRole("button", { name: /Import a video/ }).click();
  await expect(welcome).toBeVisible();
  await expect(page).toHaveURL(/#\/home$/);
  await page.evaluate(() => {
    (window as any).welcomeVideoPath = "/sample.mp4";
  });
  await welcome.getByRole("button", { name: /Import a video/ }).click();
  await expect(welcome.getByRole("status")).toContainText("Video added to Library");
  await welcome.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Build your video feed", exact: true })).toBeVisible();
});

test("last onboarding step includes the update-check toggle and persists it", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const subscriptions = page.getByRole("dialog", { name: "Build your video feed", exact: true });
  await expect(subscriptions).toBeVisible();
  await expect(subscriptions.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  await expect(subscriptions.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "Step 2 of 3");
  await expect(subscriptions).not.toContainText("Optional");
  await expect(
    subscriptions.getByRole("switch", { name: "Check for updates automatically" }),
  ).toHaveCount(0);
  await subscriptions.getByRole("button", { name: "Next", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Stay up to date", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  await expect(dialog.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "Step 3 of 3");
  await expect(dialog).toContainText("Choose how you'd like to keep the app current.");
  const toggle = dialog.getByRole("switch", { name: "Check for updates automatically" });
  await expect(toggle).toBeChecked();
  await expect(dialog.getByTestId("welcome-updates")).toContainText(
    "Checks GitHub Releases once a day.",
  );
  await toggle.click();
  expect(await page.evaluate(() => localStorage.getItem("sori-check-updates"))).toBe("false");
  await dialog.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByTestId("nav-settings").click();
  await expect(page.getByRole("switch", { name: "Check for updates automatically" })).not.toBeChecked();
});

test("optional subscription step retries failures, adds a channel and finishes setup", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const subscriptions = page.getByRole("dialog", { name: "Build your video feed", exact: true });
  await expect(subscriptions).toBeVisible();
  await expect(subscriptions.getByText("No subscriptions yet.", { exact: true })).toBeVisible();
  await subscriptions.getByLabel("YouTube channel", { exact: true }).fill("@mychannel");
  await page.evaluate(() => {
    (window as any).welcomeFailChannel = true;
  });
  await subscriptions.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(subscriptions.getByRole("alert")).toContainText("Channel could not be added");
  await expect(subscriptions.getByLabel("YouTube channel", { exact: true })).toHaveValue("@mychannel");
  await page.evaluate(() => {
    (window as any).welcomeFailChannel = false;
  });
  await subscriptions.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(subscriptions.getByText("My channel", { exact: true })).toBeVisible();
  const keyCalls = await page.evaluate(() =>
    (window as any).welcomeCalls.filter((call: any) =>
      /^youtube:(settings|saveKey|removeKey)$/.test(call.command),
    ),
  );
  expect(keyCalls).toEqual([]);
  await subscriptions.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Stay up to date", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("welcome fits light, dark, narrow and zoomed layouts", async ({ page }) => {
  await seed(page);
  for (const step of [1, 2, 3]) {
    for (const [theme, width] of [
      ["light", 1200],
      ["dark", 420],
    ] as const) {
      await page.setViewportSize({ width, height: 780 });
      await page.evaluate(
        (theme) => document.documentElement.classList.toggle("dark", theme === "dark"),
        theme,
      );
      await page.screenshot({
        path: `test-results/welcome/step-${step}-${theme}.png`,
        animations: "disabled",
      });
      const box = await page.getByTestId("welcome-dialog").boundingBox();
      expect(box!.width).toBeLessThanOrEqual(width);
      await expect(page.getByRole("button", { name: "Skip setup", exact: true })).toBeInViewport();
    }
    if (step < 3) await page.getByRole("button", { name: "Next", exact: true }).click();
  }
  await page.keyboard.press("Control+Shift+Equal");
  await expect(page.getByRole("button", { name: "Skip setup", exact: true })).toBeInViewport();
});

test("optional subscriptions step can be skipped and finished", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip setup", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("sori-welcome-seen"));
  await page.reload();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Build your video feed", exact: true })).toBeVisible();
  await expect(page.getByText(/API key/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Stay up to date", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("text fields grow with content, scroll when capped and shrink when cleared", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: /Import a document/ }).click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toHaveCSS("resize", "none");
  const initial = (await text.boundingBox())!.height;
  await text.fill(Array.from({ length: 40 }, () => "한국어를 공부해요.").join("\n"));
  await expect.poll(async () => (await text.boundingBox())!.height).toBeGreaterThan(initial);
  expect((await text.boundingBox())!.height).toBeLessThanOrEqual(320);
  expect(await text.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await text.fill("");
  await expect.poll(async () => (await text.boundingBox())!.height).toBe(initial);
});

test("Next and Back slide in opposite directions while preserving the channel draft", async ({
  page,
}) => {
  await seed(page);
  const exitTransform = await page
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      const animation = document.querySelector('[data-testid="welcome-step"]')!.getAnimations()[0];
      return (animation.effect as KeyframeEffect).getKeyframes().at(-1)!.transform;
    });
  expect(exitTransform).toBe("translateX(-20px)");
  const channel = page.getByLabel("YouTube channel", { exact: true });
  await expect(channel).toBeVisible();
  await expect(page.getByRole("heading", { name: "Build your video feed", exact: true })).toBeFocused();
  await channel.fill("@draft-channel");
  const backTransform = await page
    .getByRole("button", { name: "Back", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      const animation = document.querySelector('[data-testid="welcome-step"]')!.getAnimations()[0];
      return (animation.effect as KeyframeEffect).getKeyframes().at(-1)!.transform;
    });
  expect(backTransform).toBe("translateX(20px)");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(channel).toHaveValue("@draft-channel");
});

test("welcome changes steps immediately with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page);
  const animations = await page
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      return document.querySelector('[data-testid="welcome-step"]')!.getAnimations().length;
    });
  expect(animations).toBe(0);
  await expect(page.getByRole("heading", { name: "Build your video feed", exact: true })).toBeFocused();
});

test("welcome and its backdrop remain mounted during their closing fade", async ({ page }) => {
  await seed(page);
  await page.getByRole("dialog", { name: "Welcome to Sori" }).waitFor();
  await page.waitForTimeout(220);
  const closing = await page
    .getByRole("button", { name: "Skip setup", exact: true })
    .evaluate(async (button) => {
      (button as HTMLButtonElement).click();
      await new Promise(requestAnimationFrame);
      return ["sheet-content", "sheet-overlay"].map((slot) => {
        const element = document.querySelector(`[data-slot="${slot}"]`)!;
        return {
          state: element.getAttribute("data-state"),
          animation: getComputedStyle(element).animationName,
        };
      });
    });
  expect(closing.map((item) => item.state)).toEqual(["closed", "closed"]);
  expect(closing.every((item) => item.animation !== "none")).toBe(true);
  await expect(page.getByTestId("welcome-dialog")).toHaveCount(0);
  await expect(page.locator('[data-slot="sheet-overlay"]')).toHaveCount(0);
});

test("welcome requires Skip or Finish instead of Escape or outside clicks", async ({ page }) => {
  await seed(page);
  const dialog = page.getByRole("dialog", { name: "Welcome to Sori" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("sori-welcome-seen"))).toBe(null);
  await dialog.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Build your video feed", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(page.getByRole("dialog", { name: "Build your video feed", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Stay up to date", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Skip setup", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
