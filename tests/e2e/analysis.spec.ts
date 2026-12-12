import { expect, test, type Page } from "./fixtures";
async function seed(page: Page, offline = false, provider = "wiktionary") {
  await page.addInitScript(
    ({ offline, provider }) => {
      let saved: any = null;
      const definition = (text: string) => ({
        term: "개발하다",
        text,
        hanja: "開發하다",
        partOfSpeech: "verb",
        sourceUrl: "https://en.wiktionary.org/wiki/개발하다",
        note: null,
      });
      (window as any).analysisCalls = [];
      (window as any).failSave = false;
      (window as any).sori = {
        // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
        invoke: async (channel: string, command: any, payload: any) => {
          if (channel === "dictionary:view") {
            ((window as any).dictionaryViews ??= []).push(command);
            return { ok: true, data: { status: "loaded", error: "" }, error: "" };
          }
          if (channel === "shell:openExternal") return null;
          (window as any).analysisCalls.push({ command, payload });
          let data: any = null;
          if (command === "document:read") data = { content: "개발했다고", pdfPath: null, position: 0 };
          if (command === "analyzeText")
            data = [
              { form: "개발", tag: "NNG", start: 0, end: 2, surface: "개발" },
              { form: "하", tag: "XSV", start: 2, end: 3, surface: "했" },
              { form: "었", tag: "EP", start: 2, end: 3, surface: "했" },
              { form: "다고", tag: "EF", start: 3, end: 5, surface: "다고" },
            ];
          if (command === "dictionary:settings") data = { provider, hasKey: provider === "krdict" };
          if (command === "dictionary:lookup") {
            if (
              (window as any).krdictHasResults &&
              payload.provider === "krdict" &&
              payload.term === "개발하다"
            )
              return {
                ok: true,
                error: "",
                data: [
                  {
                    ...definition("KRDict fetched meaning"),
                    sourceUrl: "https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo=1234",
                  },
                ],
              };
            if (
              payload.term === "-었" &&
              payload.provider === "wiktionary" &&
              !offline &&
              !(window as any).lookupFail
            )
              return {
                ok: true,
                error: "",
                data: [
                  {
                    term: "-었",
                    partOfSpeech: "suffix",
                    text: "Fetched ending definition from the dictionary.",
                    sourceUrl: "https://en.wiktionary.org/wiki/-었",
                  },
                ],
              };
            if (
              offline ||
              (window as any).lookupFail ||
              ((window as any).krdictFail && payload.provider === "krdict")
            )
              return { ok: false, data: null, error: "Dictionary is offline." };
            data =
              payload.provider === "wiktionary" && payload.term === "개발하다"
                ? [
                    definition(
                      "develop; exploit — To make land, natural resources, etc., useful, or easy to utilize.",
                    ),
                    definition("develop — To improve one's ability, knowledge, etc."),
                    definition(
                      "develop — To improve or expand the economy of a nation or a certain industry.",
                    ),
                    definition("develop — Another meaning"),
                  ]
                : [];
          }
          if (command === "vocabulary:save") {
            if ((window as any).failSave) {
              (window as any).failSave = false;
              return { ok: false, data: null, error: "Could not save. Try again." };
            }
            saved = { id: 9, ...payload.input };
          }
          if (command === "vocabulary:edit")
            saved = {
              ...saved,
              normalizedForm: payload.input.normalizedForm,
              tags: payload.input.tags,
              definition: {
                ...saved.definition,
                text: payload.input.meaning,
                note: payload.input.note,
              },
            };
          if (command === "vocabulary:remove") saved = null;
          if (command === "vocabulary:find") data = saved;
          return { ok: true, data, error: "" };
        },
        onEvent: () => () => {},
      };
    },
    { offline, provider },
  );
  await page.route("https://korean.dict.naver.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<h1>Naver dictionary</h1>" }),
  );
  await page.goto("/#/reader?id=1");
  await page.getByTestId("token-0").click();
}

