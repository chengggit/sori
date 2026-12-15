import { expect, test, type Page } from "./fixtures";

const NOW = 1800000000;

async function seed(page: Page, mode: "normal" | "empty" | "error" = "normal") {
  await page.addInitScript(
    ({ mode, now }) => {
      const host = window as any;
      host.reviewFail = mode === "error";
      host.reviewGradeFail = false;
      host.reviewCalls = [];
      host.reviewStates = new Map();
      host.reviewSnapshot = null;
      host.reviewEntries = [
        {
          id: 1,
          word: "개발했다고",
          normalizedForm: "개발하다",
          documentId: null,
          sourceTitle: "KAIST",
          context: "새로운 기술을 개발했다고 밝혔다.",
          createdAt: 1795800000,
          definition: {
            term: "개발하다",
            partOfSpeech: "verb",
            hanja: "開發하다",
            text: "develop; exploit",
            sourceUrl: "https://krdict.korean.go.kr/eng",
            note: null,
          },
          tags: [],
        },
        {
          id: 2,
          word: "아름다운",
          normalizedForm: "아름답다",
          documentId: null,
          sourceTitle: "Korean conversation",
          context: "아름다운 세상이네요.",
          createdAt: 1795800010,
          definition: {
            term: "아름답다",
            partOfSpeech: "adjective",
            hanja: null,
            text: "beautiful",
            sourceUrl: "",
            note: null,
          },
          tags: [],
        },
        {
          id: 3,
          word: "학교",
          normalizedForm: null,
          documentId: null,
          sourceTitle: "한국 생활",
          context: "학교에 갔어요.",
          createdAt: 1795800020,
          definition: null,
          tags: ["nouns"],
        },
      ];
      let listeners: ((payload: any) => void)[] = [];
      host.emitLibraryChange = () => listeners.forEach((fn) => fn({ name: "library-changed" }));
      const summary = () => {
        const dueReviews = [...host.reviewStates.values()].filter(
          (state: any) => state.dueAt !== null && state.dueAt <= now,
        ).length;
        const newWords = host.reviewEntries.filter(
          (entry: any) => !host.reviewStates.has(entry.id),
        ).length;
        return { due: dueReviews + Math.min(newWords, 10), dueReviews, newWords };
      };
      const session = () =>
        host.reviewEntries.filter((entry: any) => {
          const state = host.reviewStates.get(entry.id);
          return !state || (state.dueAt !== null && state.dueAt <= now);
        });
      host.sori = {
        onEvent: (_name: string, fn: (payload: any) => void) => {
          listeners.push(fn);
          return () => (listeners = listeners.filter((x) => x !== fn));
        },
        invoke: async (channel: string, command: any, payload: any) => {
          await Promise.resolve();
          const name = channel === "core:invoke" ? command : channel;
          const input = channel === "core:invoke" ? payload : command;
          host.reviewCalls.push({ name, input });
          if (name === "review:summary") return { ok: true, data: summary(), error: "" };
          if (name === "review:session") {
            if (host.reviewFail)
              return { ok: false, data: null, error: "Could not load review cards." };
            return {
              ok: true,
              data: mode === "empty" ? [] : structuredClone(session()),
              error: "",
            };
          }
          if (name === "review:grade") {
            if (host.reviewGradeFail) return { ok: false, data: null, error: "Could not save grade." };
            const id = input.id as number;
            host.reviewSnapshot = {
              vocabularyId: id,
              previous: host.reviewStates.get(id) ?? null,
            };
            const interval = input.grade === "again" ? 600 : input.grade === "easy" ? 345600 : 86400;
            const state = {
              vocabularyId: id,
              ease: 2.5,
              intervalSeconds: interval,
              repetitions: input.grade === "again" ? 0 : 1,
              lapses: input.grade === "again" ? 1 : 0,
              dueAt: now + interval,
              lastReviewedAt: now,
              reviewCount: (host.reviewSnapshot.previous?.reviewCount ?? 0) + 1,
            };
            host.reviewStates.set(id, state);
            host.emitLibraryChange();
            return { ok: true, data: state, error: "" };
          }
          if (name === "review:undo") {
            const snapshot = host.reviewSnapshot;
            host.reviewSnapshot = null;
            if (!snapshot) return { ok: true, data: null, error: "" };
            if (snapshot.previous) host.reviewStates.set(snapshot.vocabularyId, snapshot.previous);
            else host.reviewStates.delete(snapshot.vocabularyId);
            host.emitLibraryChange();
            return { ok: true, data: snapshot.vocabularyId, error: "" };
          }
          if (name === "library:state")
            return {
              ok: true,
              data: { documents: [], videos: [], youtubeHistory: [], vocabulary: [], error: "" },
              error: "",
            };
          return { ok: true, data: null, error: "" };
        },
      };
    },
    { mode, now: NOW },
  );
  await page.goto("/#/review");
}

