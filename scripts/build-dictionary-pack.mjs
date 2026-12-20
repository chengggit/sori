// Build Sori's offline dictionary pack from a KRDict Basic Dictionary JSON
// dump (한국어기초사전 전체 내려받기, downloaded from krdict.korean.go.kr).
//
// Usage:
//   node scripts/build-dictionary-pack.mjs --input <dir-with-chunk-jsons>
//        --out <pack.sqlite3> --manifest <manifest.json> --version <YYYY-MM>
//
// The output pack is a normalized SQLite database: one row per entry
// (headword, mapped POS, hanja, entry metadata) with its senses (Korean
// definition plus the English equivalent) and up to three examples per
// sense (shortest first). Senses without an English equivalent are dropped,
// as are entries left with no senses. Generated packs are build artifacts
// and are not committed.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const POS_MAP = new Map([
  ["명사", "Noun"],
  ["대명사", "Pronoun"],
  ["동사", "Verb"],
  ["형용사", "Adjective"],
  ["부사", "Adverb"],
  ["관형사", "Determiner"],
  ["접사", "Suffix"],
  ["어미", "Ending"],
  ["감탄사", "Interjection"],
  ["수사", "Numeral"],
  ["의존 명사", "Dependent noun"],
  ["품사 없음", "Unknown"],
]);

const asArray = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);
const featVal = (feats, att) => asArray(feats).find((feat) => feat.att === att)?.val;
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) throw new Error(`Unexpected argument: ${arg}`);
    const key = arg.slice(2);
    const value = argv[++i];
    if (value == null || value.startsWith("--")) throw new Error(`Missing value for --${key}`);
    args[key] = value;
  }
  return args;
}