test("automatic lemma lookup, selectable meanings, saved definitions and editable vocabulary", async ({
  page,
}) => {
  await seed(page);
  await expect(page.getByTestId("dictionary-definitions").getByRole("button")).toHaveCount(3);
  const breakdown = page.getByTestId("word-breakdown");
  await expect(breakdown).toBeVisible();
  await expect(breakdown).toContainText("개발하다");
  await expect(breakdown).toContainText("develop; exploit");
  await expect(breakdown).toContainText("-었");
  await expect(breakdown).toContainText("Fetched ending definition from the dictionary.");
  await expect(breakdown).toContainText("-다고");
  await page.getByRole("button", { name: "See 1 more meaning" }).click();
  await expect(page.getByTestId("dictionary-definitions").getByRole("button")).toHaveCount(4);
  await page.getByRole("button", { name: "Select meaning 2", exact: true }).click();
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Word", exact: true })).toHaveValue("개발하다");
  await expect(page.getByRole("textbox", { name: "Meanings" })).toHaveValue(/improve one's ability/);
  await page.getByRole("textbox", { name: "Tags", exact: true }).fill("reading, verbs, reading");
  await page.evaluate(() => {
    (window as any).failSave = true;
  });
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await expect(page.getByRole("button", { name: "Edit saved word" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const input = await page.evaluate(
    () =>
      (window as any).analysisCalls.find((call: any) => call.command === "vocabulary:save").payload
        .input,
  );
  expect(input.word).toBe("개발했다고");
  expect(input.normalizedForm).toBe("개발하다");
  expect(input.tags).toEqual(["reading", "verbs"]);
  expect(input.definition.sourceUrl).toContain("wiktionary.org");
  await page.getByRole("button", { name: "Edit saved word" }).click();
  await page.getByRole("textbox", { name: "Meanings" }).fill("my saved meaning");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await page.getByRole("button", { name: "Edit saved word" }).click();
  await expect(page.getByRole("textbox", { name: "Meanings" })).toHaveValue("my saved meaning");
  await page.getByRole("button", { name: "Remove saved word" }).click();
  await expect(page.getByRole("button", { name: "Save word", exact: true })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
});

test("lookup failures retain morphology and allow offline custom meanings", async ({ page }) => {
  await seed(page, true);
  await expect(page.getByTestId("dictionary-error")).toContainText("offline");
  await expect(page.getByTestId("word-breakdown")).toContainText("-었");
  await expect(page.getByTestId("word-breakdown")).toContainText("Ending");
  await expect(page.getByTestId("word-breakdown")).not.toContainText("Past tense");
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page.getByRole("textbox", { name: "Meanings" }).fill("offline custom meaning");
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await expect(page.getByTestId("analysis-panel")).toContainText("available offline");
});

test("dictionary tabs retain frames and drafts, reorder by dragging, and dismiss cleanly", async ({
  page,
}) => {
  await page.clock.install();
  await seed(page);
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page.getByRole("textbox", { name: "Meanings" }).fill("draft survives tabs");
  await page.getByTestId("embed-tab-naver-ko").click();
  await expect(page.frameLocator('iframe[title="Naver"]').getByRole("heading")).toHaveText(
    "Naver dictionary",
  );
  await expect(
    page.getByText("If the dictionary doesn't load here, open it in your browser.", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("details.sources")).toHaveCount(0);
  await page.getByTestId("analysis-tab").click();
  await expect(page.locator('iframe[title="Naver"]')).toHaveCount(1);
  await page.clock.fastForward(31_000);
  await expect(page.locator('iframe[title="Naver"]')).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Meanings" })).toHaveValue("draft survives tabs");
  await page.getByTestId("embed-tab-krdict").dragTo(page.getByTestId("embed-tab-papago"));
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).enabled)).toEqual([
    "naver-ko",
    "papago",
    "krdict",
  ]);
  await page.getByRole("textbox", { name: "Word", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("save-word-editor")).toHaveCount(0);
  await page.getByRole("button", { name: "Close analysis" }).click();
  await expect(page.getByTestId("analysis-panel")).toHaveCount(0);
});

test("analysis sidebar stays at the right window edge below the header", async ({ page }) => {
  await page.setViewportSize({ width: 1908, height: 1030 });
  await seed(page);
  const sidebar = page.getByTestId("reader-analysis");
  for (const width of [1908, 800]) {
    await page.setViewportSize({ width, height: 1030 });
    await expect
      .poll(async () => {
        const box = await sidebar.boundingBox();
        return box ? Math.round(box.x + box.width) : 0;
      })
      .toBe(width);
    const box = (await sidebar.boundingBox())!;
    expect(box.y).toBe(56);
    expect(Math.round(box.height + box.y)).toBe(1030);
    expect(box.width).toBe(500);
  }
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await expect(sidebar).toHaveCount(0);
});

test("analysis panel visual baselines", async ({ page }) => {
  await page.setViewportSize({ width: 1908, height: 1030 });
  await seed(page);
  await expect(page.getByRole("button", { name: "Select meaning 1", exact: true })).toBeVisible();
  await page
    .getByTestId("analysis-panel")
    .screenshot({ path: "test-results/analysis-baseline/analysis.png" });
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page
    .getByTestId("analysis-panel")
    .screenshot({ path: "test-results/analysis-baseline/save.png" });
});

test("KRDict empty results fall back to Wiktionary", async ({ page }) => {
  await seed(page, false, "krdict");
  await expect(page.getByRole("button", { name: "Select meaning 1", exact: true })).toBeVisible();
  expect(
    await page.evaluate(() =>
      (window as any).analysisCalls.some(
        (call: any) => call.command === "dictionary:lookup" && call.payload.provider === "wiktionary",
      ),
    ),
  ).toBe(true);
});

test("KRDict and Wiktionary failures show the fallback error", async ({ page }) => {
  await seed(page, true, "krdict");
  await expect(page.getByTestId("dictionary-error")).toContainText("offline");
  expect(
    await page.evaluate(() =>
      (window as any).analysisCalls
        .filter((call: any) => call.command === "dictionary:lookup")
        .map((call: any) => call.payload.provider),
    ),
  ).toEqual(["krdict", "offline", "wiktionary"]);
});

test("KRDict errors fall back to Wiktionary definitions", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).krdictFail = true;
  });
  await seed(page, false, "krdict");
  await expect(page.getByRole("button", { name: "Select meaning 1", exact: true })).toBeVisible();
  await expect(page.getByTestId("dictionary-error")).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      (window as any).analysisCalls
        .filter((call: any) => call.command === "dictionary:lookup")
        .map((call: any) => call.payload.provider),
    ),
  ).toContain("wiktionary");
});

