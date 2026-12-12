use std::{
    collections::BTreeMap,
    path::{Path, PathBuf},
    sync::OnceLock,
};

use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use url::Url;

use crate::dictionary::Definition;

static BUNDLED_DICTIONARIES: OnceLock<PathBuf> = OnceLock::new();
static USER_DICTIONARIES: OnceLock<PathBuf> = OnceLock::new();

/// Directories holding dictionary packs: the bundled (read-only) packs and
/// downloaded user packs. Set once at startup. User packs win on id clashes.
pub fn init(bundled: PathBuf, user: PathBuf) -> Result<(), String> {
    if BUNDLED_DICTIONARIES.get().is_some() {
        return Ok(());
    }
    BUNDLED_DICTIONARIES
        .set(bundled)
        .map_err(|_| "Dictionaries were already initialized.".to_string())?;
    USER_DICTIONARIES
        .set(user)
        .map_err(|_| "Dictionaries were already initialized.".to_string())
}

const DEFAULT_PACK_ID: &str = "krdict-basic";
const DEFAULT_MANIFEST: &str = "krdict-basic.json";

#[derive(Debug, Serialize)]
pub struct PackInfo {
    pub id: String,
    pub version: Option<String>,
    pub entries: Option<i64>,
    pub source: Option<String>,
    pub license: Option<String>,
    pub bundled: bool,
}

fn pack_file_name(id: &str) -> Option<String> {
    if id.is_empty() || !id.chars().all(|ch| ch.is_ascii_alphanumeric() || ch == '-') {
        return None;
    }
    Some(format!("{id}.sqlite3"))
}

fn resolve_pack(id: &str) -> Result<PathBuf, String> {
    let file = pack_file_name(id).ok_or_else(|| format!("Unknown dictionary pack: {id}"))?;
    let candidates = [
        USER_DICTIONARIES.get().map(|dir| dir.join(&file)),
        BUNDLED_DICTIONARIES.get().map(|dir| dir.join(&file)),
    ];
    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() {
            return Ok(candidate);
        }
    }
    Err(format!("Offline dictionary pack '{id}' is not installed."))
}

/// Look up a term by provider id: `offline` (built-in pack) or
/// `offline:<pack-id>` (a downloaded pack).
pub fn lookup_provider(provider: &str, term: &str) -> Result<Vec<Definition>, String> {
    let id = if provider == "offline" {
        DEFAULT_PACK_ID
    } else if let Some(id) = provider.strip_prefix("offline:") {
        id
    } else {
        return Err("Unknown dictionary provider.".into());
    };
    let path = resolve_pack(id)?;
    lookup_in_pack_with(&path, term, &|headword| source_url_for(id, headword))
}

fn read_meta(path: &Path) -> BTreeMap<String, String> {
    let mut meta = BTreeMap::new();
    let Ok(connection) = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
    ) else {
        return meta;
    };
    let Ok(mut statement) = connection.prepare("SELECT key, value FROM meta") else {
        return meta;
    };
    let rows = statement.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    });
    if let Ok(rows) = rows {
        for row in rows.flatten() {
            meta.insert(row.0, row.1);
        }
    }
    meta
}

fn scan_packs_in(directory: &Path, bundled: bool, into: &mut BTreeMap<String, PackInfo>) {
    let Ok(entries) = std::fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("sqlite3") {
            continue;
        }
        let Some(stem) = path.file_stem().and_then(|stem| stem.to_str()) else {
            continue;
        };
        let meta = read_meta(&path);
        let id = meta
            .get("pack_id")
            .cloned()
            .unwrap_or_else(|| stem.to_string());
        into.insert(
            id.clone(),
            PackInfo {
                entries: meta.get("entries").and_then(|value| value.parse().ok()),
                version: meta.get("version").cloned(),
                source: meta.get("source").cloned(),
                license: meta.get("license").cloned(),
                bundled,
                id,
            },
        );
    }
}

fn installed_packs_in(bundled: Option<&Path>, user: Option<&Path>) -> Vec<PackInfo> {
    let mut packs = BTreeMap::new();
    // Bundled first so user copies win on duplicate ids.
    if let Some(directory) = bundled {
        scan_packs_in(directory, true, &mut packs);
    }
    if let Some(directory) = user {
        scan_packs_in(directory, false, &mut packs);
    }
    packs.into_values().collect()
}

/// All installed packs (bundled plus downloaded), sorted by pack id.
pub fn installed_packs() -> Vec<PackInfo> {
    installed_packs_in(
        BUNDLED_DICTIONARIES.get().map(PathBuf::as_path),
        USER_DICTIONARIES.get().map(PathBuf::as_path),
    )
}

