import { expect, test } from "./fixtures";
function pdfFixture(pages = 3) {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(" ")}] /Count ${pages} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (let i = 0; i < pages; i++) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    const text = `BT /F1 20 Tf 72 700 Td (PDF sample page ${i + 1}) Tj ET`;
    objects.push(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  }
  let result = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(Buffer.byteLength(result));
    result += `${i + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(result);
  result += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  result += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  return Buffer.from(
    result + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`,
  );
}

test("text reader uses its document title, plain column and preserved progress", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).saves = [];
    (window as any).sori = {
      onEvent: () => () => {},
      // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
      invoke: async (_channel: string, command: string, payload: any) => {
        let data: any = null;
        if (command === "library:state")
          data = {
            documents: [
              { id: 1, title: "KAIST" },
              { id: 2, title: "Second" },
            ],
          };
        if (command === "document:read")
          data = {
            content: payload.id === 1 ? "한국 연구진 개발 성공\n\n".repeat(80) : "두번째 문서",
            pdfPath: null,
            position: payload.id === 1 ? 0.6 : 0,
          };
        if (command === "analyzeText")
          data = [{ form: "한국", tag: "NNG", start: 0, end: 2, surface: "한국" }];
        if (command === "progress:saveDocument") (window as any).saves.push(payload);
        if (command === "dictionary:settings") data = { provider: "wiktionary" };
        if (command === "dictionary:lookup") data = [];
        return { ok: true, data, error: "" };
      },
    };
  });
  await page.setViewportSize({ width: 1908, height: 1030 });
  await page.goto("/#/reader?id=1");
  await expect(page.getByText("KAIST", { exact: true })).toBeVisible();
  const reader = page.getByTestId("reader-text");
  await expect
    .poll(() => reader.evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight)))
    .toBeCloseTo(0.6, 1);
  expect(await reader.locator("article").evaluate((el) => el.clientWidth)).toBeLessThanOrEqual(780);
  await reader.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(page.getByTestId("token-0")).toBeVisible();
  await page.getByTestId("token-0").click();
  await expect(page.getByTestId("reader-analysis")).toBeVisible();
  await page.getByTestId("reader-analysis").hover();
  await expect(page.getByTestId("token-0")).toHaveCSS("text-decoration-line", "underline");
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await expect(page.getByTestId("reader-analysis")).toHaveCount(0);
  await page.screenshot({ path: "test-results/reader-baseline/text.png" });
  const appZoom = await page.locator("html").evaluate((el) => getComputedStyle(el).zoom);
  const fontSize = await reader.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const lineHeight = await reader.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  await reader.hover();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -100);
  await expect(reader).toHaveCSS("font-size", `${fontSize * 1.1}px`);
  await expect(reader).toHaveCSS("line-height", `${lineHeight * 1.1}px`);
  await expect(page.locator("html")).toHaveCSS("zoom", appZoom);
  await page.mouse.wheel(0, 100);
  await expect(reader).toHaveCSS("font-size", `${fontSize}px`);
  await page.keyboard.up("Control");
  await page.evaluate(() => {
    location.hash = "/reader?id=2";
  });
  await expect(page.getByText("Second", { exact: true })).toBeVisible();
  await expect(reader).toContainText("두번째 문서");
  await expect(page.getByTestId("reader-analysis")).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).saves.some((item: any) => item.id === 1 && item.position === 0),
      ),
    )
    .toBe(true);
});

