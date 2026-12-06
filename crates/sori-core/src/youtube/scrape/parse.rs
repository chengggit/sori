//! Navigation of YouTube page JSON. All functions are pure: they take page
//! text or a parsed value and return plain data, so fixtures can drive them.

use super::types::{Video, VideoDetails};
use scraper::Html;
use serde_json::Value;
use url::Url;

/// Extract a balanced JSON object starting at `{` from a page script.
fn balanced_object(text: &str, start: usize) -> Option<&str> {
    let bytes = text.as_bytes();
    if bytes.get(start) != Some(&b'{') {
        return None;
    }
    let mut depth = 0i32;
    let mut in_string = false;
    let mut escaped = false;
    for (offset, byte) in bytes.iter().enumerate().skip(start) {
        if in_string {
            if escaped {
                escaped = false;
            } else if *byte == b'\\' {
                escaped = true;
            } else if *byte == b'"' {
                in_string = false;
            }
            continue;
        }
        match *byte {
            b'"' => in_string = true,
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return text.get(start..=offset);
                }
            }
            _ => {}
        }
    }
    None
}

/// Offset where a JSON object starts, when it follows the marker directly.
/// `element` markers name a `<script>` tag whose body holds the JSON, so the
/// object follows the tag's `>`; assignment markers must be followed by `{`
/// straight away so `window["ytInitialData"] = JSON.parse(...)` is skipped.
fn json_start(html: &str, position: usize, marker_len: usize, element: bool) -> Option<usize> {
    let rest = &html[position + marker_len..];
    let skip = if element {
        rest.find('>').map(|end| end + 1)?
    } else {
        0
    };
    let offset = skip + rest[skip..].find(|c: char| !c.is_whitespace())?;
    (rest[offset..].starts_with('{')).then_some(position + marker_len + offset)
}

/// `ytInitialData` is embedded in search and channel pages, either as a script
/// assignment or as the JSON body of `<script id="yt-initial-data">`.
pub fn initial_data(html: &str) -> Option<Value> {
    for (marker, element) in [
        ("var ytInitialData =", false),
        ("ytInitialData =", false),
        ("id=\"yt-initial-data\"", true),
        ("id='yt-initial-data'", true),
        ("\"ytInitialData\":", false),
    ] {
        let Some(position) = html.find(marker) else {
            continue;
        };
        let Some(start) = json_start(html, position, marker.len(), element) else {
            continue;
        };
        if let Some(value) =
            balanced_object(html, start).and_then(|slice| serde_json::from_str(slice).ok())
        {
            return Some(value);
        }
    }
    None
}

/// Watch pages embed the player response separately from `ytInitialData`.
pub fn player_response(html: &str) -> Option<Value> {
    for (marker, element) in [
        ("var ytInitialPlayerResponse =", false),
        ("ytInitialPlayerResponse =", false),
        ("id=\"yt-initial-player-response\"", true),
        ("id='yt-initial-player-response'", true),
    ] {
        let Some(position) = html.find(marker) else {
            continue;
        };
        let Some(start) = json_start(html, position, marker.len(), element) else {
            continue;
        };
        if let Some(value) =
            balanced_object(html, start).and_then(|slice| serde_json::from_str(slice).ok())
        {
            return Some(value);
        }
    }
    None
}

/// Public web key and client version published in the page itself.
pub fn client_config(html: &str) -> (Option<String>, Option<String>) {
    fn quoted(html: &str, marker: &str) -> Option<String> {
        let position = html.find(marker)? + marker.len();
        let rest = &html[position..];
        let close = rest.find('"')?;
        (close > 0).then(|| rest[..close].to_owned())
    }
    (
        quoted(html, "\"INNERTUBE_API_KEY\":\""),
        quoted(html, "\"INNERTUBE_CLIENT_VERSION\":\""),
    )
}

/// InnerTube continuation token for "Load more"/scrolling.
pub fn continuation_token(data: &Value) -> Option<String> {
    fn find(value: &Value) -> Option<String> {
        match value {
            Value::Object(map) => {
                if let Some(token) = map
                    .get("continuationCommand")
                    .and_then(|command| command.get("token"))
                    .and_then(Value::as_str)
                {
                    if !token.is_empty() {
                        return Some(token.to_owned());
                    }
                }
                map.values().find_map(find)
            }
            Value::Array(items) => items.iter().find_map(find),
            _ => None,
        }
    }
    find(data)
}

