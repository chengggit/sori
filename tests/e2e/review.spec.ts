import { expect, test, type Page } from "./fixtures";

const NOW = 1800000000;

type SeedMode = "normal" | "empty" | "mixed" | "error" | "decomposed";

async function seed(page: Page, mode: SeedMode = "normal") {
  await page.addInitScript(
    ({ mode, now }) => {
      const host = window as any;
      host.reviewOverviewFail = mode === "error";
      host.reviewFail = false;
      host.reviewGradeFail = false;
      host.reviewCalls = [];
      host.reviewStates = new Map();
      host.reviewSnapshot = null;
      host.reviewEntries =
        mode === "empty"
          ? []
          : [
              {
                id: 1,
                word: "개발했다고",
                normalizedForm: "개발하다",
                documentId: 1,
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
                documentId: 2,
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
                documentId: 3,
                sourceTitle: "한국 생활",
                context: "학교에 갔어요.",
                createdAt: 1795800020,
                definition: null,
                tags: ["nouns"],
              },
            ];
      if (mode === "decomposed") {
        host.reviewEntries[2].sourceTitle = "한국 생활".normalize("NFD");
      }
      if (mode === "mixed") {
        host.reviewStates = new Map([
          [
            1,
            {
              vocabularyId: 1,
              ease: 2.5,
              intervalSeconds: 86400,
              repetitions: 1,
              lapses: 0,
              dueAt: now - 100,
              lastReviewedAt: now - 86400,
              reviewCount: 1,
            },
          ],
          [
            2,
            {
              vocabularyId: 2,
              ease: 2.5,
              intervalSeconds: 600,
              repetitions: 0,
              lapses: 1,
              dueAt: now + 600,
              lastReviewedAt: now - 10,
              reviewCount: 1,
            },
          ],
        ]);
      }
      let listeners: ((payload: any) => void)[] = [];
      host.emitLibraryChange = () => listeners.forEach((fn) => fn({ name: "library-changed" }));
      const summary = () => {
        const dueReviews = host.reviewEntries.filter((entry: any) => {
          const state = host.reviewStates.get(entry.id);
          return state && state.dueAt !== null && state.dueAt <= now;
        }).length;
        const newWords = host.reviewEntries.filter(
          (entry: any) => !host.reviewStates.has(entry.id),
        ).length;
        return { due: dueReviews + Math.min(newWords, 10), dueReviews, newWords };
      };
      const decks = () => {
        const groups = new Map();
        for (const entry of host.reviewEntries) {
          const key = entry.sourceTitle ?? "";
          if (!groups.has(key)) {
            groups.set(key, {
              key,
              name: key ? `Document · ${key}` : "General Vocabulary",
              totalWords: 0,
              newWords: 0,
              learningWords: 0,
              dueReviews: 0,
              latest: 0,
            });
          }
          const group = groups.get(key);
          group.totalWords += 1;
          group.latest = Math.max(group.latest, entry.createdAt);
          const state = host.reviewStates.get(entry.id);
          if (!state) {
            group.newWords += 1;
          } else {
            if (state.repetitions === 0) group.learningWords += 1;
            if (state.repetitions > 0 && state.dueAt !== null && state.dueAt <= now) {
              group.dueReviews += 1;
            }
          }
        }
        return [...groups.values()]
          .sort((a, b) => b.latest - a.latest || a.key.localeCompare(b.key))
          .map(({ key, name, totalWords, newWords, learningWords, dueReviews }) => ({
            key,
            name,
            totalWords,
            newWords,
            learningWords,
            dueReviews,
          }));
      };
      const session = (deck?: string) => {
        const entries = host.reviewEntries.filter(
          (entry: any) => deck === undefined || entry.sourceTitle === deck,
        );
        const due = entries
          .filter((entry: any) => {
            const state = host.reviewStates.get(entry.id);
            return state && state.dueAt !== null && state.dueAt <= now;
          })
          .sort((a: any, b: any) => {
            const dueA = host.reviewStates.get(a.id).dueAt;
            const dueB = host.reviewStates.get(b.id).dueAt;
            return dueA - dueB || a.id - b.id;
          });
        const fresh = entries
          .filter((entry: any) => !host.reviewStates.has(entry.id))
          .sort((a: any, b: any) => a.createdAt - b.createdAt || a.id - b.id)
          .slice(0, 10);
        return [...due, ...fresh];
      };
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
          if (name === "review:overview") {
            if (host.reviewOverviewFail)
              return { ok: false, data: null, error: "Could not load review decks." };
            return {
              ok: true,
              data: {
                ...summary(),
                savedWords: host.reviewEntries.length,
                decks: decks(),
              },
              error: "",
            };
          }
          if (name === "review:session") {
            if (host.reviewFail)
              return { ok: false, data: null, error: "Could not load review cards." };
            return {
              ok: true,
              data: structuredClone(session(input?.deck)),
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
              data: {
                documents: [],
                videos: [],
                youtubeHistory: [],
                vocabulary: structuredClone(host.reviewEntries),
                error: "",
              },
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

test("Review Decks starts study sessions and grades keyboard-first across modes", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("page-title")).toHaveText("Review");
  await expect(page.getByTestId("review-decks-view")).toBeVisible();
  await expect(page.getByTestId("review-queue-due")).toHaveText("0");
  await expect(page.getByTestId("review-queue-new")).toHaveText("3");
  await expect(page.getByTestId("review-queue-saved")).toHaveText("3");
  await expect(page.getByTestId("nav-review-due")).toHaveText("3");
  await expect(page.getByTestId("nav-vocabulary")).toHaveCount(0);
  const kaist = page.locator('[data-testid=deck-row][data-deck-key="KAIST"]');
  await expect(kaist).toContainText("Document · KAIST");
  await expect(kaist.getByTestId("deck-new")).toHaveText("1");
  await expect(kaist.getByTestId("deck-learn")).toHaveText("0");
  await expect(kaist.getByTestId("deck-due")).toHaveText("0");

  await page.getByTestId("review-study-now").click();
  expect(await page.evaluate(() => location.hash)).toBe("#/review/session");
  await expect(page.getByTestId("review-deck-name")).toHaveText("All Saved Words");

  const prompt = page.getByTestId("review-prompt");
  await expect(prompt).toHaveText("개발하다");
  await expect(page.getByTestId("review-prompt-detail")).toContainText("Verb");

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

  await page.getByTestId("review-back").click();
  await expect(page.getByTestId("review-decks-view")).toBeVisible();
  await expect(page.getByTestId("review-queue-new")).toHaveText("0");
  await expect(page.getByTestId("review-queue-due")).toHaveText("0");
  await expect(page.getByTestId("review-study-now")).toBeDisabled();
});

test("Decks show per-deck counts and scope sessions to the chosen deck", async ({ page }) => {
  await seed(page, "mixed");
  await expect(page.getByTestId("review-queue-due")).toHaveText("1");
  await expect(page.getByTestId("review-queue-new")).toHaveText("1");
  await expect(page.getByTestId("review-queue-saved")).toHaveText("3");
  await expect(page.getByTestId("nav-review-due")).toHaveText("2");

  const all = page.getByTestId("deck-all");
  await expect(all).toContainText("All Saved Words");
  await expect(all.getByTestId("deck-new")).toHaveText("1");
  await expect(all.getByTestId("deck-learn")).toHaveText("1");
  await expect(all.getByTestId("deck-due")).toHaveText("1");

  const kaist = page.locator('[data-testid=deck-row][data-deck-key="KAIST"]');
  await expect(kaist).toContainText("Document · KAIST");
  await expect(kaist.getByTestId("deck-new")).toHaveText("0");
  await expect(kaist.getByTestId("deck-learn")).toHaveText("0");
  await expect(kaist.getByTestId("deck-due")).toHaveText("1");

  const conversation = page.locator('[data-testid=deck-row][data-deck-key="Korean conversation"]');
  await expect(conversation.getByTestId("deck-new")).toHaveText("0");
  await expect(conversation.getByTestId("deck-learn")).toHaveText("1");
  await expect(conversation.getByTestId("deck-due")).toHaveText("0");

  const korean = page.locator('[data-testid=deck-row][data-deck-key="한국 생활"]');
  await expect(korean.getByTestId("deck-new")).toHaveText("1");
  await expect(korean.getByTestId("deck-learn")).toHaveText("0");
  await expect(korean.getByTestId("deck-due")).toHaveText("0");

  await kaist.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/session?deck=KAIST");
  await expect(page.getByTestId("review-deck-name")).toHaveText("Document · KAIST");
  await expect(page.getByTestId("review-prompt")).toHaveText("개발하다");
  const deckSession = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:session").at(-1),
  );
  expect(deckSession.input).toEqual({ deck: "KAIST" });

  await page.getByTestId("review-back").click();
  await expect(page.getByTestId("review-decks-view")).toBeVisible();
  await page.getByTestId("review-study-now").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/session");
  await expect(page.getByTestId("review-prompt")).toHaveText("개발하다");
  await expect(page.getByTestId("review-progress")).toContainText("Card 1 of 2");
  const allSession = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:session").at(-1),
  );
  expect(allSession.input).toEqual({});
});

test("Review tabs switch to Browse and keep legacy vocabulary links working", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("review-tab-browse")).toContainText("(3)");
  await page.getByTestId("review-tab-browse").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/browse");
  await expect(page.getByTestId("review-tab-browse")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("vocabulary-page")).toBeVisible();
  await expect(page.getByTestId("vocabulary-count")).toHaveText("3 saved words");

  await page.goto("/#/vocabulary");
  await expect(page.getByTestId("review-tab-browse")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("vocabulary-page")).toBeVisible();
  await expect(page.getByTestId("nav-review")).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("nav-vocabulary")).toHaveCount(0);

  await page.getByTestId("review-tab-decks").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review");
  await expect(page.getByTestId("review-decks-view")).toBeVisible();

  await page.getByTestId("review-tab-decks").focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/browse");
  await expect(page.getByTestId("review-tab-browse")).toBeFocused();
});

