//! Rust domain core for the Electron app.
//!
//! Domain services and a JSON command dispatcher for the napi-rs addon.

mod bridge;
mod db;
mod dictionary;
mod dictionary_pack;
mod document_import;
mod documents;
mod library_jobs;
mod library_service;
mod nlp;
mod process;
mod progress;
mod providers;
mod review_filter;
mod subtitles;
mod video_library;
mod video_transcript;
mod vocabulary;
mod youtube;
mod youtube_transcript;

use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, OnceLock},
};

use serde_json::{json, Value};

use crate::library_service::LibraryService;

static ANALYZER: OnceLock<Mutex<nlp::KoreanAnalyzer>> = OnceLock::new();
static LIBRARY: OnceLock<Mutex<LibraryService>> = OnceLock::new();
// Serialize thumbnail writers without blocking library reads or mutations.
static THUMBNAIL_JOB: Mutex<()> = Mutex::new(());

/// Initialize native resources once. Safe to call again after success.
pub fn init(resources: PathBuf) -> Result<(), String> {
    if ANALYZER.get().is_some() {
        return Ok(());
    }
    let analyzer = nlp::KoreanAnalyzer::start(resources)?;
    ANALYZER
        .set(Mutex::new(analyzer))
        .map_err(|_| "Korean analyzer was already initialized.".to_string())
}

/// Point the offline dictionary lookup at the bundled packs directory
/// (see `scripts/build-dictionary-pack.mjs`). Safe to call again after success.
pub fn init_dictionaries(bundled: PathBuf) -> Result<(), String> {
    dictionary_pack::init(bundled)
}

/// Open (and migrate) the library database in `directory`. Safe to call again.
/// A database from an older schema version is backed up next to the original
/// file before it is migrated.
pub fn init_library(directory: PathBuf) -> Result<(), String> {
    if LIBRARY.get().is_some() {
        return Ok(());
    }
    let mut service = LibraryService::default();
    service.initialize(directory.to_string_lossy().into_owned())?;
    LIBRARY
        .set(Mutex::new(service))
        .map_err(|_| "Library was already initialized.".to_string())
}

fn analyzer() -> Result<&'static Mutex<nlp::KoreanAnalyzer>, String> {
    ANALYZER
        .get()
        .ok_or_else(|| "Korean analysis is not initialized.".to_string())
}

fn library() -> Result<MutexGuard<'static, LibraryService>, String> {
    LIBRARY
        .get()
        .ok_or_else(|| "Library is not initialized.".to_string())?
        .lock()
        .map_err(|_| "Library lock is poisoned.".to_string())
}

fn text(payload: &Value, name: &str) -> Result<String, String> {
    payload
        .get(name)
        .and_then(Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| format!("Provide {name}."))
}

fn number(payload: &Value, name: &str) -> Result<i64, String> {
    payload
        .get(name)
        .and_then(Value::as_i64)
        .ok_or_else(|| format!("Provide {name} as an integer."))
}

fn fraction(payload: &Value, name: &str) -> Result<f64, String> {
    payload
        .get(name)
        .and_then(Value::as_f64)
        .ok_or_else(|| format!("Provide {name} as a number."))
}

fn input(payload: &Value) -> Result<Value, String> {
    payload
        .get("input")
        .cloned()
        .ok_or_else(|| "Provide input.".to_string())
}

fn dictionary_settings(
    order: Vec<String>,
    enabled: Vec<String>,
    built_in: Option<(String, i64)>,
) -> Value {
    let provider = enabled
        .first()
        .or_else(|| order.first())
        .cloned()
        .unwrap_or_else(|| "offline".to_string());
    json!({
        "provider": provider,
        "order": order,
        "enabled": enabled,
        "builtIn": built_in.map(|(version, entries)| json!({ "version": version, "entries": entries })),
    })
}