/// Renderer text is either `{simpleText}` or `{runs: [{text}, ...]}`.
pub fn renderer_text(value: &Value) -> Option<String> {
    if let Some(text) = value.get("simpleText").and_then(Value::as_str) {
        return non_empty(text);
    }
    let runs = value.get("runs")?.as_array()?;
    let text: String = runs
        .iter()
        .filter_map(|run| run.get("text").and_then(Value::as_str))
        .collect();
    non_empty(&text)
}

fn non_empty(text: &str) -> Option<String> {
    let text = decode_html(text);
    (!text.trim().is_empty()).then_some(text)
}

/// Page titles and names arrive HTML-escaped even inside JSON.
pub fn decode_html(text: &str) -> String {
    Html::parse_fragment(text)
        .root_element()
        .text()
        .collect::<String>()
}

pub fn valid_video_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

pub fn valid_channel_id(id: &str) -> bool {
    id.len() == 24
        && id.starts_with("UC")
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

/// Title-based fallback for Shorts, matching the previous feed's behavior when
/// per-video details are unavailable.
pub fn short_by_title(title: &str) -> bool {
    let lower = title.to_lowercase();
    lower.contains("#shorts")
        || lower.contains("쇼츠")
        || lower
            .split(|c: char| !c.is_alphanumeric())
            .any(|word| word == "shorts")
}

/// Walk search page JSON in display order, collecting video renderers.
pub fn video_renderers(data: &Value) -> Vec<&Value> {
    let mut found = Vec::new();
    collect_by_key(data, "videoRenderer", &mut found);
    found
}

pub fn channel_renderers(data: &Value) -> Vec<&Value> {
    let mut found = Vec::new();
    collect_by_key(data, "channelRenderer", &mut found);
    found
}

/// First value stored under a key anywhere in a page tree.
pub fn first_value<'a>(value: &'a Value, key: &str) -> Option<&'a Value> {
    let mut found = Vec::new();
    collect_by_key(value, key, &mut found);
    found.into_iter().next()
}

fn collect_by_key<'a>(value: &'a Value, key: &str, output: &mut Vec<&'a Value>) {
    match value {
        Value::Object(map) => {
            if let Some(found) = map.get(key) {
                output.push(found);
            }
            for (name, child) in map {
                if name != key {
                    collect_by_key(child, key, output);
                }
            }
        }
        Value::Array(items) => {
            for item in items {
                collect_by_key(item, key, output);
            }
        }
        _ => {}
    }
}

/// Videos from a search page or an InnerTube continuation response.
pub fn parse_videos(data: &Value) -> Vec<Video> {
    video_renderers(data)
        .into_iter()
        .filter_map(|renderer| {
            let id = renderer.get("videoId")?.as_str()?;
            if !valid_video_id(id) {
                return None;
            }
            let views = views_from_text(
                renderer
                    .get("viewCountText")
                    .or_else(|| renderer.get("shortViewCountText")),
            );
            let duration = renderer
                .get("lengthText")
                .and_then(renderer_text)
                .and_then(|text| badge_seconds(&text));
            let thumbnail = renderer
                .get("channelThumbnailSupportedRenderers")
                .and_then(avatar_url);
            Some(Video {
                id: id.to_owned(),
                title: renderer_text(renderer.get("title")?)?,
                view_count: views,
                channel: renderer_text(
                    renderer
                        .get("ownerText")
                        .or_else(|| renderer.get("longBylineText"))
                        .or_else(|| renderer.get("shortBylineText"))?,
                )?,
                published_at: renderer.get("publishedTimeText").and_then(renderer_text),
                channel_thumbnail: thumbnail,
                duration_seconds: duration,
            })
        })
        .collect()
}

/// A trusted HTTPS YouTube image URL, or `None` for anything else. Page JSON
/// often uses protocol-relative URLs like `//yt3.ggpht.com/...`.
fn trusted_image(url: &str) -> Option<String> {
    let url = url
        .strip_prefix("//")
        .map(|rest| format!("https://{rest}"))
        .unwrap_or_else(|| url.to_owned());
    let parsed = Url::parse(&url).ok()?;
    (parsed.scheme() == "https"
        // Avatar hosts only. i.ytimg.com serves video thumbnails and must never
        // be mistaken for a channel icon.
        && matches!(
            parsed.host_str(),
            Some("yt3.ggpht.com" | "yt3.googleusercontent.com")
        ))
    .then_some(url)
}

