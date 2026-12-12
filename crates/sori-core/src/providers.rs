use rusqlite::{Connection, OptionalExtension};

/// Built-in offline dictionary provider id.
pub const BUILT_IN_PROVIDER: &str = "offline";
const KNOWN_PROVIDERS: [&str; 2] = ["offline", "offline:en-wiktionary"];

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

/// Provider priority order and enabled set. All lookup providers are
/// offline packs now; the order is the saved list sanitized to valid
/// provider ids (stale ids from removed providers drop out), with the
/// built-in appended when missing. Without a saved order both bundled
/// packs are enabled, KRDict built-in first and the English Wiktionary
/// pack as fallback. (The legacy single-provider `analysis_dictionary`
/// setting is no longer read.)
pub fn provider_settings(db: &Connection) -> Result<ProviderSettings, String> {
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
        vec![BUILT_IN_PROVIDER.into(), "offline:en-wiktionary".into()]
    };
    let stored_enabled = read_setting(db, "analysis_dictionary_enabled")?;
    let mut enabled = if stored_enabled.is_some() {
        deduped(
            parse_provider_list(stored_enabled)
                .into_iter()
                .filter(|id| order.contains(id))
                .collect(),
        )
    } else {
        order.clone()
    };
    if enabled.is_empty() {
        if let Some(first) = order.first() {
            enabled.push(first.clone());
        }
    }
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
    fn defaults_to_both_bundled_packs_and_ignores_legacy_choices() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        // Never configured: both bundled packs enabled, KRDict first.
        let settings = provider_settings(&db).unwrap();
        assert_eq!(
            settings.order,
            vec!["offline".to_string(), "offline:en-wiktionary".to_string()]
        );
        assert_eq!(
            settings.enabled,
            vec!["offline".to_string(), "offline:en-wiktionary".to_string()]
        );
        // Legacy single-provider choices (Wiktionary/KRDict online) no
        // longer have any effect.
        for legacy in ["wiktionary", "krdict"] {
            write_setting(&db, "analysis_dictionary", legacy).unwrap();
            let settings = provider_settings(&db).unwrap();
            assert_eq!(
                settings.order,
                vec!["offline".to_string(), "offline:en-wiktionary".to_string()],
                "legacy {legacy}"
            );
            assert_eq!(
                settings.enabled,
                vec!["offline".to_string(), "offline:en-wiktionary".to_string()],
                "legacy {legacy}"
            );
        }
    }

    #[test]
    fn save_provider_order_persists_and_validates() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch(include_str!("schema.sql")).unwrap();
        save_provider_order(
            &mut db,
            &["offline:en-wiktionary".into(), "offline".into()],
            &["offline:en-wiktionary".into()],
        )
        .unwrap();
        let settings = provider_settings(&db).unwrap();
        assert_eq!(settings.order, vec!["offline:en-wiktionary", "offline"]);
        assert_eq!(settings.enabled, vec!["offline:en-wiktionary"]);
        for invalid in ["bogus", "wiktionary", "krdict"] {
            assert!(
                save_provider_order(&mut db, &[invalid.into()], &[]).is_err(),
                "provider {invalid} is not valid"
            );
        }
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
        save_provider_order(&mut db, &["offline".into()], &["offline".into()]).unwrap();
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
