use std::{path::Path, path::PathBuf, sync::OnceLock};

use rusqlite::{Connection, OpenFlags};
use url::Url;

use crate::dictionary::Definition;

static DICTIONARIES: OnceLock<PathBuf> = OnceLock::new();

/// Directory holding installed dictionary packs. Set once at startup.
pub fn init(directory: PathBuf) -> Result<(), String> {
    if DICTIONARIES.get().is_some() {
        return Ok(());
    }
    DICTIONARIES
        .set(directory)
        .map_err(|_| "Dictionaries were already initialized.".to_string())
}

const DEFAULT_PACK: &str = "krdict-basic.sqlite3";
const DEFAULT_MANIFEST: &str = "krdict-basic.json";

/// Version and entry count of the bundled pack, from its manifest, when the
/// dictionaries directory has been initialized and the manifest is readable.
pub fn manifest_info() -> Option<(String, i64)> {
    let path = DICTIONARIES.get()?.join(DEFAULT_MANIFEST);
    let manifest: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    Some((
        manifest.get("version")?.as_str()?.to_string(),
        manifest.get("entries")?.as_i64()?,
    ))
}

/// Look up a term in the bundled dictionary. A missing/unreadable pack is an
/// error; a word the pack doesn't contain is an empty result.
pub fn lookup(term: &str) -> Result<Vec<Definition>, String> {
    let directory = DICTIONARIES
        .get()
        .ok_or_else(|| "Offline dictionary is not available.".to_string())?;
    lookup_in_pack(&directory.join(DEFAULT_PACK), term)
}

pub fn lookup_in_pack(path: &Path, term: &str) -> Result<Vec<Definition>, String> {
    let term = term.trim();
    if term.is_empty() || term.chars().count() > 100 || term.chars().any(char::is_control) {
        return Err("Enter a word of up to 100 characters.".into());
    }
    let term = compose_hangul(term);
    let connection = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    )
    .map_err(|error| format!("Offline dictionary is unavailable: {error}"))?;
    let mut statement = connection
        .prepare(
            "SELECT e.headword, e.pos, e.hanja, s.en_gloss, s.en_lemma
             FROM entries e
             JOIN senses s ON s.entry_id = e.entry_id
             WHERE e.headword = ?1
             ORDER BY CAST(e.homonym_number AS INTEGER), e.entry_id, s.sense_index",
        )
        .map_err(|error| format!("Offline dictionary is unavailable: {error}"))?;
    let rows = statement
        .query_map([&term], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, Option<String>>(4)?,
            ))
        })
        .map_err(|error| format!("Offline dictionary is unavailable: {error}"))?;
    let mut definitions = Vec::new();
    for row in rows {
        let (headword, pos, hanja, en_gloss, en_lemma) =
            row.map_err(|error| format!("Offline dictionary is unavailable: {error}"))?;
        let Some(text) = en_gloss.or(en_lemma) else {
            continue;
        };
        definitions.push(Definition {
            term: headword.clone(),
            part_of_speech: pos,
            source_url: search_url(&headword),
            text,
            hanja,
            custom: false,
            note: None,
        });
    }
    Ok(definitions)
}

fn search_url(term: &str) -> String {
    let mut url = Url::parse("https://krdict.korean.go.kr/search/searchResult")
        .expect("constant dictionary URL");
    url.query_pairs_mut()
        .append_pair("nation", "eng")
        .append_pair("query", term);
    url.into()
}

