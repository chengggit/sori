import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const script = join(root, "scripts/build-dictionary-pack.mjs");

const feat = (att, val) => ({ att, val });
const equivalent = (language, lemma, definition) => ({
  feat: [feat("language", language), feat("lemma", lemma), feat("definition", definition)],
});
const example = (text) => ({ feat: [feat("type", "문장"), feat("example", text)] });

function fixtureEntry({ word, pos, origin, senses, extraFeats = [] }) {
  return {
    Lemma: { feat: [feat("writtenForm", word)] },
    feat: [
      feat("homonym_number", "1"),
      feat("lexicalUnit", "단어"),
      feat("partOfSpeech", pos),
      ...(origin ? [feat("origin", origin)] : []),
      ...extraFeats,
    ],
    Sense: senses,
  };
}

test("builds a normalized pack with mapped POS, hanja, and shortest examples", () => {
  const directory = mkdtempSync(join(tmpdir(), "sori-dict-pack-test-"));
  try {
    const input = join(directory, "input");
    mkdirSync(input, { recursive: true });
    const fixture = {
      LexicalResource: {
        Lexicon: {
          LexicalEntry: [
            fixtureEntry({
              word: "학교",
              pos: "명사",
              origin: "學校",
              extraFeats: [feat("vocabularyLevel", "초급")],
              senses: [
                {
                  feat: [feat("definition", "사람을 교육시키기 위해 마련된 곳.")],
                  Equivalent: [
                    equivalent("몽골어", "сургууль", "몽골어 정의"),
                    equivalent("영어", "school", "An educational institution."),
                  ],
                  SenseExample: [
                    example("그녀는 매일 아침 일찍 일어나 학교에 가서 열심히 공부를 한다."),
                    example("그는 학교에 간다."),
                    example("학생들이 학교에서 수업을 듣고 있다."),
                    example("학교 간다."),
                  ],
                },
              ],
            }),
            fixtureEntry({
              word: "먹다",
              pos: "동사",
              senses: [
                {
                  feat: [feat("definition", "영어 대응이 없는 뜻.")],
                  Equivalent: [equivalent("몽골어", "идэх", "몽골어 정의")],
                },
                {
                  feat: [feat("definition", "무엇을 입에 넣어 씹어서 넘기다.")],
                  Equivalent: [equivalent("영어", "eat", "To eat.")],
                },
              ],
            }),
            fixtureEntry({
              word: "-세요",
              pos: "어미",
              senses: [
                {
                  feat: [feat("definition", "높임의 뜻을 나타내는 어미.")],
                  Equivalent: [equivalent("영어", "-seyo", "Polite imperative ending.")],
                },
              ],
            }),
            fixtureEntry({
              word: "없는단어",
              pos: "명사",
              senses: [
                {
                  feat: [feat("definition", "영어 대응이 없는 단어.")],
                  Equivalent: [equivalent("몽골어", "үзэг", "몽골어 정의")],
                },
              ],
            }),
          ],
        },
      },
    };
    writeFileSync(join(input, "1_5000_20260101.json"), JSON.stringify(fixture));

    const out = join(directory, "pack.sqlite3");
    const manifestPath = join(directory, "manifest.json");
    execFileSync(
      process.execPath,
      [script, "--input", input, "--out", out, "--manifest", manifestPath, "--version", "2026-11"],
      { encoding: "utf8" },
    );

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    assert.equal(manifest.packId, "krdict-basic");
    assert.equal(manifest.version, "2026-11");
    assert.equal(manifest.entries, 3, "entry without an English sense is dropped");
    assert.equal(manifest.senses, 3, "sense without an English equivalent is dropped");
    assert.equal(manifest.examples, 3);
    assert.equal(
      manifest.sha256,
      createHash("sha256").update(readFileSync(out)).digest("hex"),
      "manifest hash matches the pack file",
    );

    const db = new DatabaseSync(out, { readOnly: true });
    const school = db
      .prepare("SELECT pos, hanja, vocabulary_level FROM entries WHERE headword = ?")
      .get("학교");
    assert.deepEqual({ ...school }, { pos: "Noun", hanja: "學校", vocabulary_level: "초급" });
    assert.equal(db.prepare("SELECT pos FROM entries WHERE headword = ?").get("먹다").pos, "Verb");
    assert.equal(db.prepare("SELECT pos FROM entries WHERE headword = ?").get("-세요").pos, "Ending");
    const eatSense = db
      .prepare(
        "SELECT s.en_gloss, s.en_lemma, s.ko_definition FROM senses s JOIN entries e ON e.entry_id = s.entry_id WHERE e.headword = ?",
      )
      .get("먹다");
    assert.equal(eatSense.en_gloss, "To eat.");
    assert.equal(eatSense.en_lemma, "eat");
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
    db.close();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
