use rusqlite::{Connection, OptionalExtension};

/// Built-in offline dictionary provider id.
pub const BUILT_IN_PROVIDER: &str = "offline";
const KNOWN_PROVIDERS: [&str; 2] = ["offline", "wiktionary"];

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

pub struct ProviderSettings {
    pub order: Vec<String>,
    pub enabled: Vec<String>,
}

/// Provider priority order and enabled set. Derived from the legacy single
/// `analysis_dictionary` choice when no explicit order has been saved: a
/// stored Wiktionary choice stays first and enabled, otherwise only the
/// built-in dictionary is enabled — online providers are opt-in. (A legacy
/// KRDict choice lands on the built-in first: same source dictionary.)
pub fn provider_settings(db: &Connection) -> Result<ProviderSettings, String> {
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
    } else if legacy.as_deref() == Some("wiktionary") {
        vec!["wiktionary".into(), BUILT_IN_PROVIDER.into()]
    } else {
        vec![BUILT_IN_PROVIDER.into(), "wiktionary".into()]
    };
    let stored_enabled = read_setting(db, "analysis_dictionary_enabled")?;
    let enabled = if stored_enabled.is_some() {
        deduped(
            parse_provider_list(stored_enabled)
                .into_iter()
                .filter(|id| order.contains(id))
                .collect(),
        )
    } else if legacy.as_deref() == Some("wiktionary") {
        vec!["wiktionary".into(), BUILT_IN_PROVIDER.into()]
            .into_iter()
            .filter(|id| order.contains(id))
            .collect()
    } else {
        vec![BUILT_IN_PROVIDER.into()]
    };
    Ok(ProviderSettings { order, enabled })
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

/// Only accept canonical entry links emitted by this provider.
pub fn is_source_url(url: &str) -> bool {
    url.strip_prefix("https://krdict.korean.go.kr/eng/dicSearch/SearchView?ParaWordNo=")
        .is_some_and(|code| !code.is_empty() && code.bytes().all(|byte| byte.is_ascii_digit()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn provider_order_defaults_to_built_in_and_migrates_legacy_choice() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        // Never configured: built-in dictionary leads and is the only
        // enabled provider — online dictionaries are opt-in.
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec!["offline".to_string(), "wiktionary".to_string()]
        );
        assert_eq!(settings.enabled, vec!["offline".to_string()]);
        // An explicit legacy Wiktionary choice stays first and enabled.
        write_setting(&db, "analysis_dictionary", "wiktionary").unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec!["wiktionary".to_string(), "offline".to_string()]
        );
        assert_eq!(
            settings.enabled,
            vec!["wiktionary".to_string(), "offline".to_string()]
        );
        // A stale legacy KRDict choice (provider removed) is ignored and
        // lands on the built-in first, like a fresh install.
        write_setting(&db, "analysis_dictionary", "krdict").unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec!["offline".to_string(), "wiktionary".to_string()]
        );
        assert_eq!(settings.enabled, vec!["offline".to_string()]);
    }

    #[test]
    fn save_provider_order_persists_and_validates() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        save_provider_order(
            &mut db,
            &["wiktionary".into(), "offline".into()],
            &["offline".into()],
        )
        .unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(settings.order, vec!["wiktionary", "offline"]);
        assert_eq!(settings.enabled, vec!["offline"]);
        assert!(
            save_provider_order(&mut db, &["bogus".into()], &[]).is_err(),
            "unknown provider ids are rejected"
        );
        assert!(
            save_provider_order(&mut db, &["krdict".into()], &[]).is_err(),
            "the removed online KRDict provider is no longer valid"
        );
    }

    #[test]
    fn saved_order_does_not_touch_other_settings() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        db.execute(
            "INSERT INTO app_settings(key,value) VALUES('other_setting','unchanged')",
            [],
        )
        .unwrap();
        save_provider_order(
            &mut db,
            &["offline".into(), "wiktionary".into()],
            &["offline".into()],
        )
        .unwrap();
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
