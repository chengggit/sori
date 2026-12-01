import { expect, test, type Page } from "./fixtures";

test.use({ showWelcome: true });

async function seed(page: Page, environment = false) {
  await page.addInitScript(
    ({ environment }) => {
      let key = "";
      let channels: any[] = [];
      (window as any).welcomeFailSave = false;
      (window as any).welcomeFailChannel = false;
      (window as any).welcomeCalls = [];
      (window as any).sori = {
        onEvent: () => () => {},
        invoke: async (channel: string, command: string, payload: any) => {
          (window as any).welcomeCalls.push({ channel, command, payload });
          let data: any = null;
          if (channel === "dialog:openVideo") return (window as any).welcomeVideoPath ?? null;
          if (channel === "dialog:openDocument") return "/sample.pdf";
          if (command === "document:import" && (window as any).welcomeFailImport)
            return { ok: false, data: null, error: "Import failed." };
          if (command === "library:state")
            data = { documents: [], videos: [], vocabulary: [], youtubeHistory: [], error: "" };
          if (command === "dictionary:settings")
            data = { provider: "wiktionary", hasKey: false, key: null };
          if (command === "youtube:settings")
            data = { hasKey: !!key || environment, saved: !!key, key: key || null };
          if (command === "youtube:saveKey") {
            if ((window as any).welcomeFailSave)
              return { ok: false, data: null, error: "Could not save API key." };
            key = payload.key;
          }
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
          if (command === "youtube:feed") data = { videos: [], nextPageTokens: {} };
          if (command === "youtube:channelProfiles") data = {};
          return { ok: true, data, error: "" };
        },
      };
    },
    { environment },
  );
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
  await expect(page.getByRole("dialog", { name: "Connect YouTube", exact: true })).toBeVisible();
});

test("YouTube guide saves a key, retries failures and adds subscriptions in the same dialog", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Connect YouTube", exact: true });
  await expect(dialog).toContainText("YouTube Data API v3");
  await dialog.getByRole("button", { name: "Google Cloud Console", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).welcomeCalls.some((call: any) => call.channel === "shell:openExternal"),
      ),
    )
    .toBe(true);
  await dialog.getByLabel("YouTube API key", { exact: true }).fill("my-api-key");
  await page.evaluate(() => {
    (window as any).welcomeFailSave = true;
  });
  await dialog.getByRole("button", { name: "Save and continue", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Could not save API key");
  await expect(dialog.getByLabel("YouTube API key", { exact: true })).toHaveValue("my-api-key");
  await page.evaluate(() => {
    (window as any).welcomeFailSave = false;
  });
  await dialog.getByRole("button", { name: "Save and continue", exact: true }).click();
  const subscriptions = page.getByRole("dialog", { name: "Build your video feed", exact: true });
  await expect(subscriptions).toBeVisible();
  await subscriptions.getByLabel("YouTube channel", { exact: true }).fill("@mychannel");
  await page.evaluate(() => {
    (window as any).welcomeFailChannel = true;
  });
  await subscriptions.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(subscriptions.getByRole("alert")).toContainText("Channel could not be added");
  await page.evaluate(() => {
    (window as any).welcomeFailChannel = false;
  });
  await subscriptions.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(subscriptions.getByText("My channel", { exact: true })).toBeVisible();
  await subscriptions.getByRole("button", { name: "Back", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Save and continue", exact: true }).click();
  await subscriptions.getByRole("button", { name: "Finish", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("welcome fits light, dark, narrow and zoomed layouts", async ({ page }) => {
  await seed(page, true);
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
    if (step === 1) await page.getByRole("button", { name: "Next", exact: true }).click();
    if (step === 2) await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.keyboard.press("Control+Shift+Equal");
  await expect(page.getByRole("button", { name: "Skip setup", exact: true })).toBeInViewport();
});

test("optional YouTube setup can be skipped and an environment key needs no replacement", async ({
  page,
}) => {
  await seed(page, true);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip setup", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("sori-welcome-seen"));
  await page.reload();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Build your video feed", exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).welcomeCalls.filter(
            (call: any) => call.command === "youtube:saveKey" || call.command === "youtube:removeKey",
          ).length,
      ),
    )
    .toBe(0);
  await page.getByRole("button", { name: "Finish", exact: true }).click();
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

test("Next and Back slide in opposite directions while preserving the key draft", async ({ page }) => {
  await seed(page, true);
  const exitTransform = await page
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      const animation = document.querySelector('[data-testid="welcome-step"]')!.getAnimations()[0];
      return (animation.effect as KeyframeEffect).getKeyframes().at(-1)!.transform;
    });
  expect(exitTransform).toBe("translateX(-20px)");
  const key = page.getByLabel("YouTube API key", { exact: true });
  await expect(key).toBeVisible();
  await expect(page.getByRole("heading", { name: "Connect YouTube", exact: true })).toBeFocused();
  await key.fill("my-draft-key");
  const backTransform = await page
    .getByRole("button", { name: "Back", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      const animation = document.querySelector('[data-testid="welcome-step"]')!.getAnimations()[0];
      return (animation.effect as KeyframeEffect).getKeyframes().at(-1)!.transform;
    });
  expect(backTransform).toBe("translateX(20px)");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(key).toHaveValue("my-draft-key");
});

test("welcome changes steps immediately with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page, true);
  const animations = await page
    .getByRole("button", { name: "Next", exact: true })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      return document.querySelector('[data-testid="welcome-step"]')!.getAnimations().length;
    });
  expect(animations).toBe(0);
  await expect(page.getByRole("heading", { name: "Connect YouTube", exact: true })).toBeFocused();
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
  await expect(page.getByRole("heading", { name: "Connect YouTube", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(page.getByRole("dialog", { name: "Connect YouTube", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Skip setup", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
