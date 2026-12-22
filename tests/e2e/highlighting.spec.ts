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