test("saved word context keeps the full sentence around the selection", async ({ page }) => {
  await page.addInitScript(() => {
    const content = "몸이 추워지는 그리고 소름 돋는 그런 생각이 날 때가 있잖아요.\n\n다음 문장입니다.";
    const host = window as any;
    host.contextSaves = [];
    host.sori = {
      onEvent: () => () => {},
      invoke: async (_channel: string, command: string, payload: any) => {
        let data: any = null;
        if (command === "library:state")
          data = {
            documents: [{ id: 1, title: "문장" }],
            videos: [],
            vocabulary: [],
            youtubeHistory: [],
            error: "",
          };
        if (command === "document:read") data = { content, pdfPath: null, position: 0 };
        if (command === "analyzeText") {
          const text = String(payload.text ?? "");
          const start = text.indexOf("생각이");
          data =
            start >= 0
              ? [
                  {
                    form: "생각",
                    tag: "NNG",
                    start,
                    end: start + 3,
                    surface: "생각이",
                    wordIndex: 0,
                    sentenceIndex: 0,
                  },
                ]
              : [];
        }
        if (command === "dictionary:settings")
          data = {
            provider: "offline",
            order: ["offline"],
            enabled: ["offline"],
            builtIn: { version: "2026-11", entries: 54134 },
          };
        if (command === "dictionary:lookup") data = [];
        if (command === "vocabulary:find") data = null;
        if (command === "vocabulary:save") {
          host.contextSaves.push(payload);
          data = { id: 1, ...payload.input };
        }
        return Promise.resolve({ ok: true, data, error: "" });
      },
    };
  });
  await page.goto("/#/reader?id=1");
  await page.getByRole("button", { name: "Analyze 생각이" }).click();
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page
    .getByTestId("save-word-editor")
    .getByRole("button", { name: "Save word", exact: true })
    .click();
  await expect(page.getByTestId("save-word-editor")).toHaveCount(0);
  const saved = await page.evaluate(() => (window as any).contextSaves[0]);
  expect(saved).toMatchObject({
    kind: "document",
    id: 1,
    input: { word: "생각이", context: "몸이 추워지는 그리고 소름 돋는 그런 생각이 날 때가 있잖아요." },
  });
});

test("PDF fits Book view and preserves its page across zoom, Scroll and resize", async ({ page }) => {
  const fixture = pdfFixture();
  await page.route("**/reader-fixture.pdf", (route) =>
    route.fulfill({ contentType: "application/pdf", body: fixture }),
  );
  await page.addInitScript(() => {
    const open = XMLHttpRequest.prototype.open; // eslint-disable-line @typescript-eslint/unbound-method -- captured to patch and restore the prototype method
    XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...args: any[]) {
      return (open as any).call(
        this,
        method,
        String(url).startsWith("sori-pdf:") ? "/reader-fixture.pdf" : url,
        ...args,
      );
    };
    (window as any).sori = {
      onEvent: () => () => {},
      // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
      invoke: async (_channel: string, command: string) => ({
        ok: true,
        error: "",
        data:
          command === "document:read"
            ? { content: "", pdfPath: "sample.pdf", position: 0 }
            : command === "library:state"
              ? {
                  documents: [{ id: 1, title: "PDF sample" }],
                  videos: [],
                  vocabulary: [],
                  youtubeHistory: [],
                  error: "",
                }
              : null,
      }),
    };
  });
  await page.setViewportSize({ width: 1908, height: 1030 });
  await page.goto("/#/reader?id=1");
  const canvas = page.getByTestId("pdf-container").locator("canvas").first();
  await expect(canvas).toBeVisible();
  const word = page.locator(".textLayer span").filter({ hasText: /\S/ }).first();
  await expect(word).toBeVisible();
  const fontSize = await word.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  expect(fontSize).toBeCloseTo((20 * (await canvas.boundingBox())!.width) / 612, 1);
  await word.hover();
  const underline = page.locator(".pdf-word-hover:not(.pdf-word-selected)");
  await expect(underline).toBeHidden();
  await word.click();
  await expect(page.getByTestId("analysis-panel")).toHaveCount(0);
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 1 / 3");
  await page.getByRole("button", { name: "Next page", exact: true }).click();
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 2 / 3");
  const paper = page.getByTestId("pdf-container").locator("[data-page]");
  const paperBox = (await paper.boundingBox())!;
  await paper.click({ position: { x: paperBox.width / 2, y: paperBox.height / 2 } });
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 2 / 3");
  await paper.click({ position: { x: paperBox.width - 10, y: paperBox.height / 2 } });
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 3 / 3");
  await paper.click({ position: { x: 10, y: paperBox.height / 2 } });
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 2 / 3");

  const box = (await canvas.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(1030);
  const appZoom = await page.evaluate(() => document.documentElement.style.zoom);
  await page.keyboard.press("Control+Shift+Equal");
  await expect(page.getByRole("button", { name: "Reset PDF zoom" })).toHaveText("110%");
  expect(await page.evaluate(() => document.documentElement.style.zoom)).toBe(appZoom);
  await page.keyboard.down("Control");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -100);
  await page.keyboard.up("Control");
  await expect(page.getByRole("button", { name: "Reset PDF zoom" })).toHaveText("120%");
  expect(await page.evaluate(() => document.documentElement.style.zoom)).toBe(appZoom);
  await page.keyboard.press("Control+Shift+Digit0");
  await expect(page.getByRole("button", { name: "Reset PDF zoom" })).toHaveText("100%");
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Reset PDF zoom" })).toHaveText("110%");
  await page.getByRole("button", { name: "Reset PDF zoom" }).click();
  await page.screenshot({ path: "test-results/reader-baseline/book.png" });
  await page.getByRole("button", { name: "Scroll", exact: true }).click();
  await expect(page.getByRole("button", { name: "Book", exact: true })).toBeVisible();
  await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(920);
  await page.screenshot({ path: "test-results/reader-baseline/scroll.png" });
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(async () => (await canvas.boundingBox())?.width ?? 1000).toBeLessThan(700);
  await page.getByRole("button", { name: "Book", exact: true }).click();
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 2 / 3");
  await expect(page.getByTestId("pdf-error")).toHaveCount(0);
  await page.getByTestId("nav-library").click();
  await expect(page.getByTestId("import-text")).toBeVisible();
  await page.keyboard.press("Control+Shift+Equal");
  expect(await page.evaluate(() => document.documentElement.style.zoom)).not.toBe(appZoom);
});

