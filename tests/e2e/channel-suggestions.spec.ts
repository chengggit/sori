import { expect, test, waitForLayoutAnimations, type Page } from "./fixtures";

async function seed(page: Page, route = "explore") {
  await page.addInitScript(() => {
    let channels: any[] = [];
    let key = true;
    (window as any).channelCalls = [];
    (window as any).failSuggestionAdd = false;
    (window as any).sori = {
      onEvent: () => () => {},
      invoke: async (_channel: string, command: string, payload: any) => {
        (window as any).channelCalls.push({ command, payload });
        let data: any = null;
        if (command === "library:state")
          data = { documents: [], videos: [], vocabulary: [], youtubeHistory: [], error: "" };
        if (command === "youtube:settings") data = { hasKey: key, saved: false, key: null };
        if (command === "youtube:subscriptions") data = channels;
        if (command === "youtube:channelProfiles") data = {};
        if (command === "youtube:feed") data = { videos: [], nextPageTokens: {} };
        if (command === "youtube:searchChannels") {
          if (payload.query === "slow") await new Promise((resolve) => setTimeout(resolve, 1100));
          if (payload.query === "offline")
            return { ok: false, data: null, error: "Could not reach YouTube." };
          data =
            payload.query === "empty"
              ? []
              : [
                  {
                    channelId: "UCaaaaaaaaaaaaaaaaaaaaaa",
                    title: `${payload.query} channel`,
                    handle: "@first",
                    thumbnail: null,
                  },
                  {
                    channelId: "UCbbbbbbbbbbbbbbbbbbbbbb",
                    title: "가나다 채널".normalize("NFD"),
                    handle: "@second",
                    thumbnail: null,
                  },
                ];
        }
        if (command === "youtube:addSubscription") {
          if ((window as any).failSuggestionAdd)
            return { ok: false, data: null, error: "Could not add channel." };
          channels = [
            ...channels,
            {
              channelId: payload.input,
              title:
                payload.input === "UCbbbbbbbbbbbbbbbbbbbbbb"
                  ? "가나다 채널".normalize("NFD")
                  : "Saved channel",
              uploadsPlaylistId: "UUchannel",
            },
          ];
        }
        return { ok: true, data, error: "" };
      },
    };
  });
  await page.goto(`/#/${route}`);
}

for (const route of ["home", "explore"]) {
  test(`${route} suggests channels without search submission and adds the selected channel ID`, async ({
    page,
  }) => {
    await seed(page, route);
    // Keep the opening animation slow enough to catch measurements taken mid-grow.
    await page.addStyleTag({
      content:
        '[data-slot="sheet-content"][data-state="open"] { animation-duration: 800ms !important; }',
    });
    await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
    const input = page.getByRole("combobox", { name: "YouTube channel" });
    await waitForLayoutAnimations(page.getByRole("dialog"));
    const initialDialog = (await page.getByRole("dialog").boundingBox())!;
    await input.fill("Talk");
    await expect(page.getByRole("option", { name: "Add Talk channel", exact: true })).toBeVisible();
    await expect(page.getByRole("listbox")).toContainText("@first");
    expect((await page.getByRole("dialog").boundingBox())!.height).toBe(initialDialog.height);
    const fieldBox = (await input.boundingBox())!;
    const suggestionsBox = (await page.getByRole("listbox").boundingBox())!;
    expect(suggestionsBox.y - fieldBox.y - fieldBox.height).toBeLessThan(20);
    await page.screenshot({
      path: `test-results/subscription-suggestions/${route}.png`,
      animations: "disabled",
    });
    await page.getByRole("option", { name: "Add Talk channel", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Saved channel");
    await expect(input).toHaveValue("");
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as any).channelCalls.find((call: any) => call.command === "youtube:addSubscription")
              ?.payload.input,
        ),
      )
      .toBe("UCaaaaaaaaaaaaaaaaaaaaaa");
    await expect(page).toHaveURL(new RegExp(`#/${route}$`));
  });
}

