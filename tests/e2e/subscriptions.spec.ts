import { expect, test, type Page } from "./fixtures";

async function seed(page: Page, hasChannels = true) {
  await page.addInitScript(
    ({ hasChannels }) => {
      let channels = hasChannels
        ? [
            { channelId: "UCone", title: "Korean Culture Podcast", uploadsPlaylistId: "UUone" },
            { channelId: "UCtwo", title: "KBS 다큐", uploadsPlaylistId: "UUtwo" },
          ]
        : [];
      (window as any).failAdd = false;
      (window as any).failRemove = false;
      (window as any).sori = {
        onEvent: () => () => {},
        // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
        invoke: async (_channel: string, command: string, payload: any) => {
          const ok = (data: any = null) => ({ ok: true, data, error: "" });
          if (command === "library:state")
            return ok({ documents: [], videos: [], vocabulary: [], youtubeHistory: [], error: "" });
          if (command === "review:summary")
            return ok({ due: 0, dueReviews: 0, newWords: 0, newAvailable: 0 });
          if (command === "youtube:subscriptions") return ok(channels.map((item) => ({ ...item })));
          if (command === "youtube:channelProfiles")
            return ok(
              Object.fromEntries(payload.ids.map((id: string) => [id, `https://yt3.ggpht.com/${id}`])),
            );
          if (command === "youtube:feed") return ok({ videos: [] });
          if (command === "youtube:addSubscription") {
            if ((window as any).failAdd) {
              (window as any).failAdd = false;
              return { ok: false, data: null, error: "Channel could not be resolved." };
            }
            channels.push({
              channelId: "UCnew",
              title: "New channel",
              uploadsPlaylistId: "UUnew",
            });
            return ok();
          }
          if (command === "youtube:removeSubscription") {
            if ((window as any).failRemove) {
              (window as any).failRemove = false;
              return { ok: false, data: null, error: "Could not remove channel." };
            }
            channels = channels.filter((item) => item.channelId !== payload.id);
            return ok();
          }
          return ok();
        },
      };
    },
    { hasChannels },
  );
  await page.route("https://yt3.ggpht.com/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#729a47"/></svg>',
    }),
  );
  await page.route("https://i.ytimg.com/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#d7dfc9"/></svg>',
    }),
  );
  await page.goto("/#/home");
}

test("home subscriptions show profile pictures, omit IDs and retain entries on add/remove failures", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: /^Subscriptions/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Korean Culture Podcast");
  await expect(dialog.getByText("UCone", { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "View feed", exact: true })).toHaveCount(0);
  const image = dialog.locator(".channel-avatar img").first();
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0);
  await expect(dialog.locator(".channel-avatar").first()).toHaveCSS("border-radius", "50%");
  await expect(page.locator('[data-slot="sheet-overlay"]')).toHaveCSS("backdrop-filter", "none");
  await page.evaluate(() => {
    (window as any).failAdd = true;
  });
  await dialog.getByRole("combobox", { name: "YouTube channel" }).fill("@new");
  await dialog.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Channel could not be resolved.");
  await expect(dialog.getByRole("combobox", { name: "YouTube channel" })).toHaveValue("@new");
  await dialog.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(dialog.getByText("New channel", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    (window as any).failRemove = true;
  });
  await dialog.getByRole("button", { name: "Remove New channel", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Could not remove channel.");
  await expect(dialog.getByText("New channel", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Remove New channel", exact: true }).click();
  await expect(dialog.getByText("New channel", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("empty home keeps one Subscriptions button and opens the dialog without navigating away", async ({
  page,
}) => {
  await seed(page, false);
  await expect(page.getByRole("heading", { name: "No subscriptions yet" })).toBeVisible();
  const subscriptions = page.getByRole("button", { name: "Subscriptions", exact: true });
  await expect(subscriptions).toHaveCount(1);
  await subscriptions.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("No subscriptions yet.");
  await expect(page).toHaveURL(/#\/home$/);
  await dialog.getByRole("combobox", { name: "YouTube channel", exact: true }).fill("@newchannel");
  await dialog.getByRole("button", { name: "Add channel", exact: true }).click();
  await expect(dialog.getByText("New channel", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/#\/home$/);
});
