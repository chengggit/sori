//! Plain data owned by the scraper. Nothing here depends on the app, SQLite or
//! the bridge envelope, so the folder can move into its own crate unchanged.

use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    pub id: String,
    pub title: String,
    pub channel: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub published_at: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub channel_thumbnail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_count: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_seconds: Option<u64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchPage {
    pub videos: Vec<Video>,
    pub next_page: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSuggestion {
    pub channel_id: String,
    pub title: String,
    pub handle: Option<String>,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Channel {
    pub channel_id: String,
    pub title: String,
    pub uploads_playlist_id: String,
    pub handle: Option<String>,
    pub thumbnail: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoDetails {
    pub channel_thumbnail: Option<String>,
    pub view_count: Option<u64>,
    pub published_at: Option<String>,
    /// Used internally to filter Shorts; not part of the renderer payload.
    #[serde(skip)]
    pub duration: Option<u64>,
}

pub type Profiles = HashMap<String, String>;
pub type Details = HashMap<String, VideoDetails>;

/// Typed failure categories. A 200 response is not success until the expected
/// data is present; those cases are `Malformed`, never empty results.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ScrapeError {
    RateLimited { retry_after_secs: Option<u64> },
    Consent,
    Blocked,
    Temporary(String),
    InvalidInput(String),
    Malformed,
    Network,
}

impl ScrapeError {
    /// Human-readable text for the `{ ok, data, error }` envelope.
    pub fn message(&self) -> String {
        match self {
            Self::RateLimited {
                retry_after_secs: Some(secs),
            } => format!(
                "YouTube is limiting requests. Try again in about {secs} second{}.",
                if *secs == 1 { "" } else { "s" }
            ),
            Self::RateLimited {
                retry_after_secs: None,
            } => "YouTube is limiting requests. Try again shortly.".into(),
            Self::Consent => {
                "YouTube asked for a consent check. Try again in a few minutes.".into()
            }
            Self::Blocked => {
                "YouTube is unavailable from this connection right now. Try again later.".into()
            }
            Self::Temporary(message) | Self::InvalidInput(message) => message.clone(),
            Self::Malformed => "YouTube returned an unexpected response. Try again.".into(),
            Self::Network => "Could not reach YouTube. Check your connection and try again.".into(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_have_readable_retry_states() {
        assert!(ScrapeError::RateLimited {
            retry_after_secs: Some(9)
        }
        .message()
        .contains("9 seconds"));
        assert!(ScrapeError::Consent
            .message()
            .contains("Try again in a few minutes"));
        assert!(ScrapeError::Malformed.message().contains("Try again"));
    }
}
