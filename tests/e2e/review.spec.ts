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
      host.createCardFail = false;
      host.createDeckFail = false;
      host.reviewCalls = [];
      host.reviewDeckCounter = 0;
      host.reviewDecks = [];
      host.reviewStates = new Map();
      host.reviewSnapshot = null;
      host.reviewSettings = { newCardsPerDay: 10, sessionLimit: 0 };
      host.reviewSettingsFail = false;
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
                tags: ["reading"],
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
                tags: ["topik"],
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
        const decomposed = "한국 생활".normalize("NFD");
        host.reviewDeckCounter = 1;
        host.reviewDecks = [
          {
            id: 1,
            key: "deck:1",
            name: decomposed,
            createdAt: 1,
            filter: {
              match: "all",
              conditions: [{ field: "source", operator: "contains", value: decomposed }],
            },
          },
        ];
      }
      if (mode === "mixed") {
        host.reviewDeckCounter = 3;
        host.reviewDecks = [
          {
            id: 1,
            key: "deck:1",
            name: "Due",
            createdAt: 1,
            filter: {
              match: "all",
              conditions: [{ field: "status", operator: "is", value: "due" }],
            },
          },
          {
            id: 2,
            key: "deck:2",
            name: "Nouns",
            createdAt: 2,
            filter: {
              match: "all",
              conditions: [{ field: "type", operator: "is", value: "noun" }],
            },
          },
          {
            id: 3,
            key: "deck:3",
            name: "Learning",
            createdAt: 3,
            filter: {
              match: "all",
              conditions: [{ field: "status", operator: "is", value: "learning" }],
            },
          },
        ];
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
      const norm = (value?: string | null) => (value ?? "").trim().normalize("NFC").toLowerCase();
      const partOfSpeech = (entry: any) => {
        const declared = String(entry.definition?.partOfSpeech ?? "")
          .trim()
          .toLowerCase();
        if (declared && declared !== "unknown") return declared;
        const classes = [
          "noun",
          "verb",
          "adjective",
          "adverb",
          "pronoun",
          "determiner",
          "particle",
          "conjunction",
          "interjection",
          "numeral",
        ];
        for (const raw of entry.tags ?? []) {
          const lower = String(raw).trim().toLowerCase();
          const singular = lower.endsWith("s") ? lower.slice(0, -1) : lower;
          if (classes.includes(singular)) return singular;
        }
        return "";
      };
      const statusOf = (entry: any) => {
        const state = host.reviewStates.get(entry.id);
        if (!state) return "new";
        if (state.dueAt !== null && state.dueAt <= now) return "due";
        if (state.repetitions === 0) return "learning";
        return "scheduled";
      };
      const intervalsFor = (entry: any) => {
        const state = host.reviewStates.get(entry.id);
        const ease = state?.ease ?? 2.5;
        const previous = state?.intervalSeconds ?? 0;
        const hardEase = Math.max(1.3, ease - 0.15);
        const easyEase = Math.min(2.8, ease + 0.15);
        return {
          again: 600,
          hard: previous < 86400 ? 43200 : Math.max(43200, Math.round(previous * hardEase * 0.8)),
          good: previous < 86400 ? 86400 : Math.round(previous * ease),
          easy: previous < 86400 ? 345600 : Math.max(345600, Math.round(previous * easyEase * 1.3)),
        };
      };
      const matchesOperator = (candidates: string[], operator: string, value?: string) => {
        const needle = norm(value);
        switch (operator) {
          case "is":
          case "has":
            return candidates.some((candidate) => candidate === needle);
          case "isNot":
          case "doesNotHave":
            return candidates.every((candidate) => candidate !== needle);
          case "contains":
            return candidates.some((candidate) => candidate.includes(needle));
          case "doesNotContain":
            return candidates.every((candidate) => !candidate.includes(needle));
          case "startsWith":
            return candidates.some((candidate) => candidate.startsWith(needle));
          case "endsWith":
            return candidates.some((candidate) => candidate.endsWith(needle));
          case "isEmpty":
            return candidates.every((candidate) => !candidate);
          case "isNotEmpty":
            return candidates.some(Boolean);
          default:
            return false;
        }
      };
      const matchesFilter = (node: any, entry: any): boolean => {
        if (Array.isArray(node.conditions)) {
          const results = node.conditions.map((child: any) => matchesFilter(child, entry));
          return node.match === "all" ? results.every(Boolean) : results.some(Boolean);
        }
        let candidates: string[] = [];
        switch (node.field) {
          case "word":
            candidates = [norm(entry.word)];
            if (entry.normalizedForm) candidates.push(norm(entry.normalizedForm));
            break;
          case "type":
            candidates = [norm(partOfSpeech(entry))];
            break;
          case "tag":
            candidates = (entry.tags ?? []).map(norm);
            break;
          case "source":
            candidates = [norm(entry.sourceTitle)];
            break;
          case "definition":
            candidates = [norm(entry.definition?.text)];
            break;
          case "example":
            candidates = [norm(entry.context)];
            break;
          case "status":
            candidates = [norm(statusOf(entry))];
            break;
        }
        return matchesOperator(candidates, node.operator, node.value);
      };
      const introducedToday = () =>
        [...host.reviewStates.values()].filter((state: any) => state.introducedAt != null).length;
      const newAvailable = (newWords: number) =>
        Math.min(
          newWords,
          Math.max(0, (host.reviewSettings?.newCardsPerDay ?? 10) - introducedToday()),
        );
      const summary = () => {
        const dueReviews = host.reviewEntries.filter((entry: any) => {
          const state = host.reviewStates.get(entry.id);
          return state && state.dueAt !== null && state.dueAt <= now;
        }).length;
        const newWords = host.reviewEntries.filter(
          (entry: any) => !host.reviewStates.has(entry.id),
        ).length;
        const available = newAvailable(newWords);
        return {
          due: dueReviews + available,
          dueReviews,
          newWords,
          newAvailable: available,
        };
      };
      const deckRows = () =>
        [...host.reviewDecks]
          .sort((a: any, b: any) => b.createdAt - a.createdAt || b.id - a.id)
          .map((deck: any) => {
            const matched = host.reviewEntries.filter((entry: any) =>
              matchesFilter(deck.filter, entry),
            );
            const dueReviews = matched.filter((entry: any) => {
              const state = host.reviewStates.get(entry.id);
              return state && state.dueAt !== null && state.dueAt <= now;
            }).length;
            const learningWords = matched.filter((entry: any) => {
              const state = host.reviewStates.get(entry.id);
              return state && state.repetitions === 0 && !(state.dueAt !== null && state.dueAt <= now);
            }).length;
            return {
              key: deck.key,
              name: deck.name,
              filter: structuredClone(deck.filter),
              totalWords: matched.length,
              newWords: matched.filter((entry: any) => !host.reviewStates.has(entry.id)).length,
              learningWords,
              dueReviews,
            };
          });
      const session = (deckKey?: string) => {
        let entries = host.reviewEntries;
        if (deckKey !== undefined) {
          const deck = host.reviewDecks.find((candidate: any) => candidate.key === deckKey);
          if (!deck) return [];
          entries = entries.filter((entry: any) => matchesFilter(deck.filter, entry));
        }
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
          .slice(0, newAvailable(Number.MAX_SAFE_INTEGER));
        let combined = [...due, ...fresh];
        const limit = host.reviewSettings?.sessionLimit ?? 0;
        if (limit > 0) combined = combined.slice(0, limit);
        return combined.map((entry: any) => ({
          ...entry,
          isNew: !host.reviewStates.has(entry.id),
          intervals: intervalsFor(entry),
        }));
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
          if (name === "review:settings") {
            if (host.reviewSettingsFail)
              return { ok: false, data: null, error: "Could not read review limits." };
            return { ok: true, data: { ...host.reviewSettings }, error: "" };
          }
          if (name === "review:saveSettings") {
            if (host.reviewSettingsFail)
              return { ok: false, data: null, error: "Could not save review limits." };
            if (
              !Number.isInteger(input.newCardsPerDay) ||
              input.newCardsPerDay < 0 ||
              input.newCardsPerDay > 999 ||
              !Number.isInteger(input.sessionLimit) ||
              input.sessionLimit < 0 ||
              input.sessionLimit > 999
            )
              return { ok: false, data: null, error: "Enter limits between 0 and 999." };
            host.reviewSettings = {
              newCardsPerDay: input.newCardsPerDay,
              sessionLimit: input.sessionLimit,
            };
            host.emitLibraryChange();
            return { ok: true, data: { ...host.reviewSettings }, error: "" };
          }
          if (name === "review:summary") return { ok: true, data: summary(), error: "" };
          if (name === "review:overview") {
            if (host.reviewOverviewFail)
              return { ok: false, data: null, error: "Could not load review decks." };
            return {
              ok: true,
              data: {
                ...summary(),
                savedWords: host.reviewEntries.length,
                decks: deckRows(),
              },
              error: "",
            };
          }
          if (name === "review:createDeck") {
            if (host.createDeckFail)
              return {
                ok: false,
                data: null,
                error:
                  typeof host.createDeckFail === "string"
                    ? host.createDeckFail
                    : "Could not create deck.",
              };
            const deckName = String(input.name ?? "").trim();
            if (!deckName)
              return { ok: false, data: null, error: "Enter a deck name up to 100 characters." };
            if (
              host.reviewDecks.some(
                (deck: any) => deck.name.trim().toLowerCase() === deckName.toLowerCase(),
              )
            )
              return { ok: false, data: null, error: "A deck with that name already exists." };
            host.reviewDeckCounter += 1;
            const id = host.reviewDeckCounter;
            const deck = {
              id,
              key: `deck:${id}`,
              name: deckName,
              createdAt: id,
              filter: structuredClone(input.filter),
            };
            host.reviewDecks.push(deck);
            host.emitLibraryChange();
            return {
              ok: true,
              data: deckRows().find((row: any) => row.key === deck.key),
              error: "",
            };
          }
          if (name === "review:updateDeck") {
            const deck = host.reviewDecks.find((candidate: any) => candidate.key === input.key);
            if (!deck) return { ok: false, data: null, error: "Saved deck not found." };
            const deckName = String(input.name ?? "").trim();
            if (!deckName)
              return { ok: false, data: null, error: "Enter a deck name up to 100 characters." };
            if (
              host.reviewDecks.some(
                (candidate: any) =>
                  candidate.key !== deck.key &&
                  candidate.name.trim().toLowerCase() === deckName.toLowerCase(),
              )
            )
              return { ok: false, data: null, error: "A deck with that name already exists." };
            deck.name = deckName;
            deck.filter = structuredClone(input.filter);
            host.emitLibraryChange();
            return {
              ok: true,
              data: deckRows().find((row: any) => row.key === deck.key),
              error: "",
            };
          }
          if (name === "review:deleteDeck") {
            const index = host.reviewDecks.findIndex((candidate: any) => candidate.key === input.key);
            if (index < 0) return { ok: false, data: null, error: "Saved deck not found." };
            host.reviewDecks.splice(index, 1);
            host.emitLibraryChange();
            return { ok: true, data: null, error: "" };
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
            const previous = host.reviewSnapshot.previous;
            const ease = previous?.ease ?? 2.5;
            const interval =
              input.grade === "again"
                ? 600
                : input.grade === "hard"
                  ? 43200
                  : input.grade === "easy"
                    ? 345600
                    : 86400;
            const state = {
              vocabularyId: id,
              ease:
                input.grade === "again"
                  ? Math.max(1.3, ease - 0.2)
                  : input.grade === "hard"
                    ? Math.max(1.3, ease - 0.15)
                    : input.grade === "easy"
                      ? Math.min(2.8, ease + 0.15)
                      : ease,
              intervalSeconds: interval,
              repetitions: input.grade === "again" ? 0 : 1,
              lapses: (previous?.lapses ?? 0) + (input.grade === "again" ? 1 : 0),
              dueAt: now + interval,
              lastReviewedAt: now,
              reviewCount: (previous?.reviewCount ?? 0) + 1,
              introducedAt: previous ? (previous.introducedAt ?? null) : now,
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
          if (name === "vocabulary:create") {
            if (host.createCardFail) return { ok: false, data: null, error: "Could not save card." };
            const id = Math.max(0, ...host.reviewEntries.map((entry: any) => entry.id)) + 1;
            const entry = {
              id,
              word: String(input.word ?? ""),
              normalizedForm: null,
              documentId: null,
              sourceTitle: "",
              context: input.exampleSentence ?? "",
              createdAt: now + id,
              definition: {
                term: String(input.word ?? ""),
                partOfSpeech: String(input.partOfSpeech ?? ""),
                hanja: null,
                text: String(input.definition ?? ""),
                sourceUrl: "",
                note: null,
              },
              tags: [...new Set(input.tags ?? [])],
            };
            host.reviewEntries.push(entry);
            if (input.status === "learning")
              host.reviewStates.set(id, {
                vocabularyId: id,
                ease: 2.5,
                intervalSeconds: 600,
                repetitions: 0,
                lapses: 0,
                dueAt: now + 600,
                lastReviewedAt: null,
                reviewCount: 0,
              });
            if (input.status === "due")
              host.reviewStates.set(id, {
                vocabularyId: id,
                ease: 2.5,
                intervalSeconds: 86400,
                repetitions: 1,
                lapses: 0,
                dueAt: now,
                lastReviewedAt: null,
                reviewCount: 0,
              });
            host.emitLibraryChange();
            return { ok: true, data: structuredClone(entry), error: "" };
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
  await expect(page.getByTestId("review-decks-view")).toContainText("No decks yet");
  await expect(page.getByTestId("deck-row")).toHaveCount(0);

  await page.getByTestId("review-study-now").click();
  expect(await page.evaluate(() => location.hash)).toBe("#/review/session");
  await expect(page.getByTestId("review-deck-name")).toHaveText("All Saved Words");
  await expect(page.getByTestId("review-tab-decks")).toHaveCount(0);
  await expect(page.getByRole("progressbar", { name: "Session progress" })).toBeVisible();
  await expect(page.locator(".progress-meta")).toContainText("0 due · 3 new");
  const headerBounds = await page.evaluate(() => {
    const bounds = (selector: string) =>
      document.querySelector(selector)?.getBoundingClientRect().toJSON();
    const stage = bounds('[data-testid="review-page"]')!;
    const back = bounds('[data-testid="review-back"] svg')!;
    const deck = bounds('[data-testid="review-deck-name"]')!;
    const meta = bounds(".progress-copy")!;
    return {
      backOffset: Math.abs(back.left - stage.left),
      deckRightOffset: Math.abs(deck.right - meta.right),
    };
  });
  expect(headerBounds.backOffset).toBeLessThan(1);
  expect(headerBounds.deckRightOffset).toBeLessThan(1);

  const cardBox = (await page.getByTestId("review-card").boundingBox())!;
  const promptBox = (await page.getByTestId("review-prompt").boundingBox())!;
  const hanjaBox = await page.getByTestId("review-prompt-hanja").boundingBox();
  await expect(page.getByTestId("review-prompt-hanja")).toHaveText("開發하다");
  const groupTop = Math.min(promptBox.y, hanjaBox?.y ?? promptBox.y);
  const groupBottom = Math.max(
    promptBox.y + promptBox.height,
    hanjaBox ? hanjaBox.y + hanjaBox.height : promptBox.y + promptBox.height,
  );
  expect(Math.abs(promptBox.x + promptBox.width / 2 - (cardBox.x + cardBox.width / 2))).toBeLessThan(1);
  expect(Math.abs((groupTop + groupBottom) / 2 - (cardBox.y + cardBox.height / 2))).toBeLessThan(1);
  const cardTop = cardBox.y;
  const prompt = page.getByTestId("review-prompt");
  await expect(prompt).toHaveText("개발하다");
  await expect(page.getByTestId("review-card")).toContainText("verb");
  await expect(page.getByTestId("review-prompt-detail")).toHaveCount(0);

  // Space reveals interval previews for all four ratings.
  await page.keyboard.press(" ");
  await expect(page.getByTestId("review-answer")).toContainText("develop; exploit");
  await expect(page.getByTestId("review-answer")).toContainText("새로운 기술을 개발했다고 밝혔다.");
  await expect(page.getByTestId("review-again")).toContainText("10m");
  await expect(page.getByTestId("review-hard")).toContainText("12h");
  await expect(page.getByTestId("review-good")).toContainText("1d");
  await expect(page.getByTestId("review-easy")).toContainText("4d");
  // Digit2 grades Hard and advances to meaning → word.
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
  await page.keyboard.press("4");
  await expect(prompt).toContainText("_____에 갔어요.");
  await page.keyboard.press(" ");
  await expect(page.getByTestId("review-answer")).toContainText("학교에 갔어요.");
  await page.keyboard.press("3");

  // Undo removed the requeued duplicate, so grading the cloze ends the session.
  await expect(page.getByTestId("review-complete")).toContainText("Session complete");
  await expect(page.getByTestId("review-complete")).toContainText("3 reviewed this session.");
  const completeTop = (await page.getByTestId("review-complete").boundingBox())!.y;
  expect(Math.abs(completeTop - cardTop)).toBeLessThan(1);
  await expect(page.getByTestId("nav-review-due")).toHaveCount(0);
  const grades = await page.evaluate(() =>
    (window as any).reviewCalls
      .filter((call: any) => call.name === "review:grade")
      .map((call: any) => [call.input.id, call.input.grade]),
  );
  expect(grades).toEqual([
    [1, "hard"],
    [2, "again"],
    [2, "easy"],
    [3, "good"],
  ]);

  await page.getByTestId("review-back").click();
  await expect(page.getByTestId("review-decks-view")).toBeVisible();
  await expect(page.getByTestId("review-tab-decks")).toBeVisible();
  await expect(page.getByTestId("review-queue-new")).toHaveText("0");
  await expect(page.getByTestId("review-queue-due")).toHaveText("0");
  await expect(page.getByTestId("review-study-now")).toBeDisabled();
});

test("Decks show live filter counts and scope sessions to the chosen deck", async ({ page }) => {
  await seed(page, "mixed");
  await expect(page.getByTestId("review-queue-due")).toHaveText("1");
  await expect(page.getByTestId("review-queue-new")).toHaveText("1");
  await expect(page.getByTestId("review-queue-saved")).toHaveText("3");
  await expect(page.getByTestId("nav-review-due")).toHaveText("2");

  const due = page.locator('[data-testid=deck-row][data-deck-key="deck:1"]');
  await expect(due).toContainText("Due");
  await expect(due).toContainText("status is due");
  await expect(due.getByTestId("deck-new")).toHaveText("0");
  await expect(due.getByTestId("deck-learn")).toHaveText("0");
  await expect(due.getByTestId("deck-due")).toHaveText("1");

  const nouns = page.locator('[data-testid=deck-row][data-deck-key="deck:2"]');
  await expect(nouns).toContainText("Nouns");
  await expect(nouns).toContainText("type is noun");
  await expect(nouns.getByTestId("deck-new")).toHaveText("1");
  await expect(nouns.getByTestId("deck-learn")).toHaveText("0");
  await expect(nouns.getByTestId("deck-due")).toHaveText("0");

  const learning = page.locator('[data-testid=deck-row][data-deck-key="deck:3"]');
  await expect(learning).toContainText("Learning");
  await expect(learning.getByTestId("deck-new")).toHaveText("0");
  await expect(learning.getByTestId("deck-learn")).toHaveText("1");
  await expect(learning.getByTestId("deck-due")).toHaveText("0");

  await due.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/session?deck=deck%3A1");
  await expect(page.getByTestId("review-deck-name")).toHaveText("Due");
  await expect(page.getByTestId("review-prompt")).toHaveText("개발하다");
  const deckSession = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:session").at(-1),
  );
  expect(deckSession.input).toEqual({ deck: "deck:1" });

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

test("Deck names and filters compose decomposed Hangul for display", async ({ page }) => {
  await seed(page, "decomposed");
  const deck = page.locator('[data-testid=deck-row][data-deck-key="deck:1"]');
  await expect(deck.locator(".deck-name")).toHaveText("한국 생활");
  await expect(deck).toContainText("source contains 한국 생활");
  await deck.click();
  await expect.poll(() => page.evaluate(() => location.hash)).toBe("#/review/session?deck=deck%3A1");
  await expect(page.getByTestId("review-deck-name")).toHaveText("한국 생활");
  await expect(page.getByTestId("review-prompt")).toContainText("_____에 갔어요.");
  const session = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:session").at(-1),
  );
  expect(session.input).toEqual({ deck: "deck:1" });
});

test("Review + New menu opens the updated card and filter deck dialogs", async ({ page }) => {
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
  await expect(page.getByLabel("Tags")).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Type", exact: true })).toContainText("noun");
  await expect(page.getByRole("combobox", { name: "Deck", exact: true })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "SRS Status", exact: true })).toContainText("New");
  await expect(page.getByTestId("new-card-save")).toBeDisabled();
  await page.getByTestId("new-card-word").fill("소금");
  await page.getByTestId("new-card-definition").fill("salt");
  await expect(page.getByTestId("new-card-save")).toBeEnabled();
  await page.getByRole("combobox", { name: "Type", exact: true }).click();
  await page.getByRole("option", { name: "phrase", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Type", exact: true })).toContainText("phrase");
  await page.getByRole("combobox", { name: "SRS Status", exact: true }).click();
  await page.getByRole("option", { name: "Learning", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "SRS Status", exact: true })).toContainText(
    "Learning",
  );
  await page.getByTestId("new-card-cancel").click();
  await expect(page.getByTestId("new-card-dialog")).toHaveCount(0);

  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-deck-item").click();
  await expect(page.getByTestId("new-deck-dialog")).toBeVisible();
  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(page.getByTestId("filter-root")).toBeVisible();
  await expect(page.getByTestId("filter-field")).toContainText("Type");
  await expect(page.getByTestId("filter-operator")).toContainText("is");
  await expect(page.getByTestId("filter-type-value")).toContainText("noun");
  await expect(page.getByTestId("new-deck-save")).toBeDisabled();
  await page.getByTestId("new-deck-name").fill("Reading nouns");
  await expect(page.getByTestId("new-deck-save")).toBeEnabled();
  await page.getByTestId("new-deck-cancel").click();
  await expect(page.getByTestId("new-deck-dialog")).toHaveCount(0);
});

test("Review creates filter decks and cards and updates matching decks live", async ({ page }) => {
  await seed(page);
  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-deck-item").click();
  await page.getByTestId("new-deck-name").fill("Noun tags");
  await page.getByTestId("add-group").click();
  const group = page.getByTestId("filter-group");
  const firstGroupRow = group.getByTestId("filter-condition").nth(0);
  await firstGroupRow.getByTestId("filter-field").click();
  await page.getByRole("option", { name: "Tag", exact: true }).click();
  await expect(firstGroupRow.getByTestId("filter-operator")).toContainText("has");
  await firstGroupRow.getByTestId("filter-value").fill("nouns");
  await group.getByTestId("add-group-filter").click();
  const secondGroupRow = group.getByTestId("filter-condition").nth(1);
  await secondGroupRow.getByTestId("filter-field").click();
  await page.getByRole("option", { name: "Tag", exact: true }).click();
  await secondGroupRow.getByTestId("filter-value").fill("reading");
  await page.getByTestId("new-deck-save").click();
  await expect(page.getByTestId("new-deck-dialog")).toHaveCount(0);

  const deck = page.locator('[data-testid=deck-row][data-deck-key="deck:1"]');
  await expect(deck.locator(".deck-name")).toHaveText("Noun tags");
  await expect(deck).toContainText("type is noun · (tag has nouns OR tag has reading)");
  await expect(deck.getByTestId("deck-new")).toHaveText("1");
  await expect(deck.getByTestId("deck-learn")).toHaveText("0");
  await expect(deck.getByTestId("deck-due")).toHaveText("0");
  const deckCall = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:createDeck").at(-1),
  );
  expect(deckCall.input).toEqual({
    name: "Noun tags",
    filter: {
      match: "all",
      conditions: [
        { field: "type", operator: "is", value: "noun" },
        {
          match: "any",
          conditions: [
            { field: "tag", operator: "has", value: "nouns" },
            { field: "tag", operator: "has", value: "reading" },
          ],
        },
      ],
    },
  });

  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-deck-item").click();
  await page.getByTestId("new-deck-name").fill("Noun tags");
  await page.getByTestId("new-deck-save").click();
  await expect(page.getByTestId("new-deck-error")).toHaveText("A deck with that name already exists.");
  await page.getByTestId("new-deck-cancel").click();

  await page.getByTestId("review-new-menu").click();
  await page.getByTestId("new-card-item").click();
  await page.getByTestId("new-card-word").fill("소금");
  await page.getByTestId("new-card-definition").fill("salt");
  await page.getByTestId("new-card-example").fill("소금을 넣어요.");
  await page.getByTestId("new-card-tags").fill("reading, kitchen");
  await page.getByTestId("new-card-save").click();
  await expect(page.getByTestId("new-card-dialog")).toHaveCount(0);
  await expect(page.getByTestId("review-queue-saved")).toHaveText("4");
  await expect(page.getByTestId("review-queue-new")).toHaveText("4");
  await expect(deck.getByTestId("deck-new")).toHaveText("2");
  await expect(page.getByTestId("review-tab-browse")).toContainText("(4)");
  const cardCall = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "vocabulary:create").at(-1),
  );
  expect(cardCall.input).toEqual({
    word: "소금",
    partOfSpeech: "noun",
    definition: "salt",
    exampleSentence: "소금을 넣어요.",
    tags: ["reading", "kitchen"],
    status: "new",
  });
});

