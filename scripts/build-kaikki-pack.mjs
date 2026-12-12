// Build an offline dictionary pack from a kaikki.org English Wiktionary
// JSONL extract for one language (e.g. kaikki.org-dictionary-Korean.jsonl.gz).
//
// Usage:
//   node scripts/build-kaikki-pack.mjs --input <extract.jsonl[.gz]>
//        --out <pack.sqlite3> --manifest <manifest.json> --version <YYYY-MM>
//
// Output schema is identical to scripts/build-dictionary-pack.mjs (the
// KRDict pack), so the core lookup reads both. Kaikki entries carry English
// glosses directly; hanja is recovered from headword templates, and up to
// three shortest examples per sense are kept. Character/syllable entries
// and entries left without glosses are dropped. Generated packs are build
// artifacts and are not committed.
import { createHash } from "node:crypto";
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { createGunzip } from "node:zlib";
import { fileURLToPath } from "node:url";

const POS_MAP = new Map([
  ["noun", "Noun"],
  ["verb", "Verb"],
  ["adj", "Adjective"],
  ["adv", "Adverb"],
  ["intj", "Interjection"],
  ["pron", "Pronoun"],
  ["det", "Determiner"],
  ["num", "Numeral"],
  ["suffix", "Suffix"],
  ["name", "Proper noun"],
  ["root", "Root"],
]);

const SKIP_POS = new Set(["character", "syllable"]);
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

function cleanGloss(text) {
  return String(text)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_match, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function extractHanja(entry) {
  for (const template of entry.head_templates ?? []) {
    const expansion = template.expansion ?? "";
    const leading = expansion.match(/^([\u3400-\u9fff\uf900-\ufaff]+)/);
    if (leading) return leading[1];
    for (const value of Object.values(template.args ?? {})) {
      const text = String(value?.text ?? value ?? "");
      if (text && HAN.test(text) && [...text].every((ch) => HAN.test(ch) || ch === " ")) {
        return text.trim();
      }
    }
  }
  return null;
}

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

export async function buildPack({ inputPath, outPath, version = "unknown", packId = "en-wiktionary" }) {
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
  insertMeta.run("source", "English Wiktionary via kaikki.org");
  insertMeta.run("license", "CC BY-SA 4.0");

  const insertEntry = db.prepare(
    "INSERT INTO entries(headword, pos, hanja, homonym_number, lexical_unit, vocabulary_level, semantic_category, subject_category, annotation) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const insertSense = db.prepare(
    "INSERT INTO senses(entry_id, sense_index, ko_definition, en_gloss, en_lemma) VALUES (?, ?, ?, ?, ?)",
  );
  const insertExample = db.prepare(
    "INSERT INTO examples(entry_id, sense_index, example_index, type, text) VALUES (?, ?, ?, ?, ?)",
  );

  const stream = createReadStream(inputPath);
  const source = inputPath.endsWith(".gz") ? stream.pipe(createGunzip()) : stream;
  const lines = createInterface({ input: source });

  let entryCount = 0;
  let senseCount = 0;
  let exampleCount = 0;
  db.exec("BEGIN");
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      if (SKIP_POS.has(entry.pos)) continue;
      const headword = String(entry.word ?? "").normalize("NFC");
      if (!headword) continue;
      const pos = POS_MAP.get(entry.pos) ?? String(entry.pos ?? "");

      const senses = [];
      for (const sense of entry.senses ?? []) {
        const glosses = (sense.glosses ?? []).map((gloss) => cleanGloss(gloss)).filter(Boolean);
        if (!glosses.length) continue;
        const examples = (sense.examples ?? [])
          .map((example, order) => ({ text: String(example.text ?? "").trim(), order }))
          .filter((example) => example.text)
          .sort((a, b) => [...a.text].length - [...b.text].length || a.order - b.order)
          .slice(0, 3);
        senses.push({ glosses, examples });
      }
      if (!senses.length) continue;

      const inserted = insertEntry.run(
        headword,
        pos,
        extractHanja(entry),
        entry.etymology_number != null ? String(entry.etymology_number) : null,
        null,
        null,
        null,
        null,
        null,
      );
      const entryId = Number(inserted.lastInsertRowid);
      entryCount++;
      let senseIndex = 0;
      for (const sense of senses) {
        const firstGlossIndex = senseIndex;
        for (const gloss of sense.glosses) {
          insertSense.run(entryId, senseIndex++, null, gloss, null);
          senseCount++;
        }
        sense.examples.forEach((example, exampleIndex) => {
          insertExample.run(entryId, firstGlossIndex, exampleIndex, null, example.text);
          exampleCount++;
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
    source: "English Wiktionary via kaikki.org",
    license: "CC BY-SA 4.0",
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
      "Usage: node scripts/build-kaikki-pack.mjs --input <extract.jsonl[.gz]> --out <pack.sqlite3> --manifest <manifest.json> [--version YYYY-MM] [--pack-id en-wiktionary]",
    );
    process.exit(2);
  }
  const manifest = await buildPack({
    inputPath: args.input,
    outPath: args.out,
    version: args.version ?? "unknown",
    packId: args["pack-id"] ?? "en-wiktionary",
  });
  mkdirSync(dirname(args.manifest), { recursive: true });
  writeFileSync(args.manifest, JSON.stringify(manifest, null, 2) + "\n");
  console.log(
    `Pack ${manifest.packId} v${manifest.version}: ${manifest.entries} entries, ${manifest.senses} senses, ${manifest.examples} examples → ${args.out} (sha256 ${manifest.sha256.slice(0, 12)}…)`,
  );
}