/// Find an avatar in either renderer thumbnails or the newer avatarViewModel
/// shape (`avatarViewModel.image.sources[].url`), without trusting other hosts.
pub fn avatar_url(value: &Value) -> Option<String> {
    match value {
        Value::Object(map) => {
            if let Some(url) = map.get("url").and_then(Value::as_str) {
                if let Some(url) = trusted_image(url) {
                    return Some(url);
                }
            }
            for key in ["thumbnails", "sources"] {
                if let Some(found) = map.get(key).and_then(avatar_url) {
                    return Some(found);
                }
            }
            map.values().find_map(avatar_url)
        }
        Value::Array(items) => items.iter().find_map(avatar_url),
        _ => None,
    }
}

fn views_from_text(value: Option<&Value>) -> Option<u64> {
    let text = renderer_text(value?)?;
    text.split_whitespace().find_map(parse_views)
}

/// Parse compact view counts such as `254`, `3.1K`, `2.6M`, `1.1만회` or
/// `조회수 1.1만회` from localized page text.
fn parse_views(text: &str) -> Option<u64> {
    let compact = text.trim().replace([',', ' '], "");
    let start = compact.find(|character: char| character.is_ascii_digit())?;
    let mut text = &compact[start..];
    for suffix in ["views", "view", "회"] {
        if let Some(stripped) = text.strip_suffix(suffix) {
            text = stripped;
        }
    }
    let (number, multiplier): (&str, u64) = match text.chars().last()? {
        'K' | 'k' => (&text[..text.len() - 1], 1_000),
        'M' | 'm' => (&text[..text.len() - 1], 1_000_000),
        'B' | 'b' => (&text[..text.len() - 1], 1_000_000_000),
        '천' => (&text[..text.len() - '천'.len_utf8()], 1_000),
        '만' => (&text[..text.len() - '만'.len_utf8()], 10_000),
        '억' => (&text[..text.len() - '억'.len_utf8()], 100_000_000),
        '조' => (&text[..text.len() - '조'.len_utf8()], 1_000_000_000_000),
        _ => (text, 1),
    };
    let value = number.parse::<f64>().ok()?;
    (!value.is_sign_negative()).then(|| (value * multiplier as f64).round() as u64)
}

/// Parse a duration badge such as `3:20` or `1:02:03` into seconds.
fn badge_seconds(text: &str) -> Option<u64> {
    let parts: Vec<u64> = text
        .trim()
        .split(':')
        .map(|part| part.parse::<u64>().ok())
        .collect::<Option<Vec<_>>>()?;
    match parts.as_slice() {
        [minutes, seconds] if *seconds < 60 => Some(minutes * 60 + seconds),
        [hours, minutes, seconds] if *minutes < 60 && *seconds < 60 => {
            Some(hours * 3600 + minutes * 60 + seconds)
        }
        _ => None,
    }
}

