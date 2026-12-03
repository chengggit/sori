//! Self-contained keyless YouTube scraper.
//!
//! The app calls only the functions in this facade. Modules inside the folder
//! take plain inputs, return plain structs or `ScrapeError`, and never touch
//! SQLite, command types, the bridge envelope, napi or app paths. Moving the
//! folder into its own crate later is a path change, not a rewrite.

mod channel;
mod http;
mod parse;
mod playlist;
mod rss;
mod types;

pub use types::{Channel, ChannelSuggestion, Details, Profiles, ScrapeError, SearchPage, Video};

use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::Duration;
use url::Url;

const CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const MAX_BATCH: usize = 50;

/// Search page JSON plus the public web key/client version it publishes.
pub(super) fn search_page(
    query: &str,
) -> Result<(Value, Option<String>, Option<String>), ScrapeError> {
    search_page_with(query, None)
}

/// YouTube's channel-only filter. A plain results page often contains no
/// channelRenderer objects at all, even when matching channels exist.
const CHANNEL_FILTER: &str = "EgIQAg%3D%3D";

pub(super) fn channels_page(
    query: &str,
) -> Result<(Value, Option<String>, Option<String>), ScrapeError> {
    search_page_with(query, Some(CHANNEL_FILTER))
}

fn search_url(query: &str, filter: Option<&str>) -> String {
    let mut url = Url::parse("https://www.youtube.com/results").expect("constant search URL");
    {
        let mut pairs = url.query_pairs_mut();
        pairs.append_pair("search_query", query);
        // YouTube localizes video titles via hl; prefer Korean for this
        // Korean-immersion app when a video has a Korean title variant.
        pairs.append_pair("hl", "ko");
        if let Some(filter) = filter {
            pairs.append_pair("sp", filter);
        }
    }
    url.to_string()
}

fn search_page_with(
    query: &str,
    filter: Option<&str>,
) -> Result<(Value, Option<String>, Option<String>), ScrapeError> {
    let url = search_url(query, filter);
    let cache_key = match filter {
        Some(_) => format!("channel-search:{query}"),
        None => format!("search:{query}"),
    };
    let body = http::cached(&cache_key, CACHE_TTL, || http::get(&url))?;
    let html = String::from_utf8_lossy(&body);
    let data = parse::initial_data(&html).ok_or(ScrapeError::Malformed)?;
    let (key, version) = parse::client_config(&html);
    Ok((data, key, version))
}

/// Keyword search. `page` is the previous `next_page` continuation token.
pub fn search(query: &str, page: &str) -> Result<SearchPage, ScrapeError> {
    let query = query.trim();
    if query.is_empty() {
        return Ok(SearchPage::default());
    }
    if query.len() > 250 {
        return Err(ScrapeError::InvalidInput("Search is too long.".into()));
    }
    let (data, key, version) = search_page(query)?;
    if page.is_empty() {
        return Ok(SearchPage {
            videos: parse::parse_videos(&data),
            next_page: parse::continuation_token(&data).unwrap_or_default(),
        });
    }
    let payload = json!({
        "context": {
            "client": {
                "clientName": "WEB",
                "clientVersion": version.ok_or(ScrapeError::Malformed)?,
                "hl": "ko"
            }
        },
        "continuation": page
    });
    let url = format!(
        "https://www.youtube.com/youtubei/v1/search?key={}&prettyPrint=false",
        key.ok_or(ScrapeError::Malformed)?
    );
    let body = http::post_json(&url, &payload)?;
    let continued: Value = serde_json::from_slice(&body).map_err(|_| ScrapeError::Malformed)?;
    Ok(SearchPage {
        videos: parse::parse_videos(&continued),
        next_page: parse::continuation_token(&continued).unwrap_or_default(),
    })
}

/// Channel suggestions from YouTube's channel-filtered results, preserving ranking.
pub fn search_channels(query: &str) -> Result<Vec<ChannelSuggestion>, ScrapeError> {
    let query = query.trim();
    if query.is_empty() || !channel::searchable(query) {
        return Ok(Vec::new());
    }
    if query.len() > 250 {
        return Err(ScrapeError::InvalidInput(
            "Channel search is too long.".into(),
        ));
    }
    let (data, _, _) = channels_page(query)?;
    Ok(channel::parse_suggestions(&data))
}

/// Resolve a name, `@handle` or channel link into stored subscription fields.
pub fn resolve_channel(input: &str) -> Result<Channel, ScrapeError> {
    channel::resolve(input)
}