test("suggestions debounce, cache repeated queries, reject stale results and support keyboard dismissal", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  const input = page.getByRole("combobox", { name: "YouTube channel" });
  await input.fill("s");
  await input.fill("sl");
  await input.fill("slow");
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).channelCalls.filter((call: any) => call.command === "youtube:searchChannels")
            .length,
      ),
    )
    .toBe(1);
  await input.fill("fresh");
  await expect(page.getByRole("option", { name: "Add fresh channel", exact: true })).toBeVisible();
  await page.waitForTimeout(1200);
  await expect(page.getByRole("option", { name: "Add slow channel", exact: true })).toHaveCount(0);
  await input.fill("");
  await input.fill("fresh");
  await expect(page.getByRole("option", { name: "Add fresh channel", exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).channelCalls.filter((call: any) => call.command === "youtube:searchChannels")
            .length,
      ),
    )
    .toBe(2);
  await input.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await input.fill("keyboard");
  await expect(page.getByRole("option", { name: "Add keyboard channel", exact: true })).toBeVisible();
  await input.press("ArrowDown");
  await expect(input).toHaveAttribute("aria-activedescendant", /.+-0$/);
  await input.press("Enter");
  await expect(page.getByRole("dialog")).toContainText("Saved channel");
});

test("empty results and failures retain direct handles and links", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  const input = page.getByRole("combobox", { name: "YouTube channel" });
  await input.fill("empty");
  await expect(page.getByRole("status").filter({ hasText: "No channels found" })).toBeVisible();
  await input.fill("offline");
  await expect(page.getByRole("alert")).toContainText("Could not reach YouTube");
  await input.fill("working");
  await expect(page.getByRole("option", { name: "Add working channel", exact: true })).toBeVisible();
  await page.evaluate(() => {
    (window as any).failSuggestionAdd = true;
  });
  await page.getByRole("option", { name: "Add working channel", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not add channel");
  await expect(input).toHaveValue("working");
  await page.evaluate(() => {
    (window as any).failSuggestionAdd = false;
  });
  await input.fill("https://youtube.com/@known");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await page.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Saved channel");
});

test.describe("welcome", () => {
  test.use({ showWelcome: true });
  test("onboarding uses the same suggestion input", async ({ page }) => {
    await seed(page, "home");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    const input = page.getByRole("combobox", { name: "YouTube channel" });
    await input.fill("onboarding");
    await expect(
      page.getByRole("option", { name: "Add onboarding channel", exact: true }),
    ).toBeVisible();
    await page.setViewportSize({ width: 420, height: 780 });
    await page.screenshot({
      path: "test-results/subscription-suggestions/onboarding-narrow.png",
      animations: "disabled",
    });
    await page.getByRole("option", { name: "Add onboarding channel", exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText("Saved channel");
  });
});

test("Hangul names render composed in suggestions and saved subscriptions", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  await page.getByRole("combobox", { name: "YouTube channel" }).fill("가나다");
  const result = page.getByRole("option", { name: "Add 가나다 채널", exact: true });
  await expect(result).toBeVisible();
  await expect(result).toContainText("가나다 채널");
  await expect(result).toHaveCSS("font-family", /Noto Sans KR/);
  await result.click();
  const saved = page.getByRole("dialog").getByText("가나다 채널", { exact: true });
  await expect(saved).toBeVisible();
  await expect(saved).toHaveCSS("font-family", /Noto Sans KR/);
  await page.screenshot({
    path: "test-results/subscription-suggestions/hangul.png",
    animations: "disabled",
  });
});

test("one complete Korean syllable triggers suggestions without typing a second syllable", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Subscriptions", exact: true }).click();
  const input = page.getByRole("combobox", { name: "YouTube channel" });
  await input.focus();
  await input.dispatchEvent("compositionstart");
  await input.fill("ㅉ");
  await page.waitForTimeout(650);
  expect(
    await page.evaluate(
      () =>
        (window as any).channelCalls.filter((call: any) => call.command === "youtube:searchChannels")
          .length,
    ),
  ).toBe(0);
  await input.fill("짧");
  await expect(page.getByRole("option", { name: "Add 짧 channel", exact: true })).toBeVisible();
  await input.dispatchEvent("compositionend");
  await input.fill("짧은");
  await expect(page.getByRole("option", { name: "Add 짧은 channel", exact: true })).toBeVisible();
});