test("breakdown fetches lexical meanings independently of the current dictionary result", async ({
  page,
}) => {
  await seed(page);
  await expect(page.getByTestId("dictionary-definitions")).toBeVisible();
  await expect(page.getByTestId("word-breakdown").getByRole("button")).toHaveCount(0);
  await expect(page.getByTestId("word-breakdown")).toContainText("develop; exploit");
  await expect(page.getByTestId("word-breakdown")).toContainText(
    "Fetched ending definition from the dictionary.",
  );
});

test("KRDict tab loads the mobile website in an isolated native view and hides it on tab switch", async ({
  page,
}) => {
  await seed(page);
  await page.getByTestId("embed-tab-krdict").click();
  await expect(page.getByTestId("krdict-site")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).dictionaryViews?.some(
          (view: any) => view.visible && view.word === "개발했다고",
        ),
      ),
    )
    .toBe(true);
  await expect(page.locator('iframe[title="KRDict"]')).toHaveCount(0);
  await expect(page.locator("details.sources")).toHaveCount(0);
  await page.getByTestId("analysis-tab").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).dictionaryViews?.at(-1)?.visible))
    .toBe(false);
  const viewCount = () => page.evaluate(() => (window as any).dictionaryViews?.length ?? 0);
  const settled = await viewCount();
  await page.waitForTimeout(600);
  expect(await viewCount()).toBe(settled);
});

