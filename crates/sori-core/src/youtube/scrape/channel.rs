//! Channel resolution and channelRenderer suggestions from page JSON.

use super::http;
use super::parse::{
    avatar_url, channel_renderers, decode_html, first_value, initial_data, renderer_text,
    valid_channel_id,
};
use super::types::{Channel, ChannelSuggestion, ScrapeError};
use serde_json::Value;
use std::time::Duration;
use url::Url;

const CACHE_TTL: Duration = Duration::from_secs(15 * 60);

fn text_or_string(value: Option<&Value>) -> Option<String> {
    let value = value?;
    value
        .as_str()
        .map(decode_html)
        .or_else(|| renderer_text(value))
}

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[index + 1..index + 3]) {
                if let Ok(byte) = u8::from_str_radix(hex, 16) {
                    decoded.push(byte);
                    index += 3;
                    continue;
                }
            }
        }
        decoded.push(bytes[index]);
        index += 1;
    }
    String::from_utf8(decoded).unwrap_or_else(|_| value.to_owned())
}

pub fn searchable(query: &str) -> bool {
    query.chars().count() >= 2
        || query
            .chars()
            .any(|c| ('\u{ac00}'..='\u{d7a3}').contains(&c))
}

/// Suggestions keep search ranking; only trusted HTTPS artwork is exposed.
pub fn parse_suggestions(data: &Value) -> Vec<ChannelSuggestion> {
    channel_renderers(data)
        .into_iter()
        .filter_map(|renderer| {
            let id = renderer.get("channelId")?.as_str()?;
            if !valid_channel_id(id) {
                return None;
            }
            let title = renderer_text(renderer.get("title")?)?;
            let handle = renderer
                .get("navigationEndpoint")
                .and_then(|value| value.get("browseEndpoint"))
                .and_then(|value| value.get("canonicalBaseUrl"))
                .and_then(Value::as_str)
                .and_then(|url| url.strip_prefix('/').map(percent_decode))
                .filter(|value| value.starts_with('@'));
            Some(ChannelSuggestion {
                channel_id: id.to_owned(),
                title,
                handle,
                thumbnail: renderer.get("thumbnail").and_then(avatar_url),
            })
        })
        .collect()
}

/// A pasted link or handle identifies one channel directly; a plain name is a
/// search and is resolved to its first channel result by the caller.
fn direct_page_url(input: &str) -> Option<String> {
    if let Ok(url) = Url::parse(input) {
        let host = url.host_str()?;
        if host != "youtube.com" && host != "www.youtube.com" && host != "m.youtube.com" {
            return None;
        }
        let segments: Vec<String> = url
            .path_segments()
            .map(|parts| parts.map(str::to_owned).collect())
            .unwrap_or_default();
        for (index, segment) in segments.iter().enumerate() {
            if segment == "channel" {
                if let Some(id) = segments.get(index + 1).filter(|id| valid_channel_id(id)) {
                    return Some(format!("https://www.youtube.com/channel/{id}"));
                }
            }
            if let Some(handle) = segment
                .strip_prefix('@')
                .filter(|handle| !handle.is_empty())
            {
                return Some(format!("https://www.youtube.com/@{handle}"));
            }
        }
        return None;
    }
    if let Some(handle) = input
        .strip_prefix('@')
        .map(str::trim)
        .filter(|h| !h.is_empty())
    {
        return Some(format!("https://www.youtube.com/@{handle}"));
    }
    if valid_channel_id(input) {
        return Some(format!("https://www.youtube.com/channel/{input}"));
    }
    None
}

fn channel_page(url: &str) -> Result<Value, ScrapeError> {
    let body = http::cached(&format!("channel:{url}"), CACHE_TTL, || http::get(url))?;
    let html = String::from_utf8_lossy(&body);
    initial_data(&html).ok_or(ScrapeError::Malformed)
}

