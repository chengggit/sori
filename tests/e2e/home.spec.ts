import { expect, test, type Page } from "./fixtures";

async function seed(page: Page) {
  await page.setViewportSize({ width: 1908, height: 720 });
  await page.addInitScript(() => {
    const titles = [
      "한국의 집들이 문화 · Korean housewarming",
      "젠틀몬스터 AI 안경?",
      "한국 일상 인터뷰",
      "우리 친구 가능?",
      "최고의 생일 선물은?",
      "집콕 · 비 오는 날",
      "함께하는 한국 생활",
      "한국어로 이야기해요",
      "한국 여행 이야기",
    ];
    const videos = titles.map((title, index) => ({
      id: `abcdefghij${index}`,
      title,
      channel: index % 2 ? "한국 일상" : "Korean Culture Podcast",
    }));
    const feedDates = [
      "2 days ago",
      "5일 전",
      "3 hours ago",
      "1 week ago",
      "1 hour ago",
      "4 days ago",
      "30 minutes ago",
      "2 weeks ago",
      "1 year ago",
    ];
    (window as any).homeFeedVideos = videos;
    (window as any).homeRequests = [];
    (window as any).sori = {
      invoke: async (_channel: string, command: string, payload: any) => {
        (window as any).homeRequests.push({ command, payload });
        let data: any = null;
        if (command === "library:state")
          data = {
            documents: [],
            videos: [
              {
                id: 3,
                title: "Take Charge of My Heart S01E03",
                seconds: 348,
                duration: 3873,
                watchedAt: 100,
              },
            ],
            vocabulary: [],
            youtubeHistory: [],
            error: "",
          };
        if (command === "library:state" && (window as any).homeHistoryOverride)
          data = (window as any).homeHistoryOverride;
        if (command === "youtube:videoDetails")
          data = Object.fromEntries(
            (payload.ids ?? []).map((id: string) => [
              id,
              {
                channelThumbnail: (window as any).homeDetailsNoAvatar
                  ? null
                  : `https://yt3.ggpht.com/${id}`,
                viewCount: 9300,
                publishedAt: "2026-11-29T00:00:00Z",
              },
            ]),
          );
        if (command === "youtube:subscriptions") {
          if ((window as any).homeSubscriptionsFails)
            return { ok: false, data: null, error: "Could not read subscriptions." };
          data = [{ channelId: "channel", title: "Korean culture" }];
        }
        if (command === "youtube:feed") {
          await new Promise((resolve) => setTimeout(resolve, (window as any).homeDelay ?? 0));
          const updated = (window as any).homeUpdated;
          const feedVideos = videos.map((video, index) => ({
            ...video,
            ...((window as any).homeFeedAvatars
              ? { channelThumbnail: "https://yt3.ggpht.com/feed-avatar" }
              : {}),
            ...((window as any).homeFeedDurations ? { durationSeconds: 2058 } : {}),
            ...((window as any).homeFeedDates ? { publishedAt: feedDates[index] } : {}),
            ...((window as any).homeFeedStats
              ? { viewCount: 9300, publishedAt: "2026-11-29T00:00:00Z" }
              : {}),
          }));
          data = {
            videos: updated
              ? feedVideos.map((video) => ({ ...video, title: `Refreshed ${video.title}` }))
              : feedVideos,
            failures: (window as any).homeFeedFailures ?? [],
          };
        }
        if (command === "youtube:search") {
          await new Promise((resolve) => setTimeout(resolve, payload.query === "slow" ? 400 : 10));
          if (payload.query === "error")
            return { ok: false, data: null, error: "YouTube is unavailable. Try again." };
          if (payload.query === "rows") {
            if (payload.page && (window as any).homeMoreFails)
              return { ok: false, data: null, error: "Could not load more videos." };
            const uploads = Array.from({ length: 17 }, (_, index) => ({
              id: `rowvideo${index}`,
              title: `Upload ${index}`,
              channel: "Korean Culture Podcast",
            }));
            const page = Number(payload.page || "0");
            const bounds = [
              [0, 8],
              [8, 14],
              [14, 16],
              [16, 17],
            ][page];
            data = {
              videos: uploads.slice(...bounds),
              nextPage: page < 3 ? String(page + 1) : "",
            };
          } else {
            data = {
              videos: payload.query === "ranked" ? videos : [{ ...videos[0], title: payload.query }],
              nextPage: "",
            };
          }
        }
        if (command === "youtube:metadata") data = { title: "Pasted video", channel: "Channel" };
        if (command === "video:thumbnail") return { ok: false, data: null, error: "No thumbnail" };
        return { ok: true, data, error: "" };
      },
      onEvent: () => () => {},
    };
  });
  await page.route("https://yt3.ggpht.com/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="#718b51"/></svg>',
    }),
  );
  await page.route("https://i.ytimg.com/**", async (route) => {
    await route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#d7dfc9"/><text x="240" y="142" text-anchor="middle" fill="#425936" font-size="26">한국어 · Korean</text></svg>',
    });
  });
}