export function buildPack({ inputDir, outPath, version = "unknown", packId = "krdict-basic" }) {
  const files = readdirSync(inputDir)
    .filter((name) => name.endsWith(".json"))
    .sort((a, b) => Number(a.split("_")[0]) - Number(b.split("_")[0]) || a.localeCompare(b));
  if (!files.length) throw new Error(`No JSON chunk files found in ${inputDir}`);

  mkdirSync(dirname(outPath), { recursive: true });
  rmSync(outPath, { force: true });
  const db = new DatabaseSync(outPath);
  db.exec(`PRAGMA journal_mode=OFF;
    PRAGMA synchronous=OFF;
    CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE entries(
      entry_id INTEGER PRIMARY KEY,
      headword TEXT NOT NULL,
      pos TEXT NOT NULL,
      hanja TEXT,
      homonym_number TEXT,
      lexical_unit TEXT,
      vocabulary_level TEXT,
      semantic_category TEXT,
      subject_category TEXT,
      annotation TEXT
    );
    CREATE TABLE senses(
      entry_id INTEGER NOT NULL REFERENCES entries(entry_id) ON DELETE CASCADE,
      sense_index INTEGER NOT NULL,
      ko_definition TEXT,
      en_gloss TEXT,
      en_lemma TEXT
    );
    CREATE TABLE examples(
      entry_id INTEGER NOT NULL REFERENCES entries(entry_id) ON DELETE CASCADE,
      sense_index INTEGER NOT NULL,
      example_index INTEGER NOT NULL,
      type TEXT,
      text TEXT NOT NULL
    );`);

  const insertMeta = db.prepare("INSERT INTO meta VALUES (?, ?)");
  insertMeta.run("pack_format", "1");
  insertMeta.run("pack_id", packId);
  insertMeta.run("version", version);
  insertMeta.run("source", "KRDict Basic Korean Dictionary (한국어기초사전)");
  insertMeta.run("license", "CC BY-SA 2.0 KR");

  const insertEntry = db.prepare(
    "INSERT INTO entries(headword, pos, hanja, homonym_number, lexical_unit, vocabulary_level, semantic_category, subject_category, annotation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertSense = db.prepare(
    "INSERT INTO senses(entry_id, sense_index, ko_definition, en_gloss, en_lemma) VALUES (?, ?, ?, ?, ?)",
  );
  const insertExample = db.prepare(
    "INSERT INTO examples(entry_id, sense_index, example_index, type, text) VALUES (?, ?, ?, ?, ?)",
  );

  let entryCount = 0;
  let senseCount = 0;
  let exampleCount = 0;
  db.exec("BEGIN");
  try {
    for (const file of files) {
      const data = JSON.parse(readFileSync(join(inputDir, file), "utf8"));
      for (const entry of data.LexicalResource?.Lexicon?.LexicalEntry ?? []) {
        const feats = [...asArray(entry.Lemma?.feat), ...asArray(entry.feat)];
        const writtenForm = featVal(feats, "writtenForm");
        if (!writtenForm) continue;
        const headword = String(writtenForm).normalize("NFC");
        const rawPos = featVal(feats, "partOfSpeech") ?? "";
        const pos = POS_MAP.get(rawPos) ?? "";
        const origin = featVal(feats, "origin");
        const hanja = origin && HAN.test(String(origin)) ? String(origin) : null;

        const senses = [];
        for (const sense of asArray(entry.Sense)) {
          const equivalents = asArray(sense.Equivalent);
          const english = equivalents.find((eq) => featVal(eq.feat, "language") === "영어");
          const enGloss = english ? featVal(english.feat, "definition") : null;
          const enLemma = english ? featVal(english.feat, "lemma") : null;
          if (!enGloss && !enLemma) continue;
          const examples = asArray(sense.SenseExample)
            .map((example, order) => ({
              type: featVal(example.feat, "type") ?? null,
              text: String(featVal(example.feat, "example") ?? "").trim(),
              order,
            }))
            .filter((example) => example.text)
            .sort((a, b) => [...a.text].length - [...b.text].length || a.order - b.order)
            .slice(0, 3);
          senses.push({
            koDefinition: featVal(sense.feat, "definition") ?? null,
            enGloss: enGloss ? String(enGloss) : null,
            enLemma: enLemma ? String(enLemma) : null,
            examples,
          });
        }
        if (!senses.length) continue;

        const inserted = insertEntry.run(
          headword,
          pos,
          hanja,
          featVal(feats, "homonym_number") ?? null,
          featVal(feats, "lexicalUnit") ?? null,
          featVal(feats, "vocabularyLevel") ?? null,
          featVal(feats, "semanticCategory") ?? null,
          featVal(feats, "subjectCategiory") ?? null,
          featVal(feats, "annotation") ?? null,
        );
        const entryId = Number(inserted.lastInsertRowid);
        entryCount++;
        senses.forEach((sense, senseIndex) => {
          insertSense.run(entryId, senseIndex, sense.koDefinition, sense.enGloss, sense.enLemma);
          senseCount++;
          sense.examples.forEach((example, exampleIndex) => {
            insertExample.run(entryId, senseIndex, exampleIndex, example.type, example.text);
            exampleCount++;
          });
        });
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  db.exec(`CREATE INDEX senses_entry ON senses(entry_id, sense_index);
    CREATE INDEX examples_entry ON examples(entry_id, sense_index, example_index);
    CREATE INDEX entries_headword ON entries(headword);
    VACUUM;`);
  insertMeta.run("entries", String(entryCount));
  insertMeta.run("senses", String(senseCount));
  insertMeta.run("examples", String(exampleCount));
  db.close();

  const sha256 = createHash("sha256").update(readFileSync(outPath)).digest("hex");
  return {
    packId,
    formatVersion: 1,
    version,
    source: "KRDict Basic Korean Dictionary (한국어기초사전)",
    license: "CC BY-SA 2.0 KR",
    entries: entryCount,
    senses: senseCount,
    examples: exampleCount,
    sha256,
  };
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.input || !args.out || !args.manifest) {
    console.error(
      "Usage: node scripts/build-dictionary-pack.mjs --input <dir> --out <pack.sqlite3> --manifest <manifest.json> [--version YYYY-MM] [--pack-id krdict-basic]",
    );
    process.exit(2);
  }
  if (!existsSync(args.input)) {
    console.error(`Input directory not found: ${args.input}`);
    process.exit(2);
  }
  const manifest = buildPack({
    inputDir: args.input,
    outPath: args.out,
    version: args.version ?? "unknown",
    packId: args["pack-id"] ?? "krdict-basic",
  });
  mkdirSync(dirname(args.manifest), { recursive: true });
  writeFileSync(args.manifest, JSON.stringify(manifest, null, 2) + "\n");
  console.log(
    `Pack ${manifest.packId} v${manifest.version}: ${manifest.entries} entries, ${manifest.senses} senses, ${manifest.examples} examples → ${args.out} (sha256 ${manifest.sha256.slice(0, 12)}…)`,
  );
}
