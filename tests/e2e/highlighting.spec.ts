import { expect, test, type Page } from "./fixtures";

const tokens = [
  { form: "학교", tag: "NNG", surface: "학교", start: 0, end: 2, wordIndex: 0, sentenceIndex: 0 },
  { form: "에", tag: "JKB", surface: "에", start: 2, end: 3, wordIndex: 0, sentenceIndex: 0 },
  { form: "가", tag: "VV", surface: "갔", start: 4, end: 5, wordIndex: 1, sentenceIndex: 0 },
  { form: "았", tag: "EP", surface: "어", start: 5, end: 6, wordIndex: 1, sentenceIndex: 0 },
  { form: "어요", tag: "EF", surface: "요", start: 6, end: 7, wordIndex: 1, sentenceIndex: 0 },
];

async function seedReader(page: Page) {
  await page.addInitScript((tokenList) => {
    const host = window as any;
    const listeners: ((payload: any) => void)[] = [];
    host.highlightLexicon = [
      { word: "학교", normalizedForm: null, status: "learning" },
      { word: "갔어요", normalizedForm: "가다", status: "known" },
    ];
    host.lexiconCalls = 0;
    host.emitLibraryChange = () =>
      listeners.forEach((listener) => listener({ name: "library-changed" }));
    host.sori = {
      onEvent: (_channel: string, listener: (payload: any) => void) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
      invoke: (_channel: string, command: string) => {
        let data: any = null;
        if (command === "library:state")
          data = {
            documents: [{ id: 1, title: "이야기" }],
            videos: [],
            vocabulary: [],
            youtubeHistory: [],
            error: "",
          };
        if (command === "document:read")
          data = { content: "학교에 갔어요.", pdfPath: null, position: 0 };
        if (command === "analyzeText") data = tokenList;
        if (command === "vocabulary:lexicon") {
          host.lexiconCalls++;
          data = host.highlightLexicon;
        }
        if (command === "progress:saveDocument") data = null;
        return Promise.resolve({ ok: true, data, error: "" });
      },
    };
  }, tokens);
  await page.goto("/#/reader?id=1");
}

async function tokenColor(page: Page, variable: string) {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, variable);
}

test("reader colors learning and known words and refreshes on library changes", async ({ page }) => {
  await seedReader(page);
  const learning = page.getByTestId("token-0");
  const known = page.getByTestId("token-4");
  await expect(learning).toHaveAttribute("data-highlight", "learning");
  await expect(known).toHaveAttribute("data-highlight", "known");
  expect(await learning.evaluate((el) => getComputedStyle(el).color)).toBe(
    await tokenColor(page, "--highlight-saved"),
  );
  expect(await known.evaluate((el) => getComputedStyle(el).color)).toBe(
    await tokenColor(page, "--highlight-known"),
  );

  await page.evaluate(() => {
    const host = window as any;
    host.highlightLexicon = [{ word: "학교", normalizedForm: null, status: "known" }];
    host.emitLibraryChange();
  });
  await expect(learning).toHaveAttribute("data-highlight", "known");
  await expect(known).not.toHaveAttribute("data-highlight");
  await expect.poll(() => page.evaluate(() => (window as any).lexiconCalls)).toBeGreaterThan(1);

  await page.evaluate(() => localStorage.setItem("sori-highlight-words", "false"));
  await page.reload();
  await expect(page.getByTestId("token-0")).not.toHaveAttribute("data-highlight");
  await expect(page.getByTestId("token-4")).not.toHaveAttribute("data-highlight");
  expect(await page.evaluate(() => localStorage.getItem("sori-highlight-words"))).toBe("false");
});