/// Compose Hangul jamo sequences (NFD input) into syllables so they match
/// the NFC headwords stored in packs. Non-Hangul stretches pass through.
fn compose_hangul(text: &str) -> String {
    let mut out: Vec<char> = Vec::with_capacity(text.len());
    for ch in text.chars() {
        let code = ch as u32;
        // Trailing jamo (jongseong) extend the last composed syllable.
        if (0x11A8..=0x11C2).contains(&code) {
            if let Some(last) = out.last_mut() {
                let base = *last as u32;
                if (0xAC00..=0xD7A3).contains(&base) && (base - 0xAC00).is_multiple_of(28) {
                    if let Ok(composed) = char::try_from(base + (code - 0x11A7)) {
                        *last = composed;
                        continue;
                    }
                }
            }
        }
        // Vowel jamo extend a syllable that has no trailing yet: either a
        // bare leading jamo or an already-composed syllable.
        if (0x1161..=0x11A7).contains(&code) {
            if let Some(last) = out.last_mut() {
                let base = *last as u32;
                let syllable = if (0x1100..=0x1112).contains(&base) {
                    Some(0xAC00 + (base - 0x1100) * 588)
                } else if (0xAC00..=0xD7A3).contains(&base) && (base - 0xAC00).is_multiple_of(28) {
                    Some(base)
                } else {
                    None
                };
                if let Some(syllable) = syllable {
                    let vowel = (code - 0x1161) * 28;
                    if let Ok(composed) = char::try_from(syllable + vowel) {
                        *last = composed;
                        continue;
                    }
                }
            }
        }
        out.push(ch);
    }
    out.into_iter().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture_pack(directory: &Path) -> PathBuf {
        let path = directory.join("pack.sqlite3");
        let connection = Connection::open(&path).unwrap();
        connection
            .execute_batch(
                "CREATE TABLE entries(
                   entry_id INTEGER PRIMARY KEY, headword TEXT NOT NULL, pos TEXT NOT NULL,
                   hanja TEXT, homonym_number TEXT, lexical_unit TEXT,
                   vocabulary_level TEXT, semantic_category TEXT,
                   subject_category TEXT, annotation TEXT);
                 CREATE TABLE senses(
                   entry_id INTEGER NOT NULL, sense_index INTEGER NOT NULL,
                   ko_definition TEXT, en_gloss TEXT, en_lemma TEXT);
                 INSERT INTO entries VALUES (1, '학교', 'Noun', '學校', '1', '단어', '초급', NULL, NULL, NULL);
                 INSERT INTO entries VALUES (2, '먹다', 'Verb', NULL, '1', '단어', '초급', NULL, NULL, NULL);
                 INSERT INTO senses VALUES (1, 0, '사람을 교육시키기 위해 마련된 곳.', 'school', 'school');
                 INSERT INTO senses VALUES (1, 1, '기관을 비유적으로.', NULL, 'academy');
                 INSERT INTO senses VALUES (2, 0, '무엇을 입에 넣어 씹어서 넘기다.', 'to eat', 'eat');",
            )
            .unwrap();
        path
    }

    #[test]
    fn looks_up_entries_with_hanja_and_gloss_fallback() {
        let directory = std::env::temp_dir().join(format!(
            "sori-dict-pack-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&directory).unwrap();
        let path = fixture_pack(&directory);

        let school = lookup_in_pack(&path, "학교").unwrap();
        assert_eq!(school.len(), 2);
        assert_eq!(school[0].term, "학교");
        assert_eq!(school[0].part_of_speech, "Noun");
        assert_eq!(school[0].text, "school");
        assert_eq!(school[0].hanja.as_deref(), Some("學校"));
        // Second sense has no English gloss; the lemma becomes the text.
        assert_eq!(school[1].text, "academy");
        assert!(school[0].source_url.contains("krdict.korean.go.kr"));

        // Decomposed (NFD) input composes to the stored NFC headword.
        let decomposed: String = "학교"
            .chars()
            .flat_map(|ch| {
                let code = ch as u32;
                let syllable = code - 0xAC00;
                let lead = char::from_u32(0x1100 + syllable / 588).unwrap();
                let vowel = char::from_u32(0x1161 + (syllable % 588) / 28).unwrap();
                let trail = syllable % 28;
                let mut parts = vec![lead, vowel];
                if trail > 0 {
                    parts.push(char::from_u32(0x11A7 + trail).unwrap());
                }
                parts
            })
            .collect();
        assert_eq!(lookup_in_pack(&path, &decomposed).unwrap().len(), 2);

        let missing = lookup_in_pack(&path, "없는단어").unwrap();
        assert!(missing.is_empty());

        let absent = lookup_in_pack(&directory.join("absent.sqlite3"), "학교");
        assert!(absent.is_err(), "missing pack file must be an error");

        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn composes_decomposed_hangul() {
        assert_eq!(compose_hangul("한"), "한");
        assert_eq!(compose_hangul("한국"), "한국");
        assert_eq!(compose_hangul("교"), "교");
        assert_eq!(compose_hangul("abc학교xyz"), "abc학교xyz");
    }
}