async function nextPage(page: Page) {
  const pages = () =>
    page.evaluate(
      () =>
        (window as any).homeRequests.filter(
          (r: any) => r.command === "youtube:search" && r.payload.page,
        ).length,
    );
  const count = await pages();
  await page.getByTestId("discovery-pagination").scrollIntoViewIfNeeded();
  await expect.poll(pages).toBeGreaterThan(count);
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  await page.getByTestId("page-content").evaluate((node) => (node.scrollTop = 0));
}

test("video card thumbnails are not text-selectable but titles stay selectable", async ({ page }) => {
  await seed(page);
  await page.goto("/#/home");
  await expect(page.locator(".video-card .video-thumbnail").first()).toHaveCSS("user-select", "none");
  await expect(page.locator(".video-card h3").first()).toHaveCSS("user-select", "auto");
});

test("home shows stored progress and subscription videos", async ({ page }) => {
  await seed(page);
  await page.goto("/#/home");
  await expect(page.getByTestId("resume-card")).toContainText("5:48 / 1:04:33");
  await expect(page.getByTestId("resume-remaining")).toHaveText("58:45 left");
  await expect(page.getByTestId("resume-card").getByTestId("media-channel")).toHaveCount(0);
  const remaining = (await page.getByTestId("resume-remaining").boundingBox())!;
  const progressBar = (await page
    .getByRole("progressbar", { name: "Playback progress" })
    .boundingBox())!;
  expect(remaining.y).toBeGreaterThan(progressBar.y + progressBar.height);
  expect(Math.abs(remaining.x + remaining.width - progressBar.x - progressBar.width)).toBeLessThan(2);
  const avatar = page.locator(".video-card").first().getByTestId("media-channel").locator("img");
  await expect(page.locator(".video-card").first().getByTestId("video-stats")).toHaveCSS(
    "display",
    "flex",
  );
  await expect(avatar).toBeVisible();
  await expect(page.locator(".video-card").first().getByTestId("video-stats")).toContainText(
    "9.3K views",
  );
  await expect(page.locator(".video-card").first().locator("time")).toHaveAttribute(
    "datetime",
    "2026-11-29T00:00:00Z",
  );
  await expect
    .poll(() => avatar.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    (await page.getByRole("progressbar", { name: "Playback progress" }).boundingBox())!.width,
  ).toBeGreaterThan(512);
  await expect(page.getByRole("link", { name: "Resume", exact: true })).toHaveAttribute(
    "href",
    "#/watch?id=3",
  );
  const resume = page.getByTestId("resume-card");
  await expect(resume).toHaveRole("link");
  await expect(resume.locator("a, button")).toHaveCount(0);
  await resume.hover();
  await expect(resume.locator(".thumbnail-overlay")).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await resume.focus();
  await expect(resume).toBeFocused();
  await expect(resume.locator(".thumbnail-overlay")).toHaveCSS("opacity", "1");
  await expect(page.locator(".video-card")).toHaveCount(9);
  await expect(page.locator(".video-card img").first()).toHaveAttribute(
    "src",
    "https://i.ytimg.com/vi/abcdefghij0/maxresdefault.jpg",
  );
  await expect
    .poll(() =>
      page
        .locator(".video-card img")
        .first()
        .evaluate((img: HTMLImageElement) => img.naturalWidth),
    )
    .toBeGreaterThan(0);
});