test("Deck names compose decomposed Hangul for display", async ({ page }) => {
  await seed(page, "decomposed");
  const key = "한국 생활".normalize("NFD");
  const deck = page.locator(`[data-testid=deck-row][data-deck-key="${key}"]`);
  await expect(deck.locator(".deck-name")).toHaveText("Document · 한국 생활");
  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-card-item").click();
  await page.getByRole("combobox", { name: "Deck", exact: true }).click();
  await expect(page.getByRole("option", { name: "Document · 한국 생활", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("new-card-cancel").click();
  await deck.click();
  await expect(page.getByTestId("review-deck-name")).toHaveText("Document · 한국 생활");
  const session = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:session").at(-1),
  );
  expect(session.input).toEqual({ deck: key });
});

test("Review + New menu opens card and deck dialogs", async ({ page }) => {
  await seed(page);
  await page.getByTestId("review-new-menu").click();
  const cardItem = page.getByTestId("new-card-item");
  const deckItem = page.getByTestId("new-deck-item");
  await expect(cardItem).toHaveText("New card");
  await expect(deckItem).toHaveText("New deck");
  await expect(page.getByText("C", { exact: true })).toHaveCount(0);
  await expect(page.getByText("D", { exact: true })).toHaveCount(0);

  await cardItem.click();
  await expect(page.getByTestId("new-card-dialog")).toBeVisible();
  await expect(page.getByLabel("Korean Word / Phrase")).toBeVisible();
  await expect(page.getByLabel("Definition (Back)")).toBeVisible();
  await expect(page.getByLabel("Example Sentence (Korean)")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Type", exact: true })).toContainText("noun");
  await expect(page.getByRole("combobox", { name: "Deck", exact: true })).toContainText(
    "General Vocabulary",
  );
  await expect(page.getByRole("combobox", { name: "SRS Status", exact: true })).toContainText("New");
  await page.getByRole("combobox", { name: "Type", exact: true }).click();
  await page.getByRole("option", { name: "verb", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Type", exact: true })).toContainText("verb");
  await page.getByRole("combobox", { name: "Deck", exact: true }).click();
  await page.getByRole("option", { name: "Document · KAIST", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Deck", exact: true })).toContainText(
    "Document · KAIST",
  );
  await page.getByRole("combobox", { name: "SRS Status", exact: true }).click();
  await page.getByRole("option", { name: "Learning", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "SRS Status", exact: true })).toContainText(
    "Learning",
  );
  await expect(page.getByRole("button", { name: "Save card" })).toBeDisabled();
  await page.getByTestId("new-card-cancel").click();
  await expect(page.getByTestId("new-card-dialog")).toHaveCount(0);

  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-deck-item").click();
  await expect(page.getByTestId("new-deck-dialog")).toBeVisible();
  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create deck" })).toBeDisabled();
  await page.getByTestId("new-deck-cancel").click();
  await expect(page.getByTestId("new-deck-dialog")).toHaveCount(0);
});

test("Review empty states send users to Browse", async ({ page }) => {
  await seed(page, "empty");
  await expect(page.getByTestId("review-queue-saved")).toHaveText("0");
  await expect(page.getByTestId("review-study-now")).toBeDisabled();
  await expect(page.getByTestId("review-decks-view")).toContainText("No saved words yet");
  await page.getByTestId("review-empty-browse").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/browse");
  await expect(page.getByTestId("empty-vocabulary")).toContainText("No saved words yet");
});

test("Review session empty state links back to Browse", async ({ page }) => {
  await seed(page, "empty");
  await page.goto("/#/review/session");
  await expect(page.getByTestId("review-empty")).toContainText("Nothing due");
  await page.getByTestId("review-empty-vocabulary").click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/browse");
  await expect(page.getByTestId("vocabulary-page")).toBeVisible();
});

test("Review overview and session load errors have working retries", async ({ page }) => {
  await seed(page, "error");
  await expect(page.getByRole("alert")).toContainText("Could not load review decks.");
  await page.evaluate(() => {
    (window as any).reviewOverviewFail = false;
  });
  await page.getByTestId("review-decks-retry").click();
  await expect(page.getByTestId("review-queue-saved")).toHaveText("3");

  await page.evaluate(() => {
    (window as any).reviewFail = true;
  });
  await page.getByTestId("review-study-now").click();
  await expect(page.getByRole("alert")).toContainText("Could not load review cards.");
  await page.evaluate(() => {
    (window as any).reviewFail = false;
  });
  await page.getByTestId("review-retry").click();
  await expect(page.getByTestId("review-prompt")).toHaveText("개발하다");
});
