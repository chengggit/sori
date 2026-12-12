import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const script = join(root, "scripts/build-kaikki-pack.mjs");

test("builds a normalized pack with hanja, gloss splitting, and shortest examples", () => {
  const directory = mkdtempSync(join(tmpdir(), "sori-kaikki-pack-test-"));
  try {
    const entries = [
      {
        word: "학교",
        lang: "Korean",
        pos: "noun",
        etymology_number: 1,
        head_templates: [{ expansion: "學校" }],
        senses: [
          {
            glosses: ["school", "academy"],
            examples: [
              { text: "그녀는 매일 아침 일찍 일어나 학교에 가서 열심히 공부를 한다." },
              { text: "그는 학교에 간다." },
              { text: "학생들이 학교에서 수업을 듣고 있다." },
              { text: "학교 간다." },
            ],
          },
          { glosses: ["<i>school</i> building &amp; grounds"] },
        ],
      },
      {
        word: "먹다",
        lang: "Korean",
        pos: "verb",
        senses: [{ glosses: ["to eat, drink, consume"] }],
      },
      {
        word: "개",
        lang: "Korean",
        pos: "character",
        senses: [{ glosses: ["dog (hanja character)"] }],
      },
      {
        word: "빈단어",
        lang: "Korean",
        pos: "noun",
        senses: [{ glosses: [] }],
      },
    ];
    const input = join(directory, "fixture.jsonl");
    writeFileSync(input, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");

    const out = join(directory, "pack.sqlite3");
    const manifestPath = join(directory, "manifest.json");
    execFileSync(
      process.execPath,
      [script, "--input", input, "--out", out, "--manifest", manifestPath, "--version", "2026-10"],
      { encoding: "utf8" },
    );

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.packId, "en-wiktionary");
    assert.equal(manifest.entries, 2, "character entries and gloss-less entries are dropped");
    assert.equal(manifest.senses, 4, "each gloss becomes its own sense row");
    assert.equal(manifest.examples, 3);
    assert.equal(
      manifest.sha256,
      createHash("sha256").update(readFileSync(out)).digest("hex"),
      "manifest hash matches the pack file",
    );

    const db = new DatabaseSync(out, { readOnly: true });
    const school = db
      .prepare("SELECT pos, hanja, homonym_number FROM entries WHERE headword = ?")
      .get("학교");
    assert.deepEqual({ ...school }, { pos: "Noun", hanja: "學校", homonym_number: "1" });
    const glosses = db
      .prepare(
        "SELECT s.en_gloss FROM senses s JOIN entries e ON e.entry_id = s.entry_id WHERE e.headword = ? ORDER BY s.sense_index",
      )
      .all("학교")
      .map((row) => row.en_gloss);
    assert.deepEqual(glosses, ["school", "academy", "school building & grounds"]);
    const examples = db
      .prepare(
        "SELECT x.text FROM examples x JOIN entries e ON e.entry_id = x.entry_id WHERE e.headword = ? ORDER BY x.example_index",
      )
      .all("학교")
      .map((row) => row.text);
    assert.deepEqual(examples, [
      "학교 간다.",
      "그는 학교에 간다.",
      "학생들이 학교에서 수업을 듣고 있다.",
    ]);
    assert.equal(db.prepare("SELECT pos FROM entries WHERE headword = ?").get("먹다").pos, "Verb");
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
