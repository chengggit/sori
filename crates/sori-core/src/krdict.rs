use crate::dictionary::{clean_hanja, Definition};
use reqwest::blocking::Client;
use rusqlite::{Connection, OptionalExtension};
use std::io::Read;
use std::sync::OnceLock;
use std::time::Duration;

static CLIENT: OnceLock<Result<Client, String>> = OnceLock::new();

/// Built-in offline dictionary provider id.
pub const BUILT_IN_PROVIDER: &str = "offline";
const KNOWN_PROVIDERS: [&str; 3] = ["offline", "wiktionary", "krdict"];

fn read_setting(db: &Connection, key: &str) -> Result<Option<String>, String> {
    db.query_row(
        "SELECT value FROM app_settings WHERE key=?1",
        [key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}

fn write_setting(db: &Connection, key: &str, value: &str) -> Result<(), String> {
    db.execute(
        "INSERT INTO app_settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        [key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn valid_provider(id: &str) -> bool {
    KNOWN_PROVIDERS.contains(&id)
        || id.strip_prefix("offline:").is_some_and(|pack| {
            !pack.is_empty()
                && pack
                    .chars()
                    .all(|ch| ch.is_ascii_alphanumeric() || ch == '-')
        })
}

fn parse_provider_list(raw: Option<String>) -> Vec<String> {
    let Some(raw) = raw else { return Vec::new() };
    serde_json::from_str::<Vec<String>>(&raw)
        .unwrap_or_default()
        .into_iter()
        .filter(|id| valid_provider(id))
        .collect()
}

fn deduped(mut ids: Vec<String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    ids.retain(|id| seen.insert(id.clone()));
    ids
}

pub fn read_key(db: &Connection) -> Result<Option<String>, String> {
    read_setting(db, "krdict_api_key")
}

pub struct ProviderSettings {
    pub key: Option<String>,
    pub order: Vec<String>,
    pub enabled: Vec<String>,
}

/// Provider priority order and enabled set. Derived from the legacy single
/// `analysis_dictionary` choice when no explicit order has been saved: a
/// stored choice stays first and enabled, otherwise only the built-in
/// dictionary is enabled — online providers are opt-in.
pub fn provider_settings(db: &Connection) -> Result<ProviderSettings, String> {
    let key = read_key(db)?;
    let legacy = read_setting(db, "analysis_dictionary")?;
    let stored_order = read_setting(db, "analysis_dictionary_order")?;
    let order = if stored_order.is_some() {
        let mut order = deduped(parse_provider_list(stored_order));
        for known in KNOWN_PROVIDERS {
            if !order.iter().any(|id| id == known) {
                order.push(known.to_string());
            }
        }
        order
    } else {
        match legacy.as_deref() {
            Some("krdict") if key.is_some() => {
                vec![
                    "krdict".into(),
                    BUILT_IN_PROVIDER.into(),
                    "wiktionary".into(),
                ]
            }
            Some("wiktionary") => vec![
                "wiktionary".into(),
                BUILT_IN_PROVIDER.into(),
                "krdict".into(),
            ],
            _ => vec![
                BUILT_IN_PROVIDER.into(),
                "wiktionary".into(),
                "krdict".into(),
            ],
        }
    };
    let stored_enabled = read_setting(db, "analysis_dictionary_enabled")?;
    let enabled = if stored_enabled.is_some() {
        deduped(
            parse_provider_list(stored_enabled)
                .into_iter()
                .filter(|id| order.contains(id))
                .collect(),
        )
    } else {
        // An explicit legacy choice stays enabled with the built-in as its
        // fallback; KRDict also keeps Wiktionary behind it, matching the
        // fallback behavior those installs had before the priority list.
        let mut enabled: Vec<String> = Vec::new();
        match legacy.as_deref() {
            Some("krdict") if key.is_some() => {
                enabled.push("krdict".into());
                enabled.push("wiktionary".into());
            }
            Some("wiktionary") => enabled.push("wiktionary".into()),
            _ => {}
        }
        if !enabled.iter().any(|id| id == BUILT_IN_PROVIDER) {
            enabled.push(BUILT_IN_PROVIDER.into());
        }
        enabled.retain(|id| order.contains(id));
        enabled
    };
    Ok(ProviderSettings {
        key,
        order,
        enabled,
    })
}

pub fn save_provider_order(
    db: &mut Connection,
    order: &[String],
    enabled: &[String],
) -> Result<(), String> {
    if order.iter().any(|id| !valid_provider(id)) || enabled.iter().any(|id| !valid_provider(id)) {
        return Err("Unknown dictionary provider.".into());
    }
    let order = deduped(order.to_vec());
    let enabled: Vec<String> = deduped(
        enabled
            .iter()
            .filter(|id| order.contains(id))
            .cloned()
            .collect(),
    );
    let transaction = db.transaction().map_err(|e| e.to_string())?;
    write_setting(
        &transaction,
        "analysis_dictionary_order",
        &serde_json::to_string(&order).map_err(|e| e.to_string())?,
    )?;
    write_setting(
        &transaction,
        "analysis_dictionary_enabled",
        &serde_json::to_string(&enabled).map_err(|e| e.to_string())?,
    )?;
    transaction.commit().map_err(|e| e.to_string())
}

fn set_provider_enabled(db: &Connection, provider: &str, enable: bool) -> Result<(), String> {
    // Only the saved order tracks enablement; with no saved order the
    // derived defaults already reflect key presence.
    let Some(raw) = read_setting(db, "analysis_dictionary_enabled")? else {
        return Ok(());
    };
    let mut enabled = deduped(parse_provider_list(Some(raw)));
    if enable {
        if !enabled.iter().any(|id| id == provider) {
            enabled.push(provider.to_string());
        }
    } else {
        enabled.retain(|id| id != provider);
    }
    write_setting(
        db,
        "analysis_dictionary_enabled",
        &serde_json::to_string(&enabled).map_err(|e| e.to_string())?,
    )
}

pub fn save_key(db: &Connection, input: &str) -> Result<String, String> {
    let key = input.trim();
    if key.len() != 32 || !key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("KRDict keys must contain 32 hexadecimal characters.".into());
    }
    #[cfg(unix)]
    if let Some(path) = db
        .path()
        .filter(|path| !path.is_empty() && *path != ":memory:")
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
            .map_err(|_| "Could not protect the local API key settings.")?;
    }
    let key = key.to_owned();
    db.execute("INSERT INTO app_settings(key,value) VALUES('krdict_api_key',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [&key])
        .map_err(|e| e.to_string())?;
    set_provider_enabled(db, "krdict", true)?;
    Ok(key)
}

pub fn remove_key(db: &mut Connection) -> Result<(), String> {
    let transaction = db.transaction().map_err(|e| e.to_string())?;
    transaction
        .execute("DELETE FROM app_settings WHERE key='krdict_api_key'", [])
        .map_err(|e| e.to_string())?;
    if read_setting(&transaction, "analysis_dictionary_order")?.is_some() {
        let mut enabled = provider_settings(&transaction)?.enabled;
        enabled.retain(|id| id != "krdict");
        let enabled_json = serde_json::to_string(&enabled).map_err(|e| e.to_string())?;
        write_setting(&transaction, "analysis_dictionary_enabled", &enabled_json)?;
    }
    transaction.commit().map_err(|e| e.to_string())
}

/// Only accept canonical entry links emitted by this provider.
pub fn is_source_url(url: &str) -> bool {
    url.strip_prefix("https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo=")
        .is_some_and(|code| !code.is_empty() && code.bytes().all(|byte| byte.is_ascii_digit()))
}

pub fn lookup(term: &str, key: &str) -> Result<Vec<Definition>, String> {
    let term = term.trim();
    if term.is_empty() || term.chars().count() > 100 || term.chars().any(char::is_control) {
        return Err("Enter a word of up to 100 characters.".into());
    }
    let client = CLIENT
        .get_or_init(|| {
            Client::builder()
                .timeout(Duration::from_secs(15))
                .redirect(reqwest::redirect::Policy::none())
                .user_agent("Sori/0.1 (Korean dictionary lookup)")
                .build()
                .map_err(|_| "Could not initialize KRDict networking.".into())
        })
        .as_ref()
        .map_err(Clone::clone)?;
    let mut url = url::Url::parse("https://krdict.korean.go.kr/api/search").unwrap();
    url.query_pairs_mut().extend_pairs([
        ("key", key),
        ("q", term),
        ("part", "word"),
        ("advanced", "y"),
        ("method", "exact"),
        ("translated", "y"),
        ("trans_lang", "1"),
        ("num", "100"),
    ]);
    let response = client
        .get(url)
        .send()
        .map_err(|_| "Could not reach KRDict. Check your connection and retry.")?;
    if !response.status().is_success() {
        return Err("KRDict is temporarily unavailable. Try again later.".into());
    }
    let mut bytes = Vec::new();
    response
        .take(1024 * 1024 + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "Could not read the KRDict response.")?;
    if bytes.len() > 1024 * 1024 {
        return Err("The KRDict response exceeded the size limit.".into());
    }
    parse(
        term,
        std::str::from_utf8(&bytes).map_err(|_| "KRDict returned invalid text.")?,
    )
}

fn child_text(node: roxmltree::Node<'_, '_>, name: &str) -> String {
    node.children()
        .find(|child| child.has_tag_name(name))
        .map(|child| {
            child
                .descendants()
                .filter(|node| node.is_text())
                .filter_map(|node| node.text())
                .collect::<String>()
                .trim()
                .to_owned()
        })
        .unwrap_or_default()
}

fn normalized(word: &str) -> String {
    word.replace(['^', '-'], "")
}

fn parse(term: &str, xml: &str) -> Result<Vec<Definition>, String> {
    let document =
        roxmltree::Document::parse(xml).map_err(|_| "KRDict returned an invalid response.")?;
    let root = document.root_element();
    if root.has_tag_name("error") {
        return Err(match child_text(root, "error_code").as_str() {
            "020" => "KRDict rejected this API key. Replace it in Settings.",
            "021" => "The KRDict API key is temporarily disabled.",
            "010" => "The KRDict daily request limit has been reached.",
            _ => "KRDict could not complete this lookup. Try again later.",
        }
        .into());
    }
    if !root.has_tag_name("channel") {
        return Err("KRDict returned an invalid response.".into());
    }
    let mut definitions = Vec::new();
    for item in root.children().filter(|child| child.has_tag_name("item")) {
        let word = child_text(item, "word");
        if normalized(&word) != normalized(term) {
            continue;
        }
        let code = child_text(item, "target_code");
        if code.is_empty() || !code.bytes().all(|byte| byte.is_ascii_digit()) {
            continue;
        }
        let source_url =
            format!("https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo={code}");
        let hanja = clean_hanja(&child_text(item, "origin"));
        let part_of_speech = child_text(item, "pos");
        for sense in item.children().filter(|child| child.has_tag_name("sense")) {
            let korean = child_text(sense, "definition");
            let translation = sense
                .children()
                .filter(|child| child.has_tag_name("translation"))
                .find(|child| {
                    matches!(
                        child_text(*child, "trans_lang").as_str(),
                        "" | "영어" | "English" | "en" | "1"
                    )
                });
            let english = translation
                .map(|node| {
                    let word = child_text(node, "trans_word");
                    let meaning = child_text(node, "trans_dfn");
                    [word, meaning]
                        .into_iter()
                        .filter(|text| !text.is_empty())
                        .collect::<Vec<_>>()
                        .join(" — ")
                })
                .unwrap_or_default();
            let text = if english.is_empty() { korean } else { english };
            if text.is_empty() {
                continue;
            }
            let definition = Definition {
                term: term.into(),
                part_of_speech: part_of_speech.clone(),
                text,
                source_url: source_url.clone(),
                hanja: hanja.clone(),
                custom: false,
                note: None,
            };
            if !definitions.contains(&definition) {
                definitions.push(definition);
            }
        }
    }
    Ok(definitions)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parses_exact_entries_english_cdata_hanja_and_korean_fallback() {
        let xml = r#"<channel><total>2</total><item><target_code>1234</target_code><word>학교</word><origin>學校</origin><pos>명사</pos>
        <sense><definition>공부하는 곳.</definition><translation><trans_lang>영어</trans_lang><trans_word>school</trans_word><trans_dfn><![CDATA[A place for learning & teaching.]]></trans_dfn></translation></sense>
        <sense><definition>한국어 뜻풀이.</definition><translation><trans_lang>일본어</trans_lang><trans_word>学校</trans_word></translation></sense>
        </item><item><target_code>5678</target_code><word>대학교</word><pos>명사</pos><sense><definition>다른 단어.</definition></sense></item></channel>"#;
        let definitions = parse("학교", xml).unwrap();
        assert_eq!(definitions.len(), 2);
        assert_eq!(definitions[0].term, "학교");
        assert_eq!(definitions[0].hanja.as_deref(), Some("學校"));
        assert_eq!(definitions[0].part_of_speech, "명사");
        assert_eq!(
            definitions[0].text,
            "school — A place for learning & teaching."
        );
        assert_eq!(definitions[1].text, "한국어 뜻풀이.");
        assert_eq!(
            definitions[0].source_url,
            "https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo=1234"
        );
        assert!(!definitions[0].custom);
        assert!(parse("모르는말", xml).unwrap().is_empty());
        assert!(parse("말", "<channel><total>0</total></channel>")
            .unwrap()
            .is_empty());
    }
    #[test]
    fn rejects_xml_errors_and_does_not_echo_server_messages() {
        for (code, message) in [
            ("020", "Replace it in Settings"),
            ("021", "disabled"),
            ("010", "limit"),
        ] {
            let xml = format!(
                "<error><error_code>{code}</error_code><message>do not echo keys</message></error>"
            );
            let error = parse("학교", &xml).unwrap_err();
            assert!(error.contains(message));
            assert!(!error.contains("echo keys"));
        }
        assert!(parse("학교", "<channel>").is_err());
        assert!(parse("학교", "<html>Oops</html>").is_err());
        assert!(parse(
            "학교",
            "<!DOCTYPE channel [<!ENTITY example 'external'>]><channel>&example;</channel>"
        )
        .is_err());
    }
    #[test]
    fn provider_order_defaults_to_built_in_and_migrates_legacy_choice() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        // Never configured: built-in dictionary leads, KRDict disabled
        // until a key exists.
        let settings = provider_settings(&db).unwrap();
        assert_eq!(settings.key, None);
        assert_eq!(
            settings.order,
            vec![
                "offline".to_string(),
                "wiktionary".to_string(),
                "krdict".to_string()
            ]
        );
        // Online dictionaries are opt-in: only the built-in starts enabled.
        assert_eq!(settings.enabled, vec!["offline".to_string()]);
        // An explicit legacy Wiktionary choice stays first and enabled.
        write_setting(&db, "analysis_dictionary", "wiktionary").unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec![
                "wiktionary".to_string(),
                "offline".to_string(),
                "krdict".to_string()
            ]
        );
        assert_eq!(
            settings.enabled,
            vec!["wiktionary".to_string(), "offline".to_string()]
        );
        // An explicit legacy KRDict choice (with key) stays first too.
        let key = "0123456789ABCDEF0123456789ABCDEF";
        save_key(&db, key).unwrap();
        write_setting(&db, "analysis_dictionary", "krdict").unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec![
                "krdict".to_string(),
                "offline".to_string(),
                "wiktionary".to_string()
            ]
        );
        assert_eq!(
            settings.enabled,
            vec![
                "krdict".to_string(),
                "wiktionary".to_string(),
                "offline".to_string()
            ]
        );
    }

    #[test]
    fn save_provider_order_persists_and_filters_enabled_to_order() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        save_provider_order(
            &mut db,
            &["krdict".into(), "offline".into()],
            &["offline".into(), "wiktionary".into()],
        )
        .unwrap();
        let settings = provider_settings(&db).unwrap();
        let (order, enabled) = (settings.order, settings.enabled);
        assert_eq!(order, vec!["krdict", "offline", "wiktionary"]);
        assert_eq!(
            enabled,
            vec!["offline"],
            "enabled is limited to the saved order"
        );
        assert!(
            save_provider_order(&mut db, &["bogus".into()], &[]).is_err(),
            "unknown provider ids are rejected"
        );
    }

    #[test]
    fn persists_provider_and_key_and_removal_reverts_to_wiktionary() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        assert!(
            !provider_settings(&db)
                .unwrap()
                .enabled
                .iter()
                .any(|id| id == "krdict"),
            "KRDict starts disabled without a key"
        );
        for invalid in [
            "",
            "1234",
            "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
            "0000000000000000000000000000000?",
        ] {
            assert!(save_key(&db, invalid).is_err());
        }
        let key = "0123456789ABCDEF0123456789ABCDEF";
        assert_eq!(save_key(&db, &format!(" {} ", key)).unwrap(), key);
        save_provider_order(
            &mut db,
            &["krdict".into(), "offline".into(), "wiktionary".into()],
            &["krdict".into(), "offline".into()],
        )
        .unwrap();
        assert_eq!(
            provider_settings(&db).unwrap().order[0],
            "krdict",
            "saved order puts KRDict first"
        );
        assert!(save_provider_order(&mut db, &["invalid".into()], &[]).is_err());
        db.execute(
            "INSERT INTO app_settings(key,value) VALUES('other_setting','unchanged')",
            [],
        )
        .unwrap();
        remove_key(&mut db).unwrap();
        let settings = provider_settings(&db).unwrap();
        let removed_key = settings.key;
        let enabled = settings.enabled;
        assert_eq!(removed_key, None);
        assert!(
            !enabled.iter().any(|id| id == "krdict"),
            "removing the key disables KRDict"
        );
        assert_eq!(
            db.query_row(
                "SELECT value FROM app_settings WHERE key='other_setting'",
                [],
                |row| row.get::<_, String>(0)
            )
            .unwrap(),
            "unchanged"
        );
    }
}