fn string_list(payload: &Value, key: &str) -> Vec<String> {
    payload
        .get(key)
        .and_then(Value::as_array)
        .map(|values| {
            values
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default()
}

/// Single entry point for the Node addon. Uses the shared `{ok, data, error}`
/// envelope.
pub fn invoke(command: &str, payload: &Value) -> Value {
    match command {
        "app:ping" => bridge::reply(Ok("pong")),
        "analyzeText" => {
            let Ok(text) = text(payload, "text") else {
                return bridge::reply::<Value>(Err("Provide text to analyze.".into()));
            };
            let result = analyzer().and_then(|analyzer| {
                analyzer
                    .lock()
                    .map_err(|_| "Korean analyzer lock is poisoned.".to_string())
                    .and_then(|analyzer| analyzer.analyze(text))
            });
            bridge::reply(result)
        }
        "library:state" => bridge::reply(library().map(|library| {
            json!({
                "documents": &library.documents,
                "videos": &library.videos,
                "vocabulary": &library.vocabulary,
                "youtubeHistory": &library.youtube_history,
                "error": &library.error,
            })
        })),
        "document:add" => bridge::reply((|| {
            let title = text(payload, "title")?;
            let content = text(payload, "content")?;
            library()?.add_document(title, content)
        })()),
        "document:import" => bridge::reply((|| {
            let path = text(payload, "path")?;
            library()?.import_document(path)
        })()),
        "document:update" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let title = text(payload, "title")?;
            let content = text(payload, "content")?;
            library()?.update_document(id, title, content)
        })()),
        "document:rename" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let title = text(payload, "title")?;
            library()?.rename_document(id, title)
        })()),
        "document:setThumbnail" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let path = text(payload, "path")?;
            library()?.set_document_thumbnail(id, path)
        })()),
        "document:removeThumbnail" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.remove_document_thumbnail(id)
        })()),
        "document:remove" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.remove_document(id)
        })()),
        "document:read" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.read_document(id)
        })()),
        "progress:saveDocument" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let position = fraction(payload, "position")?;
            library()?.save_reading_progress(id, position)
        })()),
        "video:import" => bridge::reply((|| {
            let path = text(payload, "path")?;
            library()?.import_video(path)
        })()),
        "video:thumbnail" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let database = library()?
                .database
                .clone()
                .ok_or("Could not open the library database.")?;
            let _job = THUMBNAIL_JOB
                .lock()
                .map_err(|_| "Thumbnail job lock is poisoned.")?;
            library_jobs::video_thumbnail(&database, id)?;
            library()?.refresh_video_metadata(id)
        })()),
        "video:read" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.read_video(id)
        })()),
        "video:rename" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let title = text(payload, "title")?;
            library()?.rename_video(id, title)
        })()),
        "video:setThumbnail" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let path = text(payload, "path")?;
            library()?.set_video_thumbnail(id, path)
        })()),
        "video:removeThumbnail" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.remove_video_thumbnail(id)
        })()),
        "video:remove" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.remove_video(id)
        })()),
        "video:saveProgress" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let seconds = fraction(payload, "seconds")?;
            let duration = fraction(payload, "duration")?;
            library()?.save_video_progress(id, seconds, duration)
        })()),
        "video:saveSubtitles" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let path = text(payload, "path")?;
            library()?.save_video_subtitles(id, path)
        })()),
        "video:readTranscript"
        | "video:saveTranscript"
        | "video:removeTranscript"
        | "video:saveTranscriptPosition" => bridge::reply((|| {
            let youtube = match text(payload, "kind")?.as_str() {
                "local" => false,
                "youtube" => true,
                _ => return Err("Choose a local video or YouTube transcript.".into()),
            };
            match (command, youtube) {
                ("video:readTranscript", false) => {
                    library()?.read_video_transcript(number(payload, "id")?)
                }
                ("video:readTranscript", true) => {
                    library()?.read_youtube_transcript(text(payload, "id")?)
                }
                ("video:saveTranscript", false) => {
                    library()?.save_video_transcript(number(payload, "id")?, text(payload, "path")?)
                }
                ("video:saveTranscript", true) => library()?
                    .attach_youtube_transcript(text(payload, "id")?, text(payload, "path")?),
                ("video:removeTranscript", false) => library()?
                    .remove_video_transcript(number(payload, "id")?)
                    .map(|_| Value::Null),
                ("video:removeTranscript", true) => library()?
                    .remove_youtube_text_transcript(text(payload, "id")?)
                    .map(|_| Value::Null),
                ("video:saveTranscriptPosition", false) => library()?
                    .save_transcript_position(
                        number(payload, "id")?,
                        fraction(payload, "position")?,
                    )
                    .map(|_| Value::Null),
                ("video:saveTranscriptPosition", true) => library()?
                    .save_youtube_transcript_position(
                        text(payload, "id")?,
                        fraction(payload, "position")?,
                    )
                    .map(|_| Value::Null),
                _ => unreachable!(),
            }
        })()),
        "vocabulary:save" => bridge::reply((|| {
            let kind = text(payload, "kind")?;
            let input = input(payload)?;
            if kind == "youtube" {
                library()?.save_youtube_word(text(payload, "id")?, text(payload, "title")?, input)
            } else {
                library()?.save_word(kind, number(payload, "id")?, input)
            }
        })()),
        "vocabulary:find" => bridge::reply((|| {
            let kind = text(payload, "kind")?;
            let word = text(payload, "word")?;
            let context = text(payload, "context")?;
            if kind == "youtube" {
                library()?.find_youtube_word(text(payload, "id")?, word, context)
            } else {
                library()?.find_word(kind, number(payload, "id")?, word, context)
            }
        })()),
        "vocabulary:edit" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let input = input(payload)?;
            library()?.edit_word(id, input)
        })()),
        "vocabulary:create" => bridge::reply((|| library()?.create_card(payload.clone()))()),
        "vocabulary:import" => bridge::reply((|| {
            let path = text(payload, "path")?;
            library()?.import_vocabulary(path)
        })()),
        "vocabulary:lexicon" => bridge::reply((|| {
            let connection = library()?.connection()?;
            vocabulary::lexicon(&connection)
        })()),
        "vocabulary:remove" => bridge::reply((|| {
            let id = number(payload, "id")?;
            library()?.remove_word(id)
        })()),
        "review:settings" => bridge::reply((|| {
            let connection = library()?.connection()?;
            vocabulary::review_settings(&connection)
        })()),
        "review:saveSettings" => bridge::reply((|| {
            let settings: vocabulary::ReviewSettings = serde_json::from_value(payload.clone())
                .map_err(|_| "Provide valid review limits.".to_string())?;
            let connection = library()?.connection()?;
            vocabulary::save_review_settings(&connection, settings)
        })()),
        "review:summary" => bridge::reply((|| {
            let connection = library()?.connection()?;
            vocabulary::review_summary(&connection, vocabulary::now_unix())
        })()),
        "review:overview" => bridge::reply((|| {
            let connection = library()?.connection()?;
            vocabulary::review_overview(&connection, vocabulary::now_unix())
        })()),
        "review:createDeck" => bridge::reply((|| {
            let input: vocabulary::CreateDeck = serde_json::from_value(payload.clone())
                .map_err(|_| "Provide a deck name and valid filter.".to_string())?;
            let connection = library()?.connection()?;
            vocabulary::create_deck(&connection, input, vocabulary::now_unix())
        })()),
        "review:updateDeck" => bridge::reply((|| {
            let input: vocabulary::UpdateDeck = serde_json::from_value(payload.clone())
                .map_err(|_| "Provide a deck key, name and valid filter.".to_string())?;
            let connection = library()?.connection()?;
            vocabulary::update_deck(&connection, input, vocabulary::now_unix())
        })()),
        "review:deleteDeck" => bridge::reply((|| {
            let key = text(payload, "key")?;
            let connection = library()?.connection()?;
            vocabulary::delete_deck(&connection, &key)
        })()),
        "review:session" => bridge::reply((|| {
            let deck = match payload.get("deck") {
                None => None,
                Some(Value::String(deck)) => Some(deck.as_str()),
                Some(_) => return Err("Provide deck as a string.".into()),
            };
            let connection = library()?.connection()?;
            vocabulary::review_session(&connection, vocabulary::now_unix(), deck)
        })()),
        "review:grade" => bridge::reply((|| {
            let id = number(payload, "id")?;
            let grade = match payload.get("grade").and_then(Value::as_str) {
                Some("again") => vocabulary::Grade::Again,
                Some("hard") => vocabulary::Grade::Hard,
                Some("good") => vocabulary::Grade::Good,
                Some("easy") => vocabulary::Grade::Easy,
                _ => return Err("Choose Again, Hard, Good, or Easy.".into()),
            };
            let connection = library()?.connection()?;
            vocabulary::review_grade(&connection, id, grade)
        })()),
        "review:undo" => bridge::reply((|| {
            let connection = library()?.connection()?;
            vocabulary::review_undo(&connection)
        })()),
        "dictionary:lookup" => bridge::reply((|| {
            let term = text(payload, "term")?;
            let provider = payload
                .get("provider")
                .and_then(Value::as_str)
                .unwrap_or("offline");
            match provider {
                _ if provider == "offline" || provider.starts_with("offline:") => {
                    dictionary_pack::lookup_provider(provider, &term)
                }
                _ => Err("Unknown dictionary provider.".into()),
            }
        })()),
        "dictionary:settings" => bridge::reply((|| {
            let settings = providers::provider_settings(&library()?.connection()?)?;
            Ok(dictionary_settings(
                settings.order,
                settings.enabled,
                dictionary_pack::manifest_info(),
            ))
        })()),
        "dictionary:packs" => bridge::reply(Ok(dictionary_pack::installed_packs())),
        "dictionary:saveOrder" => bridge::reply((|| {
            let order = string_list(payload, "order");
            let enabled = string_list(payload, "enabled");
            let mut connection = library()?.connection()?;
            providers::save_provider_order(&mut connection, &order, &enabled)
        })()),
        "youtube:metadata" => bridge::reply((|| {
            let id = text(payload, "id")?;
            youtube::fetch_metadata(&id)
        })()),
        "youtube:search" => bridge::reply((|| {
            let query = text(payload, "query")?;
            let page = payload
                .get("page")
                .and_then(Value::as_str)
                .unwrap_or_default();
            youtube::search(&query, page).map_err(|error| error.message())
        })()),
        "youtube:searchChannels" => bridge::reply((|| {
            let query = text(payload, "query")?;
            youtube::search_channels(&query).map_err(|error| error.message())
        })()),
        "youtube:feed" => bridge::reply((|| {
            let subscriptions = youtube::subscriptions(&library()?.connection()?)?;
            let channels: Vec<youtube::Channel> = subscriptions
                .iter()
                .map(|channel| youtube::Channel {
                    channel_id: channel.channel_id.clone(),
                    title: channel.title.clone(),
                    uploads_playlist_id: channel.uploads_playlist_id.clone(),
                })
                .collect();
            let feed: youtube::Feed = youtube::feed(&channels).map_err(|error| error.message())?;
            // One uploads-playlist page per channel; the feed has no pagination.
            Ok(feed)
        })()),
        "youtube:addSubscription" => bridge::reply((|| {
            let input = text(payload, "input")?;
            let channel = youtube::resolve_channel(&input).map_err(|error| error.message())?;
            youtube::add_subscription(
                &library()?.connection()?,
                &channel.channel_id,
                &channel.title,
                &channel.uploads_playlist_id,
            )
        })()),
        "youtube:removeSubscription" => bridge::reply((|| {
            let id = text(payload, "id")?;
            youtube::remove_subscription(&library()?.connection()?, &id)
        })()),
        "youtube:videoDetails" => bridge::reply((|| {
            let ids: Vec<String> =
                serde_json::from_value(payload.get("ids").cloned().unwrap_or(json!([])))
                    .map_err(|_| "Provide video IDs.".to_string())?;
            youtube::video_details(&ids).map_err(|error| error.message())
        })()),
        "youtube:channelProfiles" => bridge::reply((|| {
            let ids: Vec<String> =
                serde_json::from_value(payload.get("ids").cloned().unwrap_or(json!([])))
                    .map_err(|_| "Provide channel IDs.".to_string())?;
            youtube::channel_profiles(&ids).map_err(|error| error.message())
        })()),
        "youtube:subscriptions" => {
            bridge::reply((|| youtube::subscriptions(&library()?.connection()?))())
        }
        "youtube:saveProgress" => bridge::reply((|| {
            let id = text(payload, "id")?;
            let title = text(payload, "title")?;
            let channel = text(payload, "channel")?;
            let seconds = fraction(payload, "seconds")?;
            let duration = fraction(payload, "duration")?;
            library()?.save_youtube_progress(id, title, channel, seconds, duration)
        })()),
        "youtube:transcript" => bridge::reply((|| {
            let id = text(payload, "id")?;
            youtube_transcript::read(&library()?.connection()?, &id)
        })()),
        "youtube:cacheTranscript" => bridge::reply((|| {
            let id = text(payload, "id")?;
            let data = input(payload)?;
            youtube_transcript::cache(&library()?.connection()?, &id, data)
        })()),
        other => bridge::reply::<Value>(Err(format!("Unknown command: {other}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ping_uses_the_shared_envelope() {
        assert_eq!(
            invoke("app:ping", &json!({})),
            json!({ "ok": true, "data": "pong", "error": "" })
        );
    }

    #[test]
    fn dictionary_settings_shape() {
        let value = dictionary_settings(
            vec!["offline".into(), "offline:en-wiktionary".into()],
            vec!["offline".into()],
            Some(("2026-11".into(), 54_134)),
        );
        assert_eq!(
            value,
            json!({
                "provider": "offline",
                "order": ["offline", "offline:en-wiktionary"],
                "enabled": ["offline"],
                "builtIn": {"version": "2026-11", "entries": 54134},
            })
        );
    }

    #[test]
    fn unknown_commands_fail_visibly() {
        assert_eq!(
            invoke("no:such:command", &json!({})),
            json!({
                "ok": false, "data": null, "error": "Unknown command: no:such:command"
            })
        );
    }

    #[test]
    fn analysis_requires_initialization_and_input() {
        assert_eq!(
            invoke("analyzeText", &json!({})),
            json!({ "ok": false, "data": null, "error": "Provide text to analyze." })
        );
        assert_eq!(
            invoke("analyzeText", &json!({"text": "한국어"}))["ok"],
            false
        );
    }

    #[test]
    fn library_commands_require_initialization() {
        assert_eq!(invoke("library:state", &json!({}))["ok"], false);
        assert_eq!(invoke("document:read", &json!({"id": 1}))["ok"], false);
    }
}