/// Read identity, uploads playlist and artwork from a channel page.
pub fn parse_channel(data: &Value) -> Result<Channel, ScrapeError> {
    let metadata = first_value(data, "channelMetadataRenderer").ok_or(ScrapeError::Malformed)?;
    let channel_id = metadata
        .get("externalId")
        .and_then(Value::as_str)
        .filter(|id| valid_channel_id(id))
        .ok_or(ScrapeError::Malformed)?
        .to_owned();
    let title = text_or_string(metadata.get("title")).ok_or(ScrapeError::Malformed)?;
    // Stored so the feed can read the channel's uploads playlist. Channel
    // pages sometimes omit relatedPlaylists; YouTube's uploads playlist is the
    // channel id with UC replaced by UU.
    let uploads_playlist_id = first_value(data, "relatedPlaylists")
        .and_then(|value| value.get("uploads"))
        .and_then(Value::as_str)
        .filter(|id| !id.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(|| format!("UU{}", &channel_id[2..]));
    Ok(Channel {
        channel_id,
        title,
        uploads_playlist_id,
    })
}

/// Resolve a name, handle or link into a channel, fetching a channel page
/// (and, for plain names, a search page) with a short-lived cache.
/// Channel page JSON for a validated `UC...` id, shared with the profile batch.
pub(super) fn page_for_id(id: &str) -> Result<Value, ScrapeError> {
    if !valid_channel_id(id) {
        return Err(ScrapeError::InvalidInput("Invalid channel ID.".into()));
    }
    channel_page(&format!("https://www.youtube.com/channel/{id}"))
}

/// Shorts tab for a channel. RSS has no durations, so this list is the reliable
/// way to drop Shorts from an RSS fallback.
pub(super) fn shorts_page(id: &str) -> Result<Value, ScrapeError> {
    if !valid_channel_id(id) {
        return Err(ScrapeError::InvalidInput("Invalid channel ID.".into()));
    }
    channel_page(&format!("https://www.youtube.com/channel/{id}/shorts"))
}

pub fn resolve(input: &str) -> Result<Channel, ScrapeError> {
    let input = input.trim();
    if input.is_empty() || input.len() > 250 {
        return Err(ScrapeError::InvalidInput(
            "Enter a channel name, handle, or link.".into(),
        ));
    }
    let data = if let Some(url) = direct_page_url(input) {
        channel_page(&url)?
    } else {
        if !searchable(input) {
            return Err(ScrapeError::InvalidInput(
                "Enter at least two characters or a channel link.".into(),
            ));
        }
        let (search, _, _) = super::search_page(input)?;
        let id = channel_renderers(&search)
            .into_iter()
            .find_map(|renderer| {
                renderer
                    .get("channelId")
                    .and_then(Value::as_str)
                    .filter(|id| valid_channel_id(id))
            })
            .ok_or_else(|| ScrapeError::InvalidInput("No channel matched that name.".into()))?
            .to_owned();
        channel_page(&format!("https://www.youtube.com/channel/{id}"))?
    };
    parse_channel(&data)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn resolves_handles_links_and_plain_ids() {
        assert_eq!(
            direct_page_url("@한국어채널").as_deref(),
            Some("https://www.youtube.com/@한국어채널")
        );
        assert_eq!(
            direct_page_url("UCaaaaaaaaaaaaaaaaaaaaaa").as_deref(),
            Some("https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa")
        );
        assert_eq!(
            direct_page_url("https://www.youtube.com/@handle/videos").as_deref(),
            Some("https://www.youtube.com/@handle")
        );
        assert_eq!(
            direct_page_url("https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa").as_deref(),
            Some("https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa")
        );
        assert!(direct_page_url("check back").is_none());
    }

    #[test]
    fn parses_channel_metadata_and_uploads() {
        let data = json!({
            "metadata": {"channelMetadataRenderer": {
                "externalId": "UCaaaaaaaaaaaaaaaaaaaaaa",
                "title": "Channel &amp; friends"
            }},
            "sidebar": {"relatedPlaylists": {"uploads": "UUaaaaaaaaaaaaaaaaaaaaaa"}}
        });
        let channel = parse_channel(&data).unwrap();
        assert_eq!(channel.channel_id, "UCaaaaaaaaaaaaaaaaaaaaaa");
        assert_eq!(channel.title, "Channel & friends");
        assert_eq!(channel.uploads_playlist_id, "UUaaaaaaaaaaaaaaaaaaaaaa");
    }

    #[test]
    fn derives_uploads_playlist_when_the_page_omits_it() {
        let data = json!({"metadata": {"channelMetadataRenderer": {
            "externalId": "UCaaaaaaaaaaaaaaaaaaaaaa",
            "title": "Channel"
        }}});
        let channel = parse_channel(&data).unwrap();
        assert_eq!(channel.uploads_playlist_id, "UUaaaaaaaaaaaaaaaaaaaaaa");
    }

    #[test]
    fn suggestions_keep_handles_and_skip_invalid_ids() {
        let data = json!({"contents": {"contents": [
            {"channelRenderer": {
                "channelId": "UCaaaaaaaaaaaaaaaaaaaaaa",
                "title": {"runs": [{"text": "First"}]},
                "navigationEndpoint": {"browseEndpoint": {"canonicalBaseUrl": "/@first"}},
                "thumbnail": {"thumbnails": [{"url": "https://yt3.ggpht.com/first"}]}
            }},
            {"channelRenderer": {
                "channelId": "UCbbbbbbbbbbbbbbbbbbbbbb",
                "title": {"runs": [{"text": "Korean"}]},
                "navigationEndpoint": {"browseEndpoint": {
                    "canonicalBaseUrl": "/@%ED%95%9C%EA%B5%AD%EC%96%B4%20channel"
                }}
            }},
            {"channelRenderer": {"channelId": "bad", "title": {"simpleText": "skip"}}}
        ]}});
        let suggestions = parse_suggestions(&data);
        assert_eq!(suggestions.len(), 2);
        assert_eq!(suggestions[0].handle.as_deref(), Some("@first"));
        assert_eq!(suggestions[1].handle.as_deref(), Some("@한국어 channel"));
        assert!(suggestions[0].thumbnail.is_some());
    }

    #[test]
    fn validates_user_input_before_network() {
        assert!(resolve(" ").is_err());
        assert!(resolve(&"a".repeat(251)).is_err());
        assert!(resolve("a").is_err());
        assert!(searchable("짧"));
    }
}