test("partial feed failures keep successful videos and show a retry notice", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).homeFeedFailures = [
      {
        channelId: "missing",
        channelTitle: "Quiet channel",
        message: "YouTube is limiting requests.",
      },
    ];
  });
  await seed(page);
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  const notice = page.getByTestId("feed-partial-notice");
  await expect(notice).toContainText("Quiet channel could not be refreshed.");
  await expect(notice).toContainText("YouTube is limiting requests.");
  const feedCount = () =>
    page.evaluate(
      () => (window as any).homeRequests.filter((r: any) => r.command === "youtube:feed").length,
    );
  const before = await feedCount();
  await page.evaluate(() => {
    (window as any).homeFeedFailures = [];
  });
  await notice.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(feedCount).toBe(before + 1);
  await expect(page.getByTestId("feed-partial-notice")).toHaveCount(0);
  await expect(page.locator(".video-card")).toHaveCount(9);
});

test("Home retains its feed across page switches and refreshes only on request", async ({ page }) => {
  await seed(page);
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  const titles = await page.locator(".video-card h3").allTextContents();
  const feedCount = () =>
    page.evaluate(
      () => (window as any).homeRequests.filter((r: any) => r.command === "youtube:feed").length,
    );
  const count = await feedCount();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByLabel("Search your library")).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.locator(".video-card")).toHaveCount(9);
  expect(await page.locator(".video-card h3").allTextContents()).toEqual(titles);
  expect(await feedCount()).toBe(count);
  await expect(page.getByTestId("video-loading")).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect.poll(feedCount).toBe(count + 1);
});

test("feed order toggles between shuffle and newest and persists", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    (window as any).homeFeedDates = true;
  });
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  const toggle = page.getByTestId("feed-order");
  const hrefs = () =>
    page.locator(".video-card").evaluateAll((cards) => cards.map((card) => card.getAttribute("href")));
  const newestOrder = [6, 4, 2, 0, 5, 1, 3, 7, 8].map((index) => `#/watch?v=abcdefghij${index}`);
  await expect(toggle).toHaveText("Shuffle");
  await expect(toggle).toHaveAccessibleName("Feed order: Shuffle. Switch to Newest.");
  expect(await toggle.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
  expect((await hrefs())[0]).toBe("#/watch?v=abcdefghij6");
  await toggle.click();
  await expect(toggle).toHaveText("Newest");
  await expect(toggle).toHaveAccessibleName("Feed order: Newest. Switch to Shuffle.");
  expect(await hrefs()).toEqual(newestOrder);
  await page.reload();
  await expect(page.locator(".video-card")).toHaveCount(9);
  const reloaded = page.getByTestId("feed-order");
  await expect(reloaded).toHaveText("Newest");
  expect(await hrefs()).toEqual(newestOrder);
  await reloaded.click();
  await expect(page.getByTestId("feed-order")).toHaveText("Shuffle");
  expect((await hrefs())[0]).toBe("#/watch?v=abcdefghij6");
});

test("search discards obsolete responses and exposes recoverable errors", async ({ page }) => {
  await seed(page);
  await page.goto("/#/home");
  const input = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await input.fill("slow");
  await input.press("Enter");
  await input.fill("fast");
  await input.press("Enter");
  await expect(page.locator(".video-card h3")).toHaveText(["fast"]);
  await page.waitForTimeout(450);
  await expect(page.locator(".video-card h3")).toHaveText(["fast"]);
  await input.fill("error");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("YouTube is unavailable");
  await input.fill("recovered");
  await input.press("Enter");
  await expect(page.locator(".video-card h3")).toHaveText(["recovered"]);
});