/// Long-form videos from an uploads-playlist page. Duration badges let Shorts
/// be dropped without a request per video; RSS is kept only as a fallback.
pub fn playlist_videos(data: &Value, channel: &str) -> Vec<Video> {
    let mut found = Vec::new();
    collect_by_key(data, "lockupViewModel", &mut found);
    let videos: Vec<Video> = found
        .into_iter()
        .filter(|lock| {
            lock.get("contentType").and_then(Value::as_str) == Some("LOCKUP_CONTENT_TYPE_VIDEO")
        })
        .filter_map(|lock| {
            let id = lock.get("contentId")?.as_str()?;
            if !valid_video_id(id) {
                return None;
            }
            let metadata = lock.get("metadata")?.get("lockupMetadataViewModel")?;
            let title = decode_html(metadata.get("title")?.get("content")?.as_str()?);
            if title.is_empty() || short_by_title(&title) {
                return None;
            }
            let mut badges = Vec::new();
            collect_by_key(
                lock.get("contentImage")?,
                "thumbnailBadgeViewModel",
                &mut badges,
            );
            let seconds = badges
                .iter()
                .filter_map(|badge| badge.get("text").and_then(Value::as_str))
                .find_map(badge_seconds);
            // Shorts are one minute or less; anything up to three minutes was
            // dropped by the old feed as well.
            if seconds.is_some_and(|value| value <= 180) {
                return None;
            }
            let stats = metadata
                .get("metadata")
                .and_then(|value| value.get("contentMetadataViewModel"))
                .and_then(|value| value.get("metadataRows"))
                .and_then(Value::as_array)
                .and_then(|rows| rows.get(1))
                .and_then(|row| row.get("metadataParts"))
                .and_then(Value::as_array);
            let views_text = stats
                .and_then(|parts| parts.first())
                .and_then(|part| part.get("text"))
                .and_then(|text| text.get("content"))
                .and_then(Value::as_str);
            let view_count = views_text.and_then(parse_views);
            // YouTube labels streams "Streamed 2d ago"; the renderer only
            // needs the relative date.
            let published_at = stats
                .and_then(|parts| parts.last())
                .and_then(|part| part.get("text"))
                .and_then(|text| text.get("content"))
                .and_then(Value::as_str)
                .map(|text| text.strip_prefix("Streamed ").unwrap_or(text))
                .filter(|text| !text.is_empty())
                .map(str::to_owned);
            // The lockup already carries the uploader avatar, so the renderer
            // can show it without a separate watch-page request per video.
            let channel_thumbnail = metadata.get("image").and_then(avatar_url);
            Some(Video {
                id: id.to_owned(),
                title,
                channel: channel.to_owned(),
                published_at,
                channel_thumbnail,
                view_count,
                duration_seconds: seconds,
            })
        })
        .collect();
    drop_unbadged_streams(videos)
}

/// Ongoing live streams carry no duration badge on the playlist page. They are
/// dropped only when the page badges at least four in five rows, so a page
/// variant that omits badges does not empty the channel.
fn drop_unbadged_streams(videos: Vec<Video>) -> Vec<Video> {
    let total = videos.len();
    let badged = videos
        .iter()
        .filter(|video| video.duration_seconds.is_some())
        .count();
    if total == 0 || badged * 5 < total * 4 {
        return videos;
    }
    videos
        .into_iter()
        .filter(|video| video.duration_seconds.is_some())
        .collect()
}

/// Video IDs from a channel's Shorts tab. Entries use
/// `entityId: shorts-shelf-item-<videoId>`.
pub fn shorts(data: &Value) -> std::collections::HashSet<String> {
    let mut found = Vec::new();
    collect_by_key(data, "shortsLockupViewModel", &mut found);
    found
        .into_iter()
        .filter_map(|lock| {
            let id = lock.get("entityId")?.as_str()?;
            let id = id.strip_prefix("shorts-shelf-item-")?;
            valid_video_id(id).then(|| id.to_owned())
        })
        .collect()
}

/// Optional display metadata from a watch page's player response and page data.
pub fn player_details(player: &Value, page: Option<&Value>) -> Option<VideoDetails> {
    let details = player.get("videoDetails")?;
    let microformat = player
        .get("microformat")
        .and_then(|value| value.get("playerMicroformatRenderer"));
    Some(VideoDetails {
        // The player response has no channel icon. `videoOwnerRenderer` in the
        // page data is the uploader; earlier fallbacks used the video artwork.
        channel_thumbnail: page
            .and_then(|page| first_value(page, "videoOwnerRenderer"))
            .and_then(avatar_url)
            .or_else(|| {
                details
                    .get("channelThumbnailSupportedRenderers")
                    .and_then(avatar_url)
            }),
        view_count: details
            .get("viewCount")
            .and_then(Value::as_str)
            .and_then(|count| count.parse().ok()),
        published_at: microformat
            .and_then(|value| value.get("publishDate"))
            .and_then(Value::as_str)
            .filter(|date| !date.is_empty())
            .map(str::to_owned)
            .or_else(|| player.get("dateText").and_then(renderer_text)),
    })
}

#[cfg(test)]
mod tests {
    use super::super::types::ScrapeError;
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_initial_data_and_client_config_in_a_page() {
        let html = r#"<script>var ytInitialData = {"contents":{"a":1}};</script>
<script>"INNERTUBE_API_KEY":"public-key","INNERTUBE_CLIENT_VERSION":"2.20250101"</script>"#;
        assert_eq!(initial_data(html), Some(json!({"contents": {"a": 1}})));
        assert_eq!(
            client_config(html),
            (Some("public-key".into()), Some("2.20250101".into()))
        );
        assert_eq!(initial_data("<html>no data</html>"), None);
    }