test("long PDFs retain only nearby canvases while restoring distant pages", async ({ page }) => {
  await page.route("**/long.pdf", (route) =>
    route.fulfill({ contentType: "application/pdf", body: pdfFixture(60) }),
  );
  await page.addInitScript(() => {
    const open = XMLHttpRequest.prototype.open; // eslint-disable-line @typescript-eslint/unbound-method -- captured to patch and restore the prototype method
    XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...args: any[]) {
      return (open as any).call(
        this,
        method,
        String(url).startsWith("sori-pdf:") ? "/long.pdf" : url,
        ...args,
      );
    };
    (window as any).sori = {
      onEvent: () => () => {},
      // eslint-disable-next-line @typescript-eslint/require-await -- mirrors the async bridge contract
      invoke: async (_channel: string, command: string) => ({
        ok: true,
        error: "",
        data:
          command === "document:read"
            ? { content: "", pdfPath: "long.pdf", position: 0.5 }
            : command === "library:state"
              ? {
                  documents: [{ id: 1, title: "Long PDF" }],
                  videos: [],
                  vocabulary: [],
                  youtubeHistory: [],
                }
              : null,
      }),
    };
  });
  await page.goto("/#/reader?id=1");
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 31 / 60");
  await page.getByRole("button", { name: "Scroll", exact: true }).click();
  const container = page.getByTestId("pdf-container");
  await expect(container.locator('[data-page="31"] canvas')).toBeVisible();
  await expect.poll(() => container.locator("canvas").count()).toBeLessThanOrEqual(7);
  await expect(container.locator('[data-page="1"] canvas')).toHaveCount(0);
  await container.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });
  await expect(container.locator('[data-page="60"] canvas')).toBeVisible();
  await expect(container.locator('[data-page="31"] canvas')).toHaveCount(0);
  await expect.poll(() => container.locator("canvas").count()).toBeLessThanOrEqual(7);
  await page.getByRole("button", { name: "Book", exact: true }).click();
  await expect(page.getByTestId("pdf-page")).toHaveText("Page 60 / 60");
  await expect(container.locator("canvas")).toHaveCount(1);
  await expect(page.getByTestId("pdf-error")).toHaveCount(0);
});