test("local resume and valid pasted links remain available without a key gate", async ({ page }) => {
  await seed(page);
  await page.goto("/#/home");
  await expect(page.getByText(/API key/i)).toHaveCount(0);
  await expect(page.locator(".video-card")).toHaveCount(9);
  await expect(page.getByRole("link", { name: "Resume", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Paste YouTube link" }).click();
  await page.getByRole("textbox", { name: "YouTube link", exact: true }).fill("invalid");
  await page.getByRole("button", { name: "Open video", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("valid YouTube");
  await page
    .getByRole("textbox", { name: "YouTube link", exact: true })
    .fill("https://youtu.be/abcdefghij0");
  await page.getByRole("button", { name: "Open video", exact: true }).click();
  await expect(page).toHaveURL(/#\/watch\?v=abcdefghij0$/);
  await expect(page.getByTestId("youtube-player")).toBeVisible();
});

test("feed avatar survives a details reply without artwork", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).homeFeedAvatars = true;
    (window as any).homeDetailsNoAvatar = true;
  });
  await seed(page);
  await page.goto("/#/home");
  const avatar = page.locator('[data-testid="media-channel"] img').first();
  await expect(avatar).toBeVisible();
  await expect(avatar).toHaveAttribute("src", "https://yt3.ggpht.com/feed-avatar");
});

test("complete discovery metadata skips per-video watch page requests", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).homeFeedAvatars = true;
    (window as any).homeFeedStats = true;
  });
  await seed(page);
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  await page.waitForTimeout(300);
  const calls = await page.evaluate(
    () =>
      (window as any).homeRequests.filter((request: any) => request.command === "youtube:videoDetails")
        .length,
  );
  expect(calls).toBe(0);
});

test("feed duration badge renders from the playlist payload", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).homeFeedDurations = true;
  });
  await seed(page);
  await page.goto("/#/home");
  await expect(page.getByTestId("video-duration").first()).toHaveText("34:18");
});

test("home visual baselines fit desktop, dark mode and narrow windows", async ({ page }) => {
  await seed(page);
  await page.setViewportSize({ width: 1908, height: 1030 });
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  await page.screenshot({ path: "test-results/home-baseline/light.png", animations: "disabled" });
  await page.getByTestId("nav-settings").click();
  await page.getByRole("combobox", { name: "Appearance", exact: true }).click();
  await page.getByRole("option", { name: "Dark", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-slot="sheet-content"]')).toHaveCount(0);
  await page.screenshot({ path: "test-results/home-baseline/dark.png", animations: "disabled" });
  const searchField = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  const searchButton = page.getByRole("button", { name: "Search", exact: true });
  expect(await searchField.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    await searchButton.evaluate((element) => getComputedStyle(element).backgroundColor),
  );
  await page.setViewportSize({ width: 960, height: 720 });
  await expect(page.locator(".resume-thumbnail")).toHaveCSS("width", "224px");
  expect((await page.getByTestId("resume-card").boundingBox())!.height).toBeGreaterThanOrEqual(126);
  await page.screenshot({ path: "test-results/home-baseline/half-width.png", animations: "disabled" });
  await page.setViewportSize({ width: 640, height: 720 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/home-baseline/mobile.png", animations: "disabled" });
});

test("manual refresh reloads the first page and keeps a compact spinner visible above populated results", async ({
  page,
}) => {
  await seed(page);
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    (window as any).homeDelay = 600;
    (window as any).homeUpdated = true;
  });
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  await refresh.click();
  const spinner = page.getByTestId("video-loading");
  await expect(spinner).toBeInViewport();
  await expect(spinner).toHaveCSS("width", "40px");
  await expect(refresh).toBeDisabled();
  await page.screenshot({ path: "test-results/home-baseline/refresh.png" });
  await expect(page.locator(".video-card")).toHaveCount(9);
  await expect(page.locator(".video-card h3").first()).toContainText("Refreshed");
  await expect(spinner).toHaveCount(0);
  await expect(refresh).toBeEnabled();
  await expect(page.getByRole("button", { name: "Load more", exact: true })).toHaveCount(0);
  await page.getByRole("textbox", { name: "Search YouTube", exact: true }).fill("latest");
  await page.getByRole("textbox", { name: "Search YouTube", exact: true }).press("Enter");
  await expect(page.locator(".video-card h3")).toHaveText(["latest"]);
  await refresh.click();
  await expect(spinner).toBeInViewport();
  await expect(spinner).toHaveCount(0);
  const search = await page.evaluate(() =>
    (window as any).homeRequests.filter((r: any) => r.command === "youtube:search").at(-1),
  );
  expect(search.payload).toEqual({ query: "latest", page: "" });
});

test("retrying failed subscription configuration replaces the initial error", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    (window as any).homeSubscriptionsFails = true;
  });
  await page.goto("/#/home");
  await expect(page.getByRole("alert")).toContainText("Could not read subscriptions.");
  await page.evaluate(() => {
    (window as any).homeSubscriptionsFails = false;
  });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".video-card")).toHaveCount(9);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("refresh remixes unchanged subscription uploads while pinning the newest", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  const order = () =>
    page.locator(".video-card").evaluateAll((cards) => cards.map((card) => card.getAttribute("href")));
  const first = await order();
  expect(first[0]).toContain("abcdefghij0");
  await page.evaluate(() => {
    Math.random = () => 0.9999;
  });
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  await refresh.click();
  await expect(refresh).toBeEnabled();
  const shuffled = await order();
  expect(shuffled[0]).toEqual(first[0]);
  expect(shuffled.slice(1)).not.toEqual(first.slice(1));
  expect([...shuffled].sort()).toEqual([...first].sort());
  const feeds = await page.evaluate(() =>
    (window as any).homeRequests.filter((request: any) => request.command === "youtube:feed"),
  );
  expect(feeds).toHaveLength(2);
  await refresh.click();
  await expect(page.locator(".video-card")).toHaveCount(9);
  expect((await order())[0]).toEqual(first[0]);
});

