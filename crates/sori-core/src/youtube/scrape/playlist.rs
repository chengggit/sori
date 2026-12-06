//! Uploads-playlist feed. A channel's `UU...` playlist exposes its full upload
//! history in one page JSON, including duration badges so Shorts can be
//! dropped while leaving plenty of long-form videos.

use super::http;
use super::parse;
use super::types::{ScrapeError, Video};
use std::time::Duration;

const CACHE_TTL: Duration = Duration::from_secs(5 * 60);

fn valid_playlist_id(id: &str) -> bool {
    id.len() == 24
        && id.starts_with("UU")
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn playlist_url(playlist_id: &str) -> String {
    format!("https://www.youtube.com/playlist?list={playlist_id}&hl=ko")
}

pub fn fetch(playlist_id: &str, channel: &str) -> Result<Vec<Video>, ScrapeError> {
    if !valid_playlist_id(playlist_id) {
        return Err(ScrapeError::InvalidInput(
            "Invalid uploads playlist.".into(),
        ));
    }
    let url = playlist_url(playlist_id);
    let body = http::cached(&format!("playlist:{playlist_id}"), CACHE_TTL, || {
        http::get(&url)
    })?;
    let html = String::from_utf8_lossy(&body);
    let data = parse::initial_data(&html).ok_or(ScrapeError::Malformed)?;
    Ok(parse::playlist_videos(&data, channel))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_korean_localized_titles() {
        assert_eq!(
            playlist_url("UUaaaaaaaaaaaaaaaaaaaaaa"),
            "https://www.youtube.com/playlist?list=UUaaaaaaaaaaaaaaaaaaaaaa&hl=ko"
        );
    }
}