test("closing the sidebar retains embedded tabs for 30 seconds and reuses them on reopen", async ({
  page,
}) => {
  await seed(page);
  await page.getByTestId("embed-tab-naver-ko").click();
  await expect(page.frameLocator('iframe[title="Naver"]').getByRole("heading")).toBeVisible();
  await page.evaluate(() => {
    (window as any).cachedDictionaryFrame = document.querySelector('iframe[title="Naver"]');
  });
  await page.clock.install();
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await expect(page.getByTestId("reader-analysis")).toHaveCount(0);
  await expect(page.locator('iframe[title="Naver"]')).toHaveCount(1);
  await page.getByTestId("token-0").click();
  await expect(page.getByTestId("reader-analysis")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.querySelector('iframe[title="Naver"]') === (window as any).cachedDictionaryFrame,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await page.clock.fastForward(31_000);
  await expect(page.locator('iframe[title="Naver"]')).toHaveCount(0);
});

test("reading-session definitions survive sidebar cleanup and clear after leaving the document", async ({
  page,
}) => {
  await seed(page);
  await expect(page.getByTestId("word-breakdown")).toContainText("Fetched ending definition");
  const count = () =>
    page.evaluate(
      () =>
        (window as any).analysisCalls.filter((call: any) => call.command === "dictionary:lookup")
          .length,
    );
  const initial = await count();
  await page.clock.install();
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await page.clock.fastForward(31_000);
  await page.getByTestId("token-0").click();
  await expect(page.getByTestId("word-breakdown")).toContainText("Fetched ending definition");
  expect(await count()).toBe(initial);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByTestId("token-0")).toHaveCount(0);
  await page.evaluate(() => (location.hash = "/reader?id=1"));
  await page.getByTestId("token-0").click();
  await expect(page.getByTestId("word-breakdown")).toContainText("Fetched ending definition");
  expect(await count()).toBeGreaterThan(initial);
});

test("dictionary tabs lift while dragging and slide neighbors into the vacated slot", async ({
  page,
}) => {
  await seed(page);
  const naver = page.getByTestId("embed-tab-naver-ko");
  const krdict = page.getByTestId("embed-tab-krdict");
  const papago = page.getByTestId("embed-tab-papago");
  await naver.hover();
  const from = (await naver.boundingBox())!;
  const to = (await krdict.boundingBox())!;
  const last = (await papago.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  const preview = page.getByTestId("tab-drag-preview");
  await expect(preview).toBeVisible();
  await expect(preview).toHaveText("Naver");
  expect(await preview.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe("none");
  await expect(naver).toHaveClass(/drag-source/);
  await expect
    .poll(async () => Math.round((await krdict.boundingBox())!.x))
    .toBe(Math.round(to.x - from.width));
  expect((await papago.boundingBox())!.x).toBe(last.x);
  await page.mouse.up();
  await expect(preview).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).enabled)).toEqual([
    "krdict",
    "naver-ko",
    "papago",
  ]);
  await expect(page.getByTestId("analysis-tab")).toHaveAttribute("aria-selected", "true");
  await naver.click();
  await expect(naver).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Control+Shift+Equal");
  await expect(page.locator("html")).toHaveCSS("zoom", "1.1");
  // The first reorder is still settling on other tabs; wait for those transforms,
  // not the unrelated reader-content animation, before measuring the reverse drag.
  await page.getByRole("tablist", { name: "Word tools" }).evaluate(async (element) => {
    await document.fonts.ready;
    await Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  await naver.hover();
  const moved = (await naver.boundingBox())!;
  const before = (await krdict.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2, { steps: 8 });
  await expect(preview).toBeVisible();
  await expect
    .poll(async () => Math.abs((await krdict.boundingBox())!.x - (before.x + moved.width)))
    .toBeLessThan(2);
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await page.mouse.up();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("sori-embeds")!).enabled)).toEqual([
    "krdict",
    "naver-ko",
    "papago",
  ]);
});

test("reader content moves with transforms rather than animated layout", async ({ page }) => {
  await page.setViewportSize({ width: 1908, height: 1030 });
  await seed(page);
  const column = page.locator(".text-column");
  await column.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const frames = await page.evaluate(async () => {
    (document.querySelector('[aria-label="Close analysis"]') as HTMLButtonElement).click();
    await new Promise(requestAnimationFrame);
    return document
      .querySelector(".text-column")!
      .getAnimations()
      .flatMap((animation) =>
        (animation.effect as KeyframeEffect).getKeyframes().map((frame) => frame.transform),
      );
  });
  expect(frames.some((value) => typeof value === "string" && value.includes("translateX"))).toBe(true);
  await expect(page.locator(".workspace")).not.toHaveCSS("transition-property", "padding-right");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByTestId("token-0").click();
  expect(await column.evaluate((element) => element.getAnimations().length)).toBe(0);
});