/// Recent uploads for each subscription, from its `UU...` uploads playlist.
/// The playlist page carries duration badges, so Shorts are removed while
/// leaving many more long-form rows than the 15-entry RSS feed. RSS is a
/// fallback when a playlist is unavailable. One page per channel; no pagination.
pub fn feed(channels: &[Channel]) -> Result<Vec<Video>, ScrapeError> {
    if channels.is_empty() {
        return Ok(Vec::new());
    }
    let mut videos = Vec::new();
    let mut seen = HashSet::new();
    let mut first_error = None;
    for channel in channels {
        let playlist = if channel.uploads_playlist_id.is_empty() {
            format!("UU{}", &channel.channel_id[2..])
        } else {
            channel.uploads_playlist_id.clone()
        };
        let items = match playlist::fetch(&playlist, &channel.title) {
            Ok(items) => items,
            Err(_) => match rss::fetch(&channel.channel_id) {
                Ok(items) => items
                    .into_iter()
                    .filter(|video| {
                        !parse::short_by_title(&video.title) && !parse::live_by_title(&video.title)
                    })
                    .collect(),
                Err(error) => {
                    first_error.get_or_insert(error);
                    continue;
                }
            },
        };
        for video in items {
            if seen.insert(video.id.clone()) {
                videos.push(video);
            }
        }
    }
    if videos.is_empty() {
        if let Some(error) = first_error {
            return Err(error);
        }
    }
    Ok(videos)
}

/// Optional per-video display metadata, capped like the previous API batch.
pub fn video_details(ids: &[String]) -> Result<Details, ScrapeError> {
    if ids.len() > MAX_BATCH || ids.iter().any(|id| !parse::valid_video_id(id)) {
        return Err(ScrapeError::InvalidInput(
            "Invalid YouTube video IDs.".into(),
        ));
    }
    let mut result = Details::new();
    for id in ids {
        let url = format!("https://www.youtube.com/watch?v={id}");
        let body = match http::cached(&format!("video:{id}"), CACHE_TTL, || http::get(&url)) {
            Ok(body) => body,
            Err(_) => continue, // optional metadata never fails a card render
        };
        let html = String::from_utf8_lossy(&body);
        let player = parse::player_response(&html);
        let page = parse::initial_data(&html);
        let data = player.as_ref().or(page.as_ref());
        if let Some(details) = data.and_then(|data| parse::player_details(data, page.as_ref())) {
            result.insert(id.clone(), details);
        }
    }
    Ok(result)
}

/// Channel avatars, capped like the previous API batch.
pub fn channel_profiles(ids: &[String]) -> Result<Profiles, ScrapeError> {
    if ids.len() > MAX_BATCH || ids.iter().any(|id| !parse::valid_channel_id(id)) {
        return Err(ScrapeError::InvalidInput("Invalid channel IDs.".into()));
    }
    let mut result = Profiles::new();
    for id in ids {
        if let Ok(data) = channel::page_for_id(id) {
            if let Some(url) = parse::first_value(&data, "avatar").and_then(parse::avatar_url) {
                result.insert(id.clone(), url);
            }
        }
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn channel_search_uses_youtube_channel_filter() {
        let plain = search_url("didi", None);
        let channels = search_url("didi", Some(CHANNEL_FILTER));
        assert!(plain.contains("search_query=didi"));
        assert!(plain.contains("hl=ko"));
        assert!(!plain.contains("sp="));
        assert!(channels.contains("sp=EgIQAg%253D%253D"));
    }

    #[test]
    fn facade_validates_batches_before_network() {
        assert!(video_details(&["bad".into()]).is_err());
        assert!(video_details(&vec!["dQw4w9WgXcQ".into(); MAX_BATCH + 1]).is_err());
        assert!(channel_profiles(&["bad".into()]).is_err());
        assert!(feed(&[]).unwrap().is_empty());
        assert!(search(" ", "").unwrap().videos.is_empty());
        assert!(search_channels(" ").unwrap().is_empty());
    }

    #[test]
    fn payload_fields_stay_compatible_with_the_renderer() {
        let page = SearchPage {
            videos: vec![Video {
                id: "dQw4w9WgXcQ".into(),
                title: "Title".into(),
                channel: "Channel".into(),
                published_at: None,
                channel_thumbnail: None,
                view_count: None,
                duration_seconds: None,
            }],
            next_page: "next".into(),
        };
        let value = serde_json::to_value(page).unwrap();
        assert_eq!(value["videos"][0]["id"], "dQw4w9WgXcQ");
        assert_eq!(value["videos"][0]["channel"], "Channel");
        assert!(value["videos"][0].get("publishedAt").is_none());
        assert_eq!(value["nextPage"], "next");

        let details = Details::from([("dQw4w9WgXcQ".into(), types::VideoDetails::default())]);
        let value = serde_json::to_value(details).unwrap();
        assert!(value["dQw4w9WgXcQ"].get("channelThumbnail").is_some());
        assert!(value["dQw4w9WgXcQ"].get("viewCount").is_some());
        assert!(value["dQw4w9WgXcQ"].get("publishedAt").is_some());
    }
}