test("Review edits and deletes filter decks from row menus without removing cards", async ({
  page,
}) => {
  await seed(page, "mixed");
  const nouns = page.locator('[data-testid=deck-row][data-deck-key="deck:2"]');
  await expect(nouns.getByTestId("deck-actions")).toBeVisible();
  await expect(nouns.getByTestId("deck-actions").locator("svg")).toBeVisible();
  await nouns.getByTestId("deck-actions").click();
  await expect(page.getByTestId("edit-deck-item")).toContainText("Edit deck");
  await expect(page.getByTestId("delete-deck-item")).toContainText("Delete deck");
  await page.getByTestId("edit-deck-item").click();

  const dialog = page.getByTestId("new-deck-dialog");
  await expect(dialog).toContainText("Edit deck");
  await expect(page.getByTestId("new-deck-name")).toHaveValue("Nouns");
  await expect(page.getByTestId("filter-type-value")).toContainText("noun");
  await page.getByTestId("new-deck-name").fill("Due");
  await page.getByTestId("new-deck-save").click();
  await expect(page.getByTestId("new-deck-error")).toHaveText("A deck with that name already exists.");
  await page.getByTestId("new-deck-name").fill("Verbs");
  await page.getByTestId("filter-type-value").click();
  await page.getByRole("option", { name: "verb", exact: true }).click();
  await page.getByTestId("new-deck-save").click();
  await expect(dialog).toHaveCount(0);
  await expect(nouns.locator(".deck-name")).toHaveText("Verbs");
  await expect(nouns).toContainText("type is verb");
  await expect(nouns.getByTestId("deck-due")).toHaveText("1");
  const updateCall = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:updateDeck").at(-1),
  );
  expect(updateCall.input).toEqual({
    key: "deck:2",
    name: "Verbs",
    filter: {
      match: "all",
      conditions: [{ field: "type", operator: "is", value: "verb" }],
    },
  });

  await nouns.getByTestId("deck-actions").click();
  await page.getByTestId("delete-deck-item").click();
  const deleteDialog = page.getByTestId("delete-deck-dialog");
  await expect(deleteDialog).toContainText("Delete deck?");
  await expect(deleteDialog).toContainText("Verbs");
  await expect(deleteDialog).toContainText("Cards stay saved");
  await page.getByTestId("delete-deck-cancel").click();
  await expect(deleteDialog).toHaveCount(0);
  await expect(nouns).toBeVisible();

  await nouns.getByTestId("deck-actions").click();
  await page.getByTestId("delete-deck-item").click();
  await page.getByTestId("delete-deck-confirm").click();
  await expect(deleteDialog).toHaveCount(0);
  await expect(page.locator('[data-testid=deck-row][data-deck-key="deck:2"]')).toHaveCount(0);
  await expect(page.getByTestId("review-queue-saved")).toHaveText("3");
  await expect(page.getByTestId("deck-row")).toHaveCount(2);
  const deleteCall = await page.evaluate(() =>
    (window as any).reviewCalls.filter((call: any) => call.name === "review:deleteDeck").at(-1),
  );
  expect(deleteCall.input).toEqual({ key: "deck:2" });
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

test("Daily new-card limit and session size change the review queue", async ({ page }) => {
  await seed(page);
  await expect(page.getByTestId("review-queue-new")).toHaveText("3");
  await page.evaluate(() => {
    const host = window as any;
    host.reviewSettings = { newCardsPerDay: 0, sessionLimit: 0 };
    host.emitLibraryChange();
  });
  await expect(page.getByTestId("review-queue-new")).toHaveText("0");
  await expect(page.getByTestId("review-queue-due")).toHaveText("0");
  await expect(page.getByTestId("review-new-limit-hint")).toHaveText("Daily new-card limit reached.");
  await expect(page.getByTestId("review-study-now")).toBeDisabled();
  await expect(page.getByTestId("nav-review-due")).toHaveCount(0);

  await page.evaluate(() => {
    location.hash = "#/review/session";
  });
  await expect(page.getByTestId("review-empty")).toContainText("Daily new-card limit reached");
  await expect(page.getByTestId("review-empty")).not.toContainText("Nothing due");

  await page.evaluate(() => {
    const host = window as any;
    host.reviewSettings = { newCardsPerDay: 10, sessionLimit: 1 };
    host.emitLibraryChange();
    location.hash = "#/review";
  });
  await expect(page.getByTestId("review-study-now")).toBeEnabled();
  await expect(page.getByTestId("review-new-limit-hint")).toHaveCount(0);
  await page.getByTestId("review-study-now").click();
  await expect(page.getByTestId("review-progress")).toContainText("Card 1 of 1");
  await expect(page.locator(".progress-meta")).toContainText("0 due · 1 new");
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