    #[test]
    fn reads_initial_data_and_player_response_element_variants() {
        let initial = r#"<script id="yt-initial-data" type="application/json" nonce="n">{"contents":{"items":[]}}</script>
<script>var ytDataEl = document.getElementById('yt-initial-data');</script>"#;
        assert_eq!(
            initial_data(initial),
            Some(json!({"contents": {"items": []}}))
        );
        let player = r#"<script id="yt-initial-player-response" type="application/json">{"videoDetails":{"title":"One"}}</script>"#;
        assert_eq!(
            player_response(player),
            Some(json!({"videoDetails": {"title": "One"}}))
        );
    }

    #[test]
    fn reads_short_ids_from_a_channel_shorts_tab() {
        let data = json!({"contents": {"items": [
            {"shortsLockupViewModel": {"entityId": "shorts-shelf-item-dQw4w9WgXcQ"}},
            {"shortsLockupViewModel": {"entityId": "shorts-shelf-item-abcdefghijk"}},
            {"shortsLockupViewModel": {"entityId": "not-a-short-id"}}
        ]}});
        let found = shorts(&data);
        assert!(found.contains("dQw4w9WgXcQ"));
        assert!(found.contains("abcdefghijk"));
        assert_eq!(found.len(), 2);
    }

    #[test]
    fn a_200_page_without_initial_data_is_malformed() {
        let html = "<html><body><script>var unrelated = {};</script></body></html>";
        let result = initial_data(html).ok_or(ScrapeError::Malformed);
        assert_eq!(result.err(), Some(ScrapeError::Malformed));
    }

