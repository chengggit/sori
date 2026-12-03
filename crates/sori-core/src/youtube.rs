use reqwest::blocking::Client;
use std::io::Read;
use std::sync::OnceLock;
use std::time::Duration;
use url::Url;

mod parsing;
mod scrape;
mod settings;
mod store;
pub(crate) use parsing::*;
pub(crate) use scrape::{
    channel_profiles, feed, resolve_channel, search, search_channels, video_details,
};
pub(crate) use settings::*;
pub(crate) use store::*;

static CLIENT: OnceLock<Result<Client, String>> = OnceLock::new();

fn client() -> Result<&'static Client, String> {
    CLIENT
        .get_or_init(|| {
            Client::builder()
                .user_agent("Sori/0.1 (Korean immersion desktop app)")
                .timeout(Duration::from_secs(15))
                .redirect(reqwest::redirect::Policy::none())
                .build()
                .map_err(|error| error.to_string())
        })
        .as_ref()
        .map_err(Clone::clone)
}

/// Keyless oEmbed lookup. Search, feeds and channel metadata now live in
/// `scrape`; only captions remain in Electron main.
pub fn fetch_metadata(id: &str) -> Result<Metadata, String> {
    if !valid_id(id) {
        return Err("Invalid YouTube video ID.".into());
    }
    let mut url = Url::parse("https://www.youtube.com/oembed").expect("constant oEmbed URL");
    url.query_pairs_mut().extend_pairs([
        ("url", format!("https://www.youtube.com/watch?v={id}")),
        ("format", "json".to_owned()),
    ]);
    let response = client()?
        .get(url)
        .send()
        .map_err(|_| "Could not reach YouTube.".to_string())?;
    let status = response.status();
    const MAX_METADATA_BYTES: usize = 64 * 1024;
    let mut body = Vec::new();
    response
        .take(MAX_METADATA_BYTES as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|_| "Could not read the YouTube response.".to_string())?;
    if !status.is_success() || body.len() > MAX_METADATA_BYTES {
        return Err("YouTube did not return video details.".into());
    }
    parse_metadata(&body)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rusqlite::Connection;

    #[test]
    fn api_key_settings_persist_replace_and_remove_without_exposing_values() {
        let directory = std::env::temp_dir().join(format!(
            "sori-key-settings-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let database = crate::db::Database::initialize(directory.clone()).unwrap();
        let connection = database.connect().unwrap();
        assert!(read_saved_api_key(&connection).unwrap().is_none());
        assert_eq!(
            store_api_key(&connection, "  test_key-123  ").unwrap(),
            "test_key-123"
        );
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                std::fs::metadata(connection.path().unwrap())
                    .unwrap()
                    .permissions()
                    .mode()
                    & 0o777,
                0o600
            );
        }
        drop(connection);
        let connection = database.connect().unwrap();
        assert_eq!(
            read_saved_api_key(&connection).unwrap().as_deref(),
            Some("test_key-123")
        );
        for invalid in ["", "   ", "not a key", "key\nline", "key?value", "한국어"] {
            assert!(store_api_key(&connection, invalid).is_err());
            assert_eq!(
                read_saved_api_key(&connection).unwrap().as_deref(),
                Some("test_key-123")
            );
        }
        assert!(store_api_key(&connection, &"x".repeat(513)).is_err());
        store_api_key(&connection, "replacement_key").unwrap();
        assert_eq!(
            read_saved_api_key(&connection).unwrap().as_deref(),
            Some("replacement_key")
        );
        connection
            .execute(
                "INSERT INTO app_settings (key,value) VALUES ('other_setting','unchanged')",
                [],
            )
            .unwrap();
        remove_saved_api_key(&connection).unwrap();
        assert!(read_saved_api_key(&connection).unwrap().is_none());
        assert_eq!(
            connection
                .query_row(
                    "SELECT value FROM app_settings WHERE key='other_setting'",
                    [],
                    |row| row.get::<_, String>(0)
                )
                .unwrap(),
            "unchanged"
        );
        drop(connection);
        std::fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn updates_youtube_history_and_keeps_known_duration() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(include_str!("schema.sql"))
            .unwrap();
        let id = "jNQXAC9IVRw";
        save_watch_progress(&connection, id, "Video", "Channel", 5.0, 19.0).unwrap();
        save_watch_progress(&connection, id, "Video", "Channel", 7.0, 0.0).unwrap();
        assert!(save_watch_progress(&connection, id, "", "", f64::NAN, 0.0).is_err());
        assert!(save_watch_progress(&connection, "bad", "", "", 0.0, 0.0).is_err());
        let entries = watch_history(&connection).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0]["youtubeId"], id);
        assert_eq!(entries[0]["seconds"], 7.0);
        assert_eq!(entries[0]["duration"], 19.0);
        assert_eq!(watch_entry(&connection, id).unwrap(), entries[0]);
    }

    #[test]
    fn parses_oembed_metadata() {
        let metadata = parse_metadata(
            br#"{"title":"One &amp; Two","author_name":"Channel","other":"ignored"}"#,
        )
        .unwrap();
        assert_eq!(metadata.title, "One & Two");
        assert_eq!(metadata.channel, "Channel");
        assert!(parse_metadata(br#"{"title":"","author_name":"Channel"}"#).is_err());
    }

    #[test]
    fn reads_key_from_settings_file_syntax() {
        let settings = "VITE_YOUTUBE_API_KEY=old\nexport SORI_YOUTUBE_API_KEY = \"new-key\"\n";
        assert_eq!(
            key_from_settings(settings, "SORI_YOUTUBE_API_KEY").as_deref(),
            Some("new-key")
        );
        assert_eq!(
            key_from_settings(settings, "VITE_YOUTUBE_API_KEY").as_deref(),
            Some("old")
        );
        assert_eq!(key_from_settings(settings, "OTHER_KEY"), None);
    }

    #[test]
    fn subscriptions_round_trip_in_sqlite() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(include_str!("schema.sql"))
            .unwrap();
        add_subscription(&connection, "UC1", "Channel One", "UU1").unwrap();
        add_subscription(&connection, "UC2", "Channel Two", "UU2").unwrap();
        let entries = subscriptions(&connection).unwrap();
        assert_eq!(entries.len(), 2);
        assert!(entries.iter().any(|entry| entry.channel_id == "UC1"));
        add_subscription(&connection, "UC1", "Renamed", "UU9").unwrap();
        let entries = subscriptions(&connection).unwrap();
        assert_eq!(entries.len(), 2);
        assert!(entries
            .iter()
            .any(|entry| entry.title == "Renamed" && entry.uploads_playlist_id == "UU9"));
        remove_subscription(&connection, "UC1").unwrap();
        let entries = subscriptions(&connection).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].channel_id, "UC2");
    }
}