test("refresh keeps ranked search results in the server order instead of shuffling them", async ({
  page,
}) => {
  await seed(page);
  await page.addInitScript(() => {
    Math.random = () => 0;
  });
  await page.goto("/#/home");
  await expect(page.locator(".video-card")).toHaveCount(9);
  const input = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await input.fill("ranked");
  await input.press("Enter");
  const ranked = Array.from({ length: 9 }, (_, i) => `#/watch?v=abcdefghij${i}`);
  const order = () =>
    page.locator(".video-card").evaluateAll((cards) => cards.map((card) => card.getAttribute("href")));
  await expect.poll(order).toEqual(ranked);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
  expect(await order()).toEqual(ranked);
});

test("automatic discovery pages buffer incomplete rows and release the final videos at exhaustion", async ({
  page,
}) => {
  await seed(page);
  await page.addInitScript(() => {
    (window as any).homeRowPages = true;
  });
  await page.setViewportSize({ width: 1908, height: 600 });
  await page.goto("/#/home");
  const input = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await input.fill("rows");
  await input.press("Enter");
  await expect(page.locator(".video-card")).toHaveCount(6);
  await page.setViewportSize({ width: 900, height: 480 });
  await expect(page.locator(".video-card")).toHaveCount(8);
  await page.setViewportSize({ width: 1908, height: 600 });
  await expect(page.locator(".video-card")).toHaveCount(6);
  await page.screenshot({
    path: "test-results/home-baseline/complete-rows.png",
    animations: "disabled",
  });
  const before = await page
    .locator(".video-card")
    .evaluateAll((cards) => cards.map((card) => card.getAttribute("href")));
  await nextPage(page);
  await expect(page.locator(".video-card")).toHaveCount(12);
  expect(
    await page
      .locator(".video-card")
      .evaluateAll((cards) => cards.slice(0, 6).map((card) => card.getAttribute("href"))),
  ).toEqual(before);
  // A near-end prefetch may also fill the following page while the viewport is still close.
  for (let attempt = 0; attempt < 3 && (await page.locator(".video-card").count()) < 17; attempt++) {
    await page.getByTestId("discovery-pagination").scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeEnabled();
    await page.waitForTimeout(400);
    const count = await page.locator(".video-card").count();
    expect(count === 17 || count % 3 === 0).toBe(true);
  }
  await expect(page.locator(".video-card")).toHaveCount(17);
  const calls = await page.evaluate(
    () =>
      (window as any).homeRequests.filter((r: any) => r.command === "youtube:search" && r.payload.page)
        .length,
  );
  await page.getByTestId("discovery-pagination").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(
      () =>
        (window as any).homeRequests.filter(
          (r: any) => r.command === "youtube:search" && r.payload.page,
        ).length,
    ),
  ).toBe(calls);
});