    #[test]
    fn parses_video_renderers_and_continuations() {
        let data = json!({
            "contents": {"section": {"contents": [
                {"videoRenderer": {
                    "videoId": "dQw4w9WgXcQ",
                    "title": {"runs": [{"text": "One &amp; Two"}]},
                    "ownerText": {"runs": [{"text": "Channel"}]},
                    "publishedTimeText": {"simpleText": "2 days ago"},
                    "viewCountText": {"simpleText": "511,576 views"},
                    "lengthText": {"simpleText": "17:17"},
                    "channelThumbnailSupportedRenderers": {"channelThumbnailWithLinkRenderer": {
                        "thumbnail": {"thumbnails": [{"url": "https://yt3.ggpht.com/channel"}]}
                    }}
                }},
                {"videoRenderer": {"videoId": "invalid", "title": {"simpleText": "bad"}}},
                {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "next-page"}}}}
            ]}}
        });
        let videos = parse_videos(&data);
        assert_eq!(videos.len(), 1);
        assert_eq!(videos[0].title, "One & Two");
        assert_eq!(videos[0].channel, "Channel");
        assert_eq!(videos[0].published_at.as_deref(), Some("2 days ago"));
        assert_eq!(videos[0].view_count, Some(511_576));
        assert_eq!(videos[0].duration_seconds, Some(1037));
        assert_eq!(
            videos[0].channel_thumbnail.as_deref(),
            Some("https://yt3.ggpht.com/channel")
        );
        assert_eq!(continuation_token(&data).as_deref(), Some("next-page"));
    }

    #[test]
    fn rejects_untrusted_avatar_urls() {
        let bad = json!({"thumbnails": [{"url": "http://example.com/avatar.jpg"}]});
        let video_art =
            json!({"thumbnails": [{"url": "https://i.ytimg.com/vi/x/maxresdefault.jpg"}]});
        let good = json!({"thumbnails": [{"url": "https://yt3.ggpht.com/avatar"}]});
        assert!(avatar_url(&bad).is_none());
        assert!(avatar_url(&video_art).is_none());
        assert_eq!(
            avatar_url(&good).as_deref(),
            Some("https://yt3.ggpht.com/avatar")
        );
    }

    #[test]
    fn normalizes_protocol_relative_artwork() {
        let data = json!({"thumbnails": [{"url": "//yt3.ggpht.com/channel"}]});
        assert_eq!(
            avatar_url(&data).as_deref(),
            Some("https://yt3.ggpht.com/channel")
        );
    }

    #[test]
    fn reads_the_newer_avatar_view_model() {
        let data = json!({
            "avatar": {"avatarViewModel": {"image": {"sources": [
                {"url": "https://yt3.googleusercontent.com/channel-avatar=s68"}
            ]}}}
        });
        assert_eq!(
            avatar_url(&data).as_deref(),
            Some("https://yt3.googleusercontent.com/channel-avatar=s68")
        );
    }

    #[test]
    fn reads_player_details_from_the_video_owner() {
        let player = json!({
            "videoDetails": {"viewCount": "1234", "lengthSeconds": "213"},
            "microformat": {"playerMicroformatRenderer": {
                "publishDate": "2025-01-02",
                "thumbnail": {"thumbnails": [{"url": "https://i.ytimg.com/vi/x/maxresdefault.jpg"}]}
            }}
        });
        let page = json!({
            "videoOwnerRenderer": {"thumbnail": {"thumbnails": [
                {"url": "https://yt3.ggpht.com/channel"}
            ]}}
        });
        let details = player_details(&player, Some(&page)).unwrap();
        assert_eq!(details.view_count, Some(1234));
        assert_eq!(details.published_at.as_deref(), Some("2025-01-02"));
        // Video artwork is never a channel icon.
        assert_eq!(
            details.channel_thumbnail.as_deref(),
            Some("https://yt3.ggpht.com/channel")
        );
        assert!(player_details(&player, None)
            .unwrap()
            .channel_thumbnail
            .is_none());
    }

    #[test]
    fn parses_compact_view_counts() {
        assert_eq!(parse_views("254"), Some(254));
        assert_eq!(parse_views("3.1K"), Some(3100));
        assert_eq!(parse_views("2.6M"), Some(2_600_000));
        assert_eq!(parse_views("1,200"), Some(1200));
        assert_eq!(parse_views("1.1만회"), Some(11_000));
        assert_eq!(parse_views("조회수 1.1만회"), Some(11_000));
        assert_eq!(parse_views("1.2천"), Some(1_200));
        assert_eq!(parse_views("3억"), Some(300_000_000));
        assert_eq!(parse_views("9,300 views"), Some(9_300));
        assert_eq!(parse_views("views"), None);
    }

    #[test]
    fn parses_korean_localized_video_renderers() {
        let data = json!({
            "contents": {"section": {"contents": [
                {"videoRenderer": {
                    "videoId": "dQw4w9WgXcQ",
                    "title": {"simpleText": "한국어 영상"},
                    "ownerText": {"simpleText": "채널"},
                    "publishedTimeText": {"simpleText": "5일 전"},
                    "viewCountText": {"simpleText": "조회수 1.1만회"}
                }}
            ]}}
        });
        let videos = parse_videos(&data);
        assert_eq!(videos.len(), 1);
        assert_eq!(videos[0].view_count, Some(11_000));
        assert_eq!(videos[0].published_at.as_deref(), Some("5일 전"));
    }

    #[test]
    fn title_filters_handle_punctuation_and_case() {
        assert!(short_by_title("Quick tip #Shorts"));
        assert!(short_by_title("한국어 쇼츠 모음"));
        assert!(!short_by_title("Shortsighted planning"));
    }

    #[test]
    fn a_long_video_that_mentions_live_in_its_title_is_kept() {
        // Only live status, never the title word, decides; the word alone
        // dropped legitimate uploads such as "Live from Seoul".
        let data = json!({"contents": {"items": [
            badge_row("dQw4w9WgXcQ", "Live from Seoul", Some("42:10")),
            badge_row("abcdefghijk", "[라이브] 예절 특집", Some("1:22:00")),
            badge_row("abcdefghijl", "Where she lives", Some("18:05"))
        ]}});
        let videos = playlist_videos(&data, "Channel");
        assert_eq!(videos.len(), 3);
    }

    #[test]
    fn playlist_parsing_drops_shorts_and_keeps_long_form() {
        let data = json!({"contents": {"items": [
            {"lockupViewModel": {
                "contentId": "dQw4w9WgXcQ",
                "contentType": "LOCKUP_CONTENT_TYPE_VIDEO",
                "metadata": {"lockupMetadataViewModel": {
                    "title": {"content": "A long lesson"},
                    "image": {"decoratedAvatarViewModel": {"avatar": {"avatarViewModel": {"image": {
                        "sources": [{"url": "https://yt3.ggpht.com/channel-avatar"}]
                    }}}}},
                    "metadata": {"contentMetadataViewModel": {"metadataRows": [
                        {"metadataParts": [{"text": {"content": "Channel"}}]},
                        {"metadataParts": [{"text": {"content": "조회수 9,300회"}}, {"text": {"content": "5일 전"}}]}
                    ]}}
                }},
                "contentImage": {"thumbnailViewModel": {"overlays": [
                    {"thumbnailBottomOverlayViewModel": {"badges": [
                        {"thumbnailBadgeViewModel": {"text": "34:18"}}
                    ]}}
                ]}}
            }},
            {"lockupViewModel": {
                "contentId": "abcdefghijk",
                "contentType": "LOCKUP_CONTENT_TYPE_VIDEO",
                "metadata": {"lockupMetadataViewModel": {"title": {"content": "A short"}}},
                "contentImage": {"thumbnailViewModel": {"overlays": [
                    {"thumbnailBottomOverlayViewModel": {"badges": [
                        {"thumbnailBadgeViewModel": {"text": "0:43"}}
                    ]}}
                ]}}
            }},
            {"lockupViewModel": {
                "contentId": "badid",
                "contentType": "LOCKUP_CONTENT_TYPE_PLAYLIST"
            }}
        ]}});
        let videos = playlist_videos(&data, "Channel");
        assert_eq!(videos.len(), 1);
        assert_eq!(videos[0].id, "dQw4w9WgXcQ");
        assert_eq!(videos[0].channel, "Channel");
        assert_eq!(videos[0].published_at.as_deref(), Some("5일 전"));
        assert_eq!(videos[0].view_count, Some(9300));
        assert_eq!(videos[0].duration_seconds, Some(2058));
        assert_eq!(
            videos[0].channel_thumbnail.as_deref(),
            Some("https://yt3.ggpht.com/channel-avatar")
        );
    }

    fn badge_row(id: &str, title: &str, badge: Option<&str>) -> serde_json::Value {
        let overlays = match badge {
            Some(text) => json!([{"thumbnailBottomOverlayViewModel": {"badges": [
                {"thumbnailBadgeViewModel": {"text": text}}
            ]}}]),
            None => json!([]),
        };
        json!({"lockupViewModel": {
            "contentId": id,
            "contentType": "LOCKUP_CONTENT_TYPE_VIDEO",
            "metadata": {"lockupMetadataViewModel": {
                "title": {"content": title},
                "metadata": {"contentMetadataViewModel": {"metadataRows": [
                    {"metadataParts": [{"text": {"content": "Channel"}}]},
                    {"metadataParts": [{"text": {"content": "조회수 9,300회"}}, {"text": {"content": "5일 전"}}]}
                ]}}
            }},
            "contentImage": {"thumbnailViewModel": {"overlays": overlays}}
        }})
    }

    #[test]
    fn playlist_parsing_drops_an_ongoing_stream_when_rows_carry_badges() {
        // An ongoing live stream has no duration badge, unlike its neighbours.
        let data = json!({"contents": {"items": [
            badge_row("dQw4w9WgXcQ", "A long lesson", Some("34:18")),
            badge_row("abcdefghijk", "Ongoing stream", None),
            badge_row("abcdefghijl", "Another lesson", Some("21:00")),
            badge_row("abcdefghijm", "A third lesson", Some("1:02:00")),
            badge_row("abcdefghijn", "A fourth lesson", Some("12:30"))
        ]}});
        let videos = playlist_videos(&data, "Channel");
        assert_eq!(
            videos
                .iter()
                .map(|video| video.id.as_str())
                .collect::<Vec<_>>(),
            ["dQw4w9WgXcQ", "abcdefghijl", "abcdefghijm", "abcdefghijn"]
        );
    }

    #[test]
    fn playlist_parsing_keeps_unknown_durations_when_a_page_omits_badges() {
        // A page variant without badges must not empty the channel.
        let data = json!({"contents": {"items": [
            badge_row("dQw4w9WgXcQ", "A lesson", None),
            badge_row("abcdefghijk", "Another lesson", None),
            badge_row("abcdefghijl", "A badged lesson", Some("12:00")),
            badge_row("abcdefghijm", "A last lesson", None)
        ]}});
        let videos = playlist_videos(&data, "Channel");
        assert_eq!(videos.len(), 4);
        assert_eq!(videos[0].duration_seconds, None);
    }
}
