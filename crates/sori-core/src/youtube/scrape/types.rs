//! Plain data owned by the scraper. Nothing here depends on the app, SQLite or
//! the bridge envelope, so the folder can move into its own crate unchanged.

use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Video {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub published_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct SearchPage {
    pub videos: Vec<Video>,
    pub next_page: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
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

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct VideoDetails {
    pub channel_thumbnail: Option<String>,
    pub view_count: Option<u64>,
    pub published_at: Option<String>,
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

    /// Whether a retry after a short pause is meaningful.
    pub fn retryable(&self) -> bool {
        !matches!(self, Self::Malformed | Self::InvalidInput(_))
    }

    /// Seconds to wait before a retry is likely to succeed.
    pub fn retry_after(&self) -> u64 {
        match self {
            Self::RateLimited {
                retry_after_secs: Some(secs),
            } => (*secs).max(1),
            Self::RateLimited {
                retry_after_secs: None,
            } => 30,
            Self::Consent | Self::Blocked => 120,
            Self::Temporary(_) | Self::InvalidInput(_) | Self::Malformed | Self::Network => 5,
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
        assert!(!ScrapeError::Malformed.retryable());
        assert!(ScrapeError::Consent.retryable());
        assert_eq!(ScrapeError::Consent.retry_after(), 120);
    }
}