test("PDF pages wash saved and known words behind the text layer", async ({ page }) => {
  const generator = await page.context().newPage();
  await generator.setContent(
    '<html><body style="font-family: sans-serif; font-size: 24px">학교에 갔어요.</body></html>',
  );
  const fixture = await generator.pdf();
  await generator.close();
  await page.route("**/korean.pdf", (route) =>
    route.fulfill({ contentType: "application/pdf", body: fixture }),
  );
  await page.addInitScript((tokenList) => {
    const open = XMLHttpRequest.prototype.open; // eslint-disable-line @typescript-eslint/unbound-method -- captured to patch and restore the prototype method
    XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...args: any[]) {
      return (open as any).call(
        this,
        method,
        String(url).startsWith("sori-pdf:") ? "/korean.pdf" : url,
        ...args,
      );
    };
    const host = window as any;
    const listeners: ((payload: any) => void)[] = [];
    host.highlightLexicon = [
      { word: "학교", normalizedForm: null, status: "learning" },
      { word: "갔어요", normalizedForm: "가다", status: "known" },
    ];
    host.emitLibraryChange = () =>
      listeners.forEach((listener) => listener({ name: "library-changed" }));
    host.sori = {
      onEvent: (_channel: string, listener: (payload: any) => void) => {
        listeners.push(listener);
        return () => listeners.splice(listeners.indexOf(listener), 1);
      },
      invoke: (_channel: string, command: string, payload: any) => {
        let data: any = null;
        if (command === "library:state")
          data = {
            documents: [{ id: 1, title: "PDF 이야기" }],
            videos: [],
            vocabulary: [],
            youtubeHistory: [],
            error: "",
          };
        if (command === "document:read") data = { content: "", pdfPath: "korean.pdf", position: 0 };
        if (command === "analyzeText") {
          const text = String(payload.text ?? "");
          const school = text.indexOf("학교에");
          const went = text.indexOf("갔어요");
          const result: any[] = [];
          if (school >= 0) {
            result.push(
              { ...tokenList[0], start: school, end: school + 2 },
              { ...tokenList[1], start: school + 2, end: school + 3 },
            );
          }
          if (went >= 0) {
            result.push(
              { ...tokenList[2], start: went, end: went + 1 },
              { ...tokenList[3], start: went + 1, end: went + 2 },
              { ...tokenList[4], start: went + 2, end: went + 3 },
            );
          }
          data = result;
        }
        if (command === "vocabulary:lexicon") data = host.highlightLexicon;
        return Promise.resolve({ ok: true, data, error: "" });
      },
    };
  }, tokens);
  await page.goto("/#/reader?id=1");
  const learning = page.locator('.pdf-word-wash[data-highlight="learning"]');
  const known = page.locator('.pdf-word-wash[data-highlight="known"]');
  await expect(learning.first()).toBeVisible();
  await expect(known.first()).toBeVisible();
  const washColor = (variable: string) =>
    page.evaluate((name) => {
      const probe = document.createElement("div");
      probe.style.background = `var(${name})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return color;
    }, variable);
  expect(await learning.first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    await washColor("--highlight-saved-paper"),
  );
  expect(await known.first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    await washColor("--highlight-known-paper"),
  );
  await page.evaluate(() => {
    const host = window as any;
    host.highlightLexicon = [{ word: "학교", normalizedForm: null, status: "known" }];
    host.emitLibraryChange();
  });
  await expect(page.locator('.pdf-word-wash[data-highlight="learning"]')).toHaveCount(0);
  await expect(page.locator('.pdf-word-wash[data-highlight="known"]')).toHaveCount(1);
  const wordBox = await page.evaluate(() => {
    for (const span of document.querySelectorAll(".textLayer span")) {
      const node = span.firstChild;
      if (node?.nodeType !== Node.TEXT_NODE) continue;
      const at = (node.textContent ?? "").indexOf("학교");
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 2);
      const { x, y, width, height } = range.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2 };
    }
    return null;
  });
  expect(wordBox).not.toBeNull();
  await page.mouse.click(wordBox!.x, wordBox!.y);
  await expect(page.getByTestId("reader-analysis")).toBeVisible();
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await expect(page.getByTestId("reader-analysis")).toHaveCount(0);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.locator('.pdf-word-wash[data-highlight="known"]').first()).toBeVisible();
});
