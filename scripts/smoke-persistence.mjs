import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const addon = require(join(root, "native", "sori-node.node"));

async function call(command, payload = {}) {
  const reply = JSON.parse(await addon.invoke(command, JSON.stringify(payload)));
  if (!reply.ok) throw new Error(`${command}: ${reply.error}`);
  return reply.data;
}

const directory = mkdtempSync(join(tmpdir(), "sori-persistence-"));
try {
  addon.initLibrary(directory);
  await call("document:add", { title: "한국어", content: "안녕하세요" });

  let state = await call("library:state");
  if (state.documents.length !== 1) throw new Error("Document was not listed.");
  const id = state.documents[0].id;

  const document = await call("document:read", { id });
  if (document.content !== "안녕하세요") throw new Error("Document content mismatch.");

  await call("progress:saveDocument", { id, position: 0.6 });
  const resumed = await call("document:read", { id });
  if (resumed.position !== 0.6) throw new Error("Reading progress was not saved.");

  const entry = await call("vocabulary:save", {
    kind: "document",
    id,
    input: { word: "안녕", context: "안녕하세요", tags: [] },
  });
  state = await call("library:state");
  if (state.vocabulary.length !== 1) throw new Error("Vocabulary was not saved.");

  await call("vocabulary:remove", { id: entry.id });
  await call("document:remove", { id });
  state = await call("library:state");
  if (state.vocabulary.length || state.documents.length) {
    throw new Error("Removal left data behind.");
  }

  const card = await call("vocabulary:create", {
    word: "소금",
    partOfSpeech: "noun",
    definition: "salt",
    exampleSentence: null,
    tags: ["reading"],
    status: "new",
  });
  if (card.word !== "소금" || card.context !== "") throw new Error("Card was not created.");
  const filter = {
    match: "all",
    conditions: [{ field: "type", operator: "is", value: "noun" }],
  };
  const deck = await call("review:createDeck", { name: "Nouns", filter });
  if (!deck.key.startsWith("deck:") || deck.totalWords !== 1) {
    throw new Error("Filter deck was not created.");
  }
  const overview = await call("review:overview");
  if (overview.decks.length !== 1 || overview.decks[0].totalWords !== 1) {
    throw new Error("Filter deck overview mismatch.");
  }
  const session = await call("review:session", { deck: deck.key });
  if (session.length !== 1 || session[0].id !== card.id || session[0].intervals?.hard !== 43200) {
    throw new Error("Filter deck session did not select the card with interval previews.");
  }
  const graded = await call("review:grade", { id: card.id, grade: "hard" });
  if (graded.intervalSeconds !== 43200 || graded.repetitions !== 1) {
    throw new Error("Hard grade did not persist.");
  }
  const updated = await call("review:updateDeck", {
    key: deck.key,
    name: "Salt",
    filter: {
      match: "all",
      conditions: [{ field: "tag", operator: "has", value: "reading" }],
    },
  });
  if (updated.name !== "Salt" || updated.totalWords !== 1) {
    throw new Error("Filter deck was not updated.");
  }
  await call("review:deleteDeck", { key: deck.key });
  state = await call("library:state");
  if (state.vocabulary.length !== 1 || state.vocabulary[0].id !== card.id) {
    throw new Error("Deleting a deck removed its cards.");
  }

  const savedLimits = await call("review:saveSettings", {
    newCardsPerDay: 4,
    sessionLimit: 25,
  });
  const limits = await call("review:settings");
  if (savedLimits.newCardsPerDay !== 4 || limits.newCardsPerDay !== 4 || limits.sessionLimit !== 25) {
    throw new Error("Review limits were not saved.");
  }
  const backupPath = join(directory, "backup.json");
  writeFileSync(
    backupPath,
    JSON.stringify({
      format: "sori-vocabulary",
      version: 1,
      exportedAt: "2026-12-15T00:00:00.000Z",
      words: [
        {
          word: "가방",
          normalizedForm: null,
          meaning: "bag",
          partOfSpeech: "noun",
          hanja: null,
          context: "가방을 샀어요.",
          sourceTitle: "쇼핑",
          tags: ["reading"],
          note: null,
          savedAt: "2026-12-15T00:00:00.000Z",
        },
      ],
    }),
  );
  const imported = await call("vocabulary:import", { path: backupPath });
  const duplicate = await call("vocabulary:import", { path: backupPath });
  state = await call("library:state");
  if (
    imported.imported !== 1 ||
    imported.skipped !== 0 ||
    duplicate.imported !== 0 ||
    duplicate.skipped !== 1 ||
    state.vocabulary.length !== 2
  ) {
    throw new Error("Vocabulary backup import did not persist or skip duplicates.");
  }

  console.log("Persistence smoke: OK");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