test("Review grades keyboard-first across modes, requeues Again, and undoes the last grade", async ({
  page,
}) => {
  await seed(page);
  const prompt = page.getByTestId("review-prompt");
  await expect(prompt).toHaveText("개발하다");
  await expect(page.getByTestId("review-prompt-detail")).toContainText("Verb");
  await expect(page.getByTestId("nav-review-due")).toHaveText("3");

  // Space reveals; Digit2 grades Good and advances to meaning → word.
  await page.keyboard.press(" ");
  await expect(page.getByTestId("review-answer")).toContainText("develop; exploit");
  await expect(page.getByTestId("review-answer")).toContainText("새로운 기술을 개발했다고 밝혔다.");
  await page.keyboard.press("2");
  await expect(prompt).toHaveText("beautiful");
  await page.keyboard.press(" ");
  await expect(page.getByTestId("review-answer")).toContainText("아름답다");
  await page.getByTestId("review-again").click();

  // Again requeues the card at the end; next is the cloze card.
  await expect(prompt).toContainText("_____");
  await expect(page.getByTestId("review-progress")).toContainText("Card 3 of 4");

  // Undo returns to the Again card, unrevealed, with no saved state.
  await page.keyboard.press("u");
  await expect(prompt).toHaveText("beautiful");
  await expect(page.getByTestId("review-reveal")).toBeVisible();
  expect(await page.evaluate(() => (window as any).reviewStates.has(2))).toBe(false);

  await page.keyboard.press(" ");
  await page.keyboard.press("3");
  await expect(prompt).toContainText("_____에 갔어요.");
  await page.keyboard.press(" ");
  await expect(page.getByTestId("review-answer")).toContainText("학교에 갔어요.");
  await page.keyboard.press("2");

  // Undo removed the requeued duplicate, so grading the cloze ends the session.
  await expect(page.getByTestId("review-complete")).toContainText("Session complete");
  await expect(page.getByTestId("review-complete")).toContainText("3 reviewed this session.");
  await expect(page.getByTestId("nav-review-due")).toHaveCount(0);
  const grades = await page.evaluate(() =>
    (window as any).reviewCalls
      .filter((call: any) => call.name === "review:grade")
      .map((call: any) => [call.input.id, call.input.grade]),
  );
  expect(grades).toEqual([
    [1, "good"],
    [2, "again"],
    [2, "easy"],
    [3, "good"],
  ]);
});

test("Review empty state links back to vocabulary", async ({ page }) => {
  await seed(page, "empty");
  await expect(page.getByTestId("review-empty")).toContainText("Nothing due");
  await expect(page.getByTestId("review-empty-vocabulary")).toHaveAttribute("href", "#/vocabulary");
});

test("Review load errors have a working retry", async ({ page }) => {
  await seed(page, "error");
  await expect(page.getByRole("alert")).toContainText("Could not load review cards.");
  await page.evaluate(() => {
    (window as any).reviewFail = false;
  });
  await page.getByTestId("review-retry").click();
  await expect(page.getByTestId("review-prompt")).toHaveText("개발하다");
});
