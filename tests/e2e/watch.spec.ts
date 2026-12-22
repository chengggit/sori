import { expect, test, type Page } from "./fixtures";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const chooseTrack = async (page: Page, label: string, option: string) => {
  await page.getByRole("combobox", { name: label, exact: true }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
};
const require = createRequire(import.meta.url);
const videoDirectory = mkdtempSync(join(tmpdir(), "sori-watch-browser-"));
let media: Buffer;
try {
  const target = join(videoDirectory, "sample.webm");
  execFileSync(require("ffmpeg-static"), [
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=0x284c52:s=640x360:r=5:d=30",
    "-c:v",
    "libvpx-vp9",
    "-g",
    "5",
    target,
  ]);
  media = readFileSync(target);
} finally {
  rmSync(videoDirectory, { recursive: true, force: true });
}
async function seed(page: Page, youtube = false) {
  await page.route("**/watch-fixture.webm", (route) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "");
    const start = Number(range?.[1] ?? 0),
      end = Math.min(Number(range?.[2] || media.length - 1), media.length - 1);
    return route.fulfill({
      status: range ? 206 : 200,
      headers: {
        "Content-Type": "video/webm",
        "Accept-Ranges": "bytes",
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${media.length}` } : {}),
      },
      body: media.subarray(start, end + 1),
    });
  });
  await page.route("https://www.youtube.com/embed/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>YouTube fixture</p>" }),
  );
  await page.addInitScript(() => {
    (window as any).watchCalls = [];
    let saved: any = null,
      text: any = {};
    const cues = Array.from({ length: 24 }, (_, i) => ({
      start: i,
      end: i + 1,
      text: "학교에 갔어요.",
    }));
    const vtt = (body = "학교에 갔어요.") =>
      "WEBVTT\n\n" +
      cues
        .map(
          (c, i) =>
            `00:00:${String(i).padStart(2, "0")}.000 --> 00:00:${String(i + 1).padStart(2, "0")}.000\n${body}`,
        )
        .join("\n\n");
    const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    (window as any).sori = {
      onEvent: (_channel: string, listener: any) => {
        const listeners: any[] = ((window as any).watchListeners ??= []);
        listeners.push(listener);
        (window as any).watchEvent = (payload: any) => listeners.forEach((entry) => entry(payload));
        return () => {
          const index = listeners.indexOf(listener);
          if (index >= 0) listeners.splice(index, 1);
        };
      },
      invoke: async (channel: string, command: any, payload: any) => {
        const native = channel !== "core:invoke";
        const name = native ? channel : command;
        const dataIn = native ? command : payload;
        (window as any).watchCalls.push({ name, channel, payload: dataIn });
        let data: any = null;
        if (name === "youtube:embedSettings") data = (window as any).watchEmbedSettings ?? false;
        if (name === "video:read")
          data = { path: `/movie-${dataIn.id}.webm`, seconds: 2, sidecar: null };
        if (name === "video:expose" && (window as any).slowExposure)
          await new Promise((resolve) => setTimeout(resolve, 300));
        if (name === "video:expose")
          data = {
            id: command,
            url: location.origin + "/watch-fixture.webm",
            name: command.includes("movie-3") ? "Third.webm" : "Take Charge of My Heart S01E03.webm",
          };
        if (name === "video:probe" && String(command).includes("movie-2")) await delay(350);
        if (name === "video:probe")
          data = {
            tracks: [
              { index: 1, language: "kor", label: "Korean" },
              { index: 2, language: "eng", label: "English" },
              { index: 3, language: "kor", label: "Alternative" },
            ],
          };
        if (name === "video:track") {
          if (payload === 3) await delay(250);
          data = vtt(
            payload === 2
              ? "We went to school."
              : payload === 3
                ? "대안 자막입니다."
                : "학교에 갔어요.",
          );
        }
        if (name === "video:attach")
          data = { path: "/captions.srt", name: "captions.srt", text: vtt() };
        if (name === "dialog:openTranscript") {
          if ((window as any).cancelPicker) return null;
          data = "/transcript.txt";
        }
        if (name === "video:readTranscript") data = text;
        if (name === "video:saveTranscript") {
          text = { title: "transcript.txt", content: "학교에 갔어요.\n\n".repeat(100), position: 0 };
          data = text;
        }
        if (name === "video:removeTranscript") text = {};
        if (name === "analyzeText")
          data = [
            {
              form: "학교",
              tag: "NNG",
              start: 0,
              end: 2,
              surface: "학교",
              wordIndex: 0,
              sentenceIndex: 0,
            },
            {
              form: "에",
              tag: "JKB",
              start: 2,
              end: 3,
              surface: "에",
              wordIndex: 0,
              sentenceIndex: 0,
            },
            {
              form: "가",
              tag: "VV",
              start: 4,
              end: 5,
              surface: "갔",
              wordIndex: 1,
              sentenceIndex: 0,
            },
            {
              form: "았",
              tag: "EP",
              start: 5,
              end: 6,
              surface: "어",
              wordIndex: 1,
              sentenceIndex: 0,
            },
            {
              form: "어요",
              tag: "EF",
              start: 6,
              end: 7,
              surface: "요",
              wordIndex: 1,
              sentenceIndex: 0,
            },
          ];
        if (name === "vocabulary:lexicon") data = (window as any).watchLexicon ?? null;
        if (name === "dictionary:settings") data = { provider: "wiktionary" };
        if (name === "dictionary:lookup")
          data = [
            {
              term: "학교",
              text: "school",
              partOfSpeech: "noun",
              sourceUrl: "https://en.wiktionary.org/wiki/학교",
            },
          ];
        if (name === "vocabulary:find") data = saved;
        if (name === "vocabulary:save") {
          saved = { id: 1, ...dataIn.input };
          data = saved;
        }
        if (name === "library:state") {
          if ((window as any).libraryStateFails)
            return { ok: false, data: null, error: "Could not read the library." };
          data = {
            documents: [],
            videos: [],
            vocabulary: [],
            error: "",
            youtubeHistory: [{ youtubeId: "dQw4w9WgXcQ", seconds: 2, title: "YouTube sample" }],
          };
        }
        if (name === "youtube:metadata") data = { title: "YouTube sample", channel: "Korean" };
        if (name === "captions:tracks" && (window as any).captionListFails)
          throw new Error("Caption list unavailable");
        if (name === "captions:tracks")
          data = {
            tracks: [
              { id: "ko:manual", language: "ko", label: "Korean", generated: false },
              { id: "en:manual", language: "en", label: "English", generated: false },
              { id: "ja:auto", language: "ja", label: "Japanese (auto generated)", generated: true },
            ],
          };
        if (name === "youtube:transcript" || name === "captions:fetch")
          data = {
            cues:
              dataIn?.language === "en"
                ? cues.map((c) => ({ ...c, text: "We went to school." }))
                : cues,
            language: dataIn?.language ?? "ko",
          };
        if (name === "youtube:transcript") {
          const cached = sessionStorage.getItem("watch-fixture-captions");
          if (cached) data = JSON.parse(cached);
          if ((window as any).noCachedCaptions) data = {};
        }
        if (name === "youtube:cacheTranscript")
          sessionStorage.setItem("watch-fixture-captions", JSON.stringify(dataIn.input));
        return native ? data : { ok: true, data, error: "" };
      },
    };
    (window as any).YT = {
      Player: class {
        timer: any;
        time = 2;
        constructor(_frame: any, options: any) {
          setTimeout(() => options.events.onReady({ target: this }), 0);
          (this as any).options = options;
        }
        getCurrentTime() {
          return this.time;
        }
        getDuration() {
          return 30;
        }
        seekTo(value: number) {
          this.time = value;
        }
        playVideo() {
          (this as any).options.events.onStateChange({ data: 1, target: this });
        }
        pauseVideo() {
          (this as any).options.events.onStateChange({ data: 2, target: this });
        }
        destroy() {}
      },
    };
  });
  await page.setViewportSize({ width: 1908, height: 1030 });
  await page.goto(youtube ? "/#/watch?v=dQw4w9WgXcQ" : "/#/watch?id=1");
  if (!youtube) await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  await expect(page.getByTestId("transcript")).toBeVisible();
}

test("Watch column, overlay controls, tracks, captions, seek and progress", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("watch-title")).toHaveText("Take Charge of My Heart S01E03");
  const stage = (await page.getByTestId("watch-stage").boundingBox())!;
  const transcript = (await page.getByTestId("transcript").boundingBox())!;
  expect(transcript.y).toBeGreaterThan(stage.y + stage.height);
  await expect(page.getByTestId("primary-caption")).toContainText("학교");
  await expect(page.getByTestId("secondary-caption")).toHaveText("We went to school.");
  await page.getByRole("button", { name: "Subtitle and audio settings" }).click();
  await chooseTrack(page, "Primary subtitle track", "Off");
  await expect(page.getByTestId("primary-caption")).toHaveCount(0);
  await chooseTrack(page, "Primary subtitle track", "1 · Korean");
  await expect(page.getByTestId("primary-caption")).toBeVisible();
  await page.getByLabel("Show subtitles").uncheck();
  await expect(page.getByTestId("primary-caption")).toHaveCount(0);
  await page.getByLabel("Show subtitles").check();
  await page.keyboard.press("Escape");
  await page.getByTestId("cue-8").click();
  await expect
    .poll(() => page.getByTestId("video").evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(8, 0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).watchCalls.some(
          (c: any) => c.name === "video:saveProgress" && c.payload.seconds >= 8,
        ),
      ),
    )
    .toBe(true);
});

test("switching local subtitle tracks refreshes tokenized text", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("primary-caption")).toContainText("학교에");
  await page.getByRole("button", { name: "Subtitle and audio settings" }).click();
  await chooseTrack(page, "Primary subtitle track", "3 · Alternative");
  await expect(page.getByTestId("primary-caption")).toContainText("대안 자막입니다.");
  await expect(page.getByTestId("primary-caption")).not.toContainText("학교에");
  await expect(page.getByTestId("transcript")).toContainText("대안 자막입니다.");
  await expect(page.getByTestId("transcript")).not.toContainText("학교에");
});

test("captions and transcripts color saved and known words for the dark overlay", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).watchLexicon = [
      { word: "학교", normalizedForm: null, status: "learning" },
      { word: "갔어요", normalizedForm: "가다", status: "known" },
    ];
  });
  await seed(page);
  const caption = page.getByTestId("primary-caption");
  const learning = caption.getByRole("button", { name: "Analyze 학교에" });
  const known = caption.getByRole("button", { name: "Analyze 갔어요" });
  await expect(learning).toHaveAttribute("data-highlight", "learning");
  await expect(known).toHaveAttribute("data-highlight", "known");
  const tokenColor = (name: string) =>
    page.evaluate((variable) => {
      const probe = document.createElement("span");
      probe.style.color = `var(${variable})`;
      document.body.append(probe);
      const color = getComputedStyle(probe).color;
      probe.remove();
      return color;
    }, name);
  expect(await learning.evaluate((el) => getComputedStyle(el).color)).toBe(
    await tokenColor("--highlight-saved-on-dark"),
  );
  expect(await known.evaluate((el) => getComputedStyle(el).color)).toBe(
    await tokenColor("--highlight-known-on-dark"),
  );
  const transcript = page.getByTestId("transcript");
  await expect(transcript.getByRole("button", { name: "Analyze 학교에" }).first()).toHaveAttribute(
    "data-highlight",
    "learning",
  );
  await expect(transcript.getByRole("button", { name: "Analyze 갔어요" }).first()).toHaveAttribute(
    "data-highlight",
    "known",
  );
});

test("caption lookup pauses and resumes playback; full sidebar saves video context", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.getByTestId("primary-caption").getByRole("button", { name: "Analyze 학교에" }).click();
  await expect(page.getByTestId("caption-definition")).toContainText("school");
  const selectedWord = page
    .getByTestId("primary-caption")
    .getByRole("button", { name: "Analyze 학교에" });
  await page.getByTestId("caption-definition").hover();
  await expect(selectedWord).toHaveAttribute("aria-pressed", "true");
  await expect(selectedWord).toHaveCSS("text-decoration-style", "dotted");
  await expect(selectedWord).toHaveCSS("color", "rgb(253, 230, 138)");
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Close subtitle definition" }).click();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.getByTestId("primary-caption").getByRole("button", { name: "Analyze 학교에" }).click();
  await page.getByRole("button", { name: "Open full analysis" }).click();
  await expect(page.getByTestId("watch-analysis")).toBeVisible();
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page
    .getByTestId("save-word-editor")
    .getByRole("button", { name: "Save word", exact: true })
    .click();
  await expect(page.getByTestId("save-word-editor")).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as any).watchCalls.find((c: any) => c.name === "vocabulary:save").payload,
    ),
  ).toMatchObject({ kind: "local", id: 1, input: { context: "학교에 갔어요." } });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("watch-analysis")).toHaveCount(0);
});

test("attached subtitles persist; superseded subtitle extraction cannot restore an off track", async ({
  page,
}) => {
  await seed(page);
  await page.getByRole("button", { name: "Subtitle and audio settings" }).click();
  await chooseTrack(page, "Primary subtitle track", "3 · Alternative");
  await chooseTrack(page, "Primary subtitle track", "Off");
  await page.waitForTimeout(350);
  await expect(page.getByTestId("primary-caption")).toHaveCount(0);
  await page.getByTestId("attach-subtitles").click();
  await expect(page.getByRole("combobox", { name: "Primary subtitle track" })).toHaveText(
    "captions.srt",
  );
  expect(
    await page.evaluate(() =>
      (window as any).watchCalls.some(
        (c: any) => c.name === "video:saveSubtitles" && c.payload.path === "/captions.srt",
      ),
    ),
  ).toBe(true);
});

test("text transcript import, display toggle, replacement and removal", async ({ page }) => {
  await seed(page);
  await page.getByRole("button", { name: "Add transcript", exact: true }).click();
  await expect(page.getByTestId("text-transcript")).toContainText("학교에 갔어요.");
  await page.getByRole("button", { name: "Show subtitles", exact: true }).click();
  await expect(page.getByTestId("transcript")).toBeVisible();
  await page.getByRole("button", { name: "Show text", exact: true }).click();
  await page.getByRole("button", { name: "Transcript options" }).click();
  await page.getByRole("button", { name: "Replace transcript (.txt)" }).click();
  await expect(page.getByTestId("text-transcript")).toBeVisible();
  await page.getByRole("button", { name: "Transcript options" }).click();
  await page.getByRole("button", { name: "Remove transcript", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add transcript", exact: true })).toBeVisible();
});

test("manual transcript scrolling pauses follow, resumes and fullscreen preserves lookup access", async ({
  page,
}) => {
  await seed(page);
  await page.getByTestId("transcript").hover();
  await page.mouse.wheel(0, 200);
  await expect(page.getByTestId("resume-follow")).toBeVisible();
  await page.getByTestId("resume-follow").click();
  await expect(page.getByTestId("resume-follow")).toHaveCount(0);
  await expect
    .poll(() =>
      page.getByTestId("transcript").evaluate((el) => {
        const active = el.querySelector<HTMLElement>(".cue.active");
        return Math.abs(el.scrollTop - (active?.offsetTop ?? 0));
      }),
    )
    .toBeLessThan(2);
  const row = page.getByTestId("transcript").locator('[data-row="5"]');
  await row.click({ position: { x: 300, y: 40 } });
  await expect(page.getByTestId("watch-clock")).toContainText("0:05");
  await expect(row).toHaveClass(/active/);
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exit fullscreen", exact: true })).toBeVisible();
  await page.getByTestId("primary-caption").getByRole("button", { name: "Analyze 학교에" }).click();
  await page.getByRole("button", { name: "Open full analysis" }).click();
  await expect(page.getByTestId("watch-analysis")).toBeVisible();
  expect(
    await page
      .getByTestId("watch-analysis")
      .evaluate((el) => !!document.fullscreenElement?.contains(el)),
  ).toBe(true);
  await page.getByRole("button", { name: "Close analysis", exact: true }).click();
  await page.getByRole("button", { name: "Exit fullscreen", exact: true }).click();
});

test("YouTube destination shares transcript and saves source-specific words", async ({ page }) => {
  await seed(page, true);
  await expect(page.getByTestId("youtube-player")).toBeVisible();
  await page.getByTestId("transcript").getByRole("button", { name: "Analyze 학교에" }).first().click();
  await page.getByRole("button", { name: "Save word", exact: true }).click();
  await page
    .getByTestId("save-word-editor")
    .getByRole("button", { name: "Save word", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).watchCalls.find((c: any) => c.name === "vocabulary:save")?.payload,
      ),
    )
    .toMatchObject({ kind: "youtube", id: "dQw4w9WgXcQ", title: "YouTube sample" });
});

test("YouTube watch reports a saved-position failure without blocking playback", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).libraryStateFails = true;
  });
  await seed(page, true);
  await page.goto("/#/watch?v=dQw4w9WgXcQ");
  await expect(page.getByTestId("watch-error")).toContainText("Could not read the library.");
  await expect(page.getByTestId("youtube-player")).toBeVisible();
});

test("YouTube lists captions, defaults to Korean and lazily fetches selected languages", async ({
  page,
}) => {
  await seed(page, true);
  await expect(page.getByTestId("primary-caption")).toContainText("학교에");
  await expect(page.getByTestId("secondary-caption")).toHaveCount(0);
  const requests = () =>
    page.evaluate(() => (window as any).watchCalls.filter((c: any) => c.name === "captions:fetch"));
  expect(await requests()).toHaveLength(0);
  await page.getByRole("button", { name: "Subtitle settings", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Primary subtitle track", exact: true }),
  ).toContainText("Korean");
  await chooseTrack(page, "Secondary subtitle track", "English");
  await expect(page.getByTestId("secondary-caption")).toContainText("We went to school.");
  expect(await requests()).toMatchObject([{ payload: { language: "en", generated: false } }]);
  await chooseTrack(page, "Secondary subtitle track", "Off");
  await expect(page.getByTestId("secondary-caption")).toHaveCount(0);
  await chooseTrack(page, "Secondary subtitle track", "English");
  await expect(page.getByTestId("secondary-caption")).toBeVisible();
  expect(await requests()).toHaveLength(1);
  await chooseTrack(page, "Secondary subtitle track", "Japanese (auto generated)");
  expect(await requests()).toHaveLength(2);
});

test("YouTube captions hide while the embedded settings sheet is open", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).watchEmbedSettings = true;
  });
  await seed(page, true);
  await page.goto("/#/watch?v=dQw4w9WgXcQ");
  await expect(page.getByTestId("primary-caption")).toBeAttached();
  await expect(page.getByTestId("subtitle-overlay")).toHaveCSS("opacity", "0");
  // Detection must use its own IPC channel; the core bridge has no such command.
  const routed = await page.evaluate(() =>
    (window as any).watchCalls.filter((call: any) => call.name === "youtube:embedSettings"),
  );
  expect(routed.length).toBeGreaterThan(0);
  expect(routed.every((call: any) => call.channel === "youtube:embedSettings")).toBe(true);
});

test("another primary caption language preserves saved Korean captions when reopened offline", async ({
  page,
}) => {
  await seed(page, true);
  const savedLanguage = () =>
    page.evaluate(
      () => JSON.parse(sessionStorage.getItem("watch-fixture-captions") ?? "null")?.language,
    );
  await expect.poll(savedLanguage).toBe("ko");
  await page.getByRole("button", { name: "Subtitle settings", exact: true }).click();
  await chooseTrack(page, "Primary subtitle track", "English");
  await expect(page.getByTestId("primary-caption")).toContainText("We went to school.");
  await expect.poll(savedLanguage).toBe("ko");

  await page.addInitScript(() => {
    (window as any).captionListFails = true;
  });
  await page.reload();
  await expect(page.getByTestId("primary-caption")).toContainText("학교에");
  await page.getByRole("button", { name: "Subtitle settings", exact: true }).click();
  await expect(page.getByTestId("track-menu")).toContainText("Caption list unavailable");
  await expect(
    page.getByRole("combobox", { name: "Primary subtitle track", exact: true }),
  ).toContainText("Korean (saved)");
  expect(
    await page.evaluate(() =>
      (window as any).watchCalls.filter((call: any) => call.name === "captions:fetch"),
    ),
  ).toHaveLength(0);
});

test("YouTube fetches Korean by default when there is no saved transcript", async ({ page }) => {
  await page.addInitScript(() => {
    (window as any).noCachedCaptions = true;
  });
  await seed(page, true);
  await expect(page.getByTestId("primary-caption")).toContainText("학교에");
  const calls = await page.evaluate(() => (window as any).watchCalls);
  expect(calls.filter((c: any) => c.name === "captions:fetch")).toMatchObject([
    { payload: { language: "ko", generated: false } },
  ]);
  expect(calls.find((c: any) => c.name === "youtube:cacheTranscript").payload.input.language).toBe(
    "ko",
  );
  await expect(page.getByTestId("secondary-caption")).toHaveCount(0);
});

test("YouTube preserves saved Korean captions when listing fails and offers retry", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as any).captionListFails = true;
  });
  await seed(page, true);
  await expect(page.getByTestId("primary-caption")).toContainText("학교에");
  await page.getByRole("button", { name: "Subtitle settings", exact: true }).click();
  await expect(page.getByTestId("track-menu")).toContainText("Caption list unavailable");
  await page.evaluate(() => {
    (window as any).captionListFails = false;
  });
  await page.getByRole("button", { name: "Retry caption list" }).click();
  await chooseTrack(page, "Secondary subtitle track", "English");
  await expect(page.getByTestId("secondary-caption")).toContainText("We went to school.");
});

test("YouTube overlay fades, wakes on embedded pointer activity and stays in fullscreen", async ({
  page,
}) => {
  await seed(page, true);
  const overlay = page.locator(".youtube-caption-controls");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space");
  await expect(overlay).toHaveCSS("opacity", "0", { timeout: 5000 });
  const embedCalls = () =>
    page.evaluate(
      () =>
        (window as any).watchCalls.filter((call: any) => call.name === "youtube:embedSettings").length,
    );
  await page.waitForTimeout(600);
  const settled = await embedCalls();
  await page.waitForTimeout(1000);
  expect(await embedCalls()).toBe(settled);
  await page.evaluate(() => {
    const box = document.querySelector('[data-testid="watch-stage"]')!.getBoundingClientRect();
    (window as any).watchEvent({
      name: "player-pointer-activity",
      data: { x: box.x + 20, y: box.y + 20 },
    });
  });
  await expect(overlay).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Fullscreen", exact: true }).click();
  await expect(page.getByRole("button", { name: "Exit fullscreen", exact: true })).toBeVisible();
  expect(await overlay.evaluate((el) => !!document.fullscreenElement?.contains(el))).toBe(true);
  await page.getByRole("button", { name: "Subtitle settings", exact: true }).click();
  await expect(page.getByTestId("track-menu")).toBeVisible();
  expect(
    await page.getByTestId("track-menu").evaluate((el) => !!document.fullscreenElement?.contains(el)),
  ).toBe(true);
  await chooseTrack(page, "Secondary subtitle track", "English");
  await expect(page.getByTestId("secondary-caption")).toContainText("We went to school.");
});

test("Watch visual baselines in light, dark and narrow windows", async ({ page }) => {
  await seed(page);
  await page.screenshot({ path: "test-results/watch-baseline/light.png", animations: "disabled" });
  await page.getByRole("button", { name: "Subtitle and audio settings" }).click();
  await page.screenshot({ path: "test-results/watch-baseline/cc.png", animations: "disabled" });
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    document.documentElement.classList.add("dark");
  });
  await page.screenshot({ path: "test-results/watch-baseline/dark.png", animations: "disabled" });
  await page.setViewportSize({ width: 800, height: 800 });
  await page.screenshot({ path: "test-results/watch-baseline/narrow.png", animations: "disabled" });
});

test("Watch shortcuts, mute, and leaving a video preserve progress without stale track replies", async ({
  page,
}) => {
  await seed(page);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
  await page.getByRole("button", { name: "Mute", exact: true }).click();
  expect(await page.getByTestId("video").evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => page.getByTestId("video").evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeCloseTo(7, 0);
  await page.keyboard.press("c");
  await expect(page.getByTestId("primary-caption")).toHaveCount(0);
  await page.keyboard.press("c");
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  await page.keyboard.press("Space");
  await page.evaluate(() => {
    location.hash = "/watch?id=2";
  });
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as any).watchCalls.some(
          (c: any) => c.name === "video:probe" && String(c.payload).includes("movie-2"),
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    location.hash = "/watch?id=3";
  });
  await expect(page.getByTestId("watch-title")).toHaveText("Third");
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() =>
      (window as any).watchCalls.some(
        (c: any) => c.name === "video:track" && String(c.payload).includes("movie-2"),
      ),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(() =>
      (window as any).watchCalls.some(
        (c: any) => c.name === "video:saveProgress" && c.payload.id === 1 && c.payload.seconds >= 7,
      ),
    ),
  ).toBe(true);
});

test("leaving Watch releases its video, including an exposure that resolves after navigation", async ({
  page,
}) => {
  await seed(page);
  const released = () =>
    page.evaluate(() =>
      (window as any).watchCalls.filter((call: any) => call.name === "video:release"),
    );
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect.poll(released).toHaveLength(1);
  await page.evaluate(() => {
    (window as any).slowExposure = true;
    location.hash = "/watch?id=2";
  });
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).watchCalls.filter((call: any) => call.name === "video:expose").length,
      ),
    )
    .toBe(2);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect.poll(released).toHaveLength(2);
});