test("automatic loading stops on failure and retries without losing buffered uploads", async ({
  page,
}) => {
  await seed(page);
  await page.addInitScript(() => {
    (window as any).homeRowPages = true;
    (window as any).homeMoreFails = true;
  });
  await page.setViewportSize({ width: 1908, height: 600 });
  await page.goto("/#/home");
  const input = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await input.fill("rows");
  await input.press("Enter");
  await expect(page.locator(".video-card")).toHaveCount(6);
  await nextPage(page);
  await expect(page.getByRole("alert")).toHaveText("Could not load more videos.");
  await expect(page.locator(".video-card")).toHaveCount(8);
  const count = await page.evaluate(
    () =>
      (window as any).homeRequests.filter((r: any) => r.command === "youtube:search" && r.payload.page)
        .length,
  );
  await page.getByTestId("discovery-pagination").scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(
      () =>
        (window as any).homeRequests.filter(
          (r: any) => r.command === "youtube:search" && r.payload.page,
        ).length,
    ),
  ).toBe(count);
  await page.evaluate(() => {
    (window as any).homeMoreFails = false;
  });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect.poll(() => page.locator(".video-card").count()).toBeGreaterThanOrEqual(12);
  const countAfterRetry = await page.locator(".video-card").count();
  expect(countAfterRetry === 17 || countAfterRetry % 3 === 0).toBe(true);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

for (const source of ["empty", "local", "youtube"]) {
  test(`Continue Watching hides for ${source === "empty" ? "empty history" : `a completed latest ${source} video`}`, async ({
    page,
  }) => {
    await seed(page);
    await page.addInitScript((source) => {
      const older = {
        id: 3,
        title: "Older unfinished video",
        seconds: 20,
        duration: 100,
        watchedAt: 10,
      };
      const finished = { id: 4, title: "Finished video", seconds: 100, duration: 100, watchedAt: 20 };
      (window as any).homeHistoryOverride = {
        documents: [],
        vocabulary: [],
        error: "",
        videos: source === "empty" ? [] : source === "local" ? [older, finished] : [older],
        youtubeHistory: source === "youtube" ? [{ ...finished, youtubeId: "abcdefghij0" }] : [],
      };
    }, source);
    await page.goto("/#/home");
    await expect(page.locator(".video-card")).toHaveCount(9);
    await expect(page.getByRole("heading", { name: "CONTINUE WATCHING" })).toHaveCount(0);
    await expect(page.getByTestId("resume-card")).toHaveCount(0);
  });
}

test("Continue Watching excludes the current feed video and returns when completed", async ({
  page,
}) => {
  await seed(page);
  await page.addInitScript(() => {
    (window as any).homeHistoryOverride = {
      documents: [],
      videos: [],
      vocabulary: [],
      error: "",
      youtubeHistory: [
        {
          youtubeId: "abcdefghij0",
          title: "Current video",
          channel: "Korean Culture Podcast",
          seconds: 30,
          duration: 100,
          watchedAt: 100,
        },
      ],
    };
  });
  await page.goto("/#/home");
  await expect(page.getByTestId("resume-card")).toContainText("Current video");
  const duplicate = page.locator('.video-card[href="#/watch?v=abcdefghij0"]');
  await expect(duplicate).toHaveCount(0);
  await expect(page.locator(".video-card")).toHaveCount(8);
  await expect(duplicate).toHaveCount(0);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.locator(".video-card")).toHaveCount(8);
  await expect(duplicate).toHaveCount(0);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.evaluate(() => {
    (window as any).homeHistoryOverride.youtubeHistory[0].seconds = 100;
  });
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("resume-card")).toHaveCount(0);
  await expect(duplicate).toHaveCount(1);
});

test("video cards prefer sharp thumbnails and fall back when unavailable", async ({ page }) => {
  await seed(page);
  await page.route("https://i.ytimg.com/vi/abcdefghij0/maxresdefault.jpg", (route) =>
    route.fulfill({ status: 404, body: "missing" }),
  );
  await page.goto("/#/home");
  const image = page.locator('.video-card[href*="abcdefghij0"] .video-thumbnail img');
  await expect(image).toHaveAttribute("src", "https://i.ytimg.com/vi/abcdefghij0/hqdefault.jpg");
  const other = page.locator('.video-card[href*="abcdefghij1"] .video-thumbnail img');
  await expect(other).toHaveAttribute("src", "https://i.ytimg.com/vi/abcdefghij1/maxresdefault.jpg");
});