/// Version and entry count of the bundled pack, from its manifest, when the
/// dictionaries directory has been initialized and the manifest is readable.
pub fn manifest_info() -> Option<(String, i64)> {
    let path = BUNDLED_DICTIONARIES.get()?.join(DEFAULT_MANIFEST);
    let manifest: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).ok()?).ok()?;
    Some((
        manifest.get("version")?.as_str()?.to_string(),
        manifest.get("entries")?.as_i64()?,
    ))
}

#[cfg(test)]
pub fn lookup_in_pack(path: &Path, term: &str) -> Result<Vec<Definition>, String> {
    lookup_in_pack_with(path, term, &search_url)
}

fn lookup_in_pack_with(
    path: &Path,
    term: &str,
    make_source_url: &dyn Fn(&str) -> String,
) -> Result<Vec<Definition>, String> {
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
            source_url: make_source_url(&headword),
            text,
            hanja,
            custom: false,
            note: None,
        });
    }
    Ok(definitions)
}

/// Source-entry URL for a definition, by pack: the Wiktionary pack links
/// to the Wiktionary entry it came from; other packs use the KRDict
/// English search for the headword.
fn source_url_for(pack_id: &str, term: &str) -> String {
    if pack_id == "en-wiktionary" {
        crate::dictionary::source_url(term)
    } else {
        search_url(term)
    }
}

fn search_url(term: &str) -> String {
    // The old /search/searchResult path no longer exists (404); the
    // English dicMarinerSearch endpoint is the working desktop entry point.
    let mut url = Url::parse("https://krdict.korean.go.kr/eng/dicMarinerSearch/search")
        .expect("constant dictionary URL");
    url.query_pairs_mut().append_pair("mainSearchWord", term);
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
        assert_eq!(
            school[0].source_url,
            "https://krdict.korean.go.kr/eng/dicMarinerSearch/search?mainSearchWord=%ED%95%99%EA%B5%90"
        );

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
    fn installed_packs_lists_bundled_and_user_packs_with_user_winning() {
        let directory = std::env::temp_dir().join(format!(
            "sori-dict-packs-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let bundled_dir = directory.join("bundled");
        let user_dir = directory.join("user");
        std::fs::create_dir_all(&bundled_dir).unwrap();
        std::fs::create_dir_all(&user_dir).unwrap();
        let make_pack = |path: &Path, version: &str, entries: i64| {
            let connection = Connection::open(path).unwrap();
            connection
                .execute_batch(
                    "CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);
                     CREATE TABLE entries(entry_id INTEGER PRIMARY KEY, headword TEXT NOT NULL);
                     CREATE TABLE senses(entry_id INTEGER NOT NULL, sense_index INTEGER NOT NULL, en_gloss TEXT);",
                )
                .unwrap();
            for (key, value) in [
                ("pack_format", "1"),
                ("pack_id", path.file_stem().unwrap().to_str().unwrap()),
                ("version", version),
                ("entries", &entries.to_string()),
                ("source", "test source"),
                ("license", "CC BY-SA"),
            ] {
                connection
                    .execute("INSERT INTO meta VALUES (?1, ?2)", [key, value])
                    .unwrap();
            }
        };
        make_pack(&bundled_dir.join("krdict-basic.sqlite3"), "2026-11", 54134);
        make_pack(&user_dir.join("en-wiktionary.sqlite3"), "2026-10", 53216);
        make_pack(&user_dir.join("krdict-basic.sqlite3"), "2099-01", 1);

        let packs = installed_packs_in(Some(&bundled_dir), Some(&user_dir));
        assert_eq!(packs.len(), 2);
        let downloaded = &packs[0];
        assert_eq!(downloaded.id, "en-wiktionary");
        assert_eq!(downloaded.version.as_deref(), Some("2026-10"));
        assert_eq!(downloaded.entries, Some(53216));
        assert!(!downloaded.bundled);
        let overridden = &packs[1];
        assert_eq!(overridden.id, "krdict-basic");
        assert_eq!(
            overridden.version.as_deref(),
            Some("2099-01"),
            "user copy wins"
        );
        assert!(!overridden.bundled);

        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn source_urls_match_the_pack_source() {
        assert_eq!(
            source_url_for("en-wiktionary", "학교"),
            "https://en.wiktionary.org/wiki/%ED%95%99%EA%B5%90#Korean"
        );
        assert_eq!(
            source_url_for("krdict-basic", "학교"),
            "https://krdict.korean.go.kr/eng/dicMarinerSearch/search?mainSearchWord=%ED%95%99%EA%B5%90"
        );
    }

    #[test]
    fn composes_decomposed_hangul() {
        assert_eq!(compose_hangul("한"), "한");
        assert_eq!(compose_hangul("한국"), "한국");
        assert_eq!(compose_hangul("교"), "교");
        assert_eq!(compose_hangul("abc학교xyz"), "abc학교xyz");
    }
}
