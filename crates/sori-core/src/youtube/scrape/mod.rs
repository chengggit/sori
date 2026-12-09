//! Self-contained keyless YouTube scraper.
//!
//! The app calls only the functions in this facade. Modules inside the folder
//! take plain inputs, return plain structs or `ScrapeError`, and never touch
//! SQLite, command types, the bridge envelope, napi or app paths. Moving the
//! folder into its own crate later is a path change, not a rewrite.

mod channel;
mod http;
mod parallel;
mod parse;
mod playlist;
mod rss;
mod types;

pub use types::{Channel, ChannelSuggestion, Details, Profiles, ScrapeError, SearchPage, Video};

use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::Duration;
use url::Url;

const CACHE_TTL: Duration = Duration::from_secs(15 * 60);
const MAX_BATCH: usize = 50;
/// Requests per batch run at once. YouTube pushback is the limiting factor, not
/// this machine, so keep the bound low.
const BATCH_WORKERS: usize = 8;
/// The feed fans out further than a card batch (each worker may fall back to a
/// Shorts page and RSS), so it commits fewer requests at once.
const FEED_WORKERS: usize = 6;
/// Target number of videos returned by one feed. The renderer builds a card
/// per video, so its cost scales with this total rather than with the request
/// count; the budget is shared across subscriptions.
const MAX_FEED_VIDEOS: usize = 300;
/// Newest uploads kept per subscription once the budget is divided up, so
/// every channel that loads stays represented even in a large library.
const MIN_FEED_PER_CHANNEL: usize = 5;

/// Videos kept from each subscription: the shared budget divided evenly, never
/// below the per-channel floor. Based on the subscription count rather than
/// the channels that loaded, so a failed channel cannot reshuffle the quotas.
fn feed_quota(subscriptions: usize) -> usize {
    (MAX_FEED_VIDEOS / subscriptions.max(1)).max(MIN_FEED_PER_CHANNEL)
}

/// A channel that could not be refreshed by either playlist or RSS.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedFailure {
    channel_id: String,
    channel_title: String,
    message: String,
}

/// Successful feed videos plus the channels that failed completely.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Feed {
    videos: Vec<Video>,
    failures: Vec<FeedFailure>,
}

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

/// RSS uploads with Shorts removed. RSS carries no duration, so the channel's
/// Shorts tab is the reliable way to drop Shorts that have no title hint.
fn rss_uploads(channel: &Channel) -> Result<Vec<Video>, ScrapeError> {
    let shorts = channel::shorts_page(&channel.channel_id)
        .map(|page| parse::shorts(&page))
        .unwrap_or_default();
    Ok(rss::fetch(&channel.channel_id)?
        .into_iter()
        .filter(|video| !shorts.contains(&video.id) && !parse::short_by_title(&video.title))
        .collect())
}

/// Uploads for one subscription: its `UU...` playlist, falling back to RSS.
/// An empty playlist page delegates to RSS but still swallows an RSS failure,
/// because the playlist itself answered; only a failed playlist reports the
/// RSS error to the feed caller.
fn channel_uploads(channel: &Channel) -> (Vec<Video>, Option<ScrapeError>) {
    let playlist = if channel.uploads_playlist_id.is_empty() {
        format!("UU{}", &channel.channel_id[2..])
    } else {
        channel.uploads_playlist_id.clone()
    };
    match playlist::fetch(&playlist, &channel.title) {
        Ok(items) if !items.is_empty() => (items, None),
        // An empty or unavailable playlist page falls back to RSS, so a page
        // variant never empties a channel or skips the Shorts filter.
        Ok(_) => (rss_uploads(channel).unwrap_or_default(), None),
        Err(_) => match rss_uploads(channel) {
            Ok(items) => (items, None),
            Err(error) => (Vec::new(), Some(error)),
        },
    }
}

/// Recent uploads for each subscription, from its `UU...` uploads playlist.
/// The playlist page carries duration badges, so Shorts are removed while
/// leaving many more long-form rows than the 15-entry RSS feed. RSS is a
/// fallback when a playlist is unavailable. One page per channel; no pagination.
/// Each subscription contributes its newest `feed_quota` uploads, bounding the
/// rendered feed to roughly `MAX_FEED_VIDEOS` videos.
pub fn feed(channels: &[Channel]) -> Result<Feed, ScrapeError> {
    if channels.is_empty() {
        return Ok(Feed {
            videos: Vec::new(),
            failures: Vec::new(),
        });
    }
    let mut videos = Vec::new();
    let mut failures = Vec::new();
    let mut seen = HashSet::new();
    let mut first_error = None;
    // Results stay in subscription order, so dedupe and failure reporting do
    // not depend on which worker finished first.
    let mut uploads = parallel::parallel_map(channels, FEED_WORKERS, channel_uploads);
    let quota = feed_quota(channels.len());
    for (items, _) in &mut uploads {
        items.truncate(quota);
    }
    for (channel, (items, error)) in channels.iter().zip(uploads) {
        if let Some(error) = error {
            let message = error.message();
            first_error.get_or_insert(error);
            failures.push(FeedFailure {
                channel_id: channel.channel_id.clone(),
                channel_title: channel.title.clone(),
                message,
            });
            continue;
        }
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
    Ok(Feed { videos, failures })
}

/// Optional per-video display metadata, capped like the previous API batch.
pub fn video_details(ids: &[String]) -> Result<Details, ScrapeError> {
    if ids.len() > MAX_BATCH || ids.iter().any(|id| !parse::valid_video_id(id)) {
        return Err(ScrapeError::InvalidInput(
            "Invalid YouTube video IDs.".into(),
        ));
    }
    let found = parallel::parallel_map(ids, BATCH_WORKERS, |id| {
        let url = format!("https://www.youtube.com/watch?v={id}");
        // Optional metadata never fails a card render.
        let body = http::cached(&format!("video:{id}"), CACHE_TTL, || http::get(&url)).ok()?;
        let html = String::from_utf8_lossy(&body);
        let player = parse::player_response(&html);
        let page = parse::initial_data(&html);
        let data = player.as_ref().or(page.as_ref());
        let details = data.and_then(|data| parse::player_details(data, page.as_ref()))?;
        Some((id.clone(), details))
    });
    Ok(found.into_iter().flatten().collect())
}

/// Channel avatars, capped like the previous API batch.
pub fn channel_profiles(ids: &[String]) -> Result<Profiles, ScrapeError> {
    if ids.len() > MAX_BATCH || ids.iter().any(|id| !parse::valid_channel_id(id)) {
        return Err(ScrapeError::InvalidInput("Invalid channel IDs.".into()));
    }
    let found = parallel::parallel_map(ids, BATCH_WORKERS, |id| {
        let data = channel::page_for_id(id).ok()?;
        let url = parse::first_value(&data, "avatar").and_then(parse::avatar_url)?;
        Some((id.clone(), url))
    });
    Ok(found.into_iter().flatten().collect())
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

    const GOOD_CHANNEL: &str = "UCaaaaaaaaaaaaaaaaaaaaaa";
    const BAD_PLAYLIST: &str = "not-a-playlist";
    const RSS_VIDEO: &str = r#"<feed><entry><videoId>dQw4w9WgXcQ</videoId><title>RSS video</title><author><name>Channel</name></author></entry></feed>"#;

    fn rss_feed(ids: &[&str]) -> String {
        let entries: String = ids
            .iter()
            .map(|id| {
                format!(
                    r#"<entry><videoId>{id}</videoId><title>Video {id}</title><author><name>Channel</name></author></entry>"#
                )
            })
            .collect();
        format!("<feed>{entries}</feed>")
    }

    fn test_channel(id: &str, title: &str, playlist: &str) -> Channel {
        Channel {
            channel_id: id.into(),
            title: title.into(),
            uploads_playlist_id: playlist.into(),
        }
    }

    fn shorts_key(channel_id: &str) -> String {
        format!("channel:https://www.youtube.com/channel/{channel_id}/shorts")
    }

    /// Cache a channel Shorts tab so RSS-fallback tests stay offline.
    fn cache_shorts(channel_id: &str, html: &str) {
        http::cache_for_test(&shorts_key(channel_id), html.as_bytes());
    }

    const NO_SHORTS: &str =
        r#"<html><script>var ytInitialData = {"contents": {"items": []}}</script></html>"#;

    #[test]
    fn facade_validates_batches_before_network() {
        assert!(video_details(&["bad".into()]).is_err());
        assert!(video_details(&vec!["dQw4w9WgXcQ".into(); MAX_BATCH + 1]).is_err());
        assert!(channel_profiles(&["bad".into()]).is_err());
        assert!(feed(&[]).unwrap().videos.is_empty());
        assert!(search(" ", "").unwrap().videos.is_empty());
        assert!(search_channels(" ").unwrap().is_empty());
    }

    const WATCH_PAGE: &str = r#"<script>var ytInitialPlayerResponse = {
        "videoDetails": {"viewCount": "1234"},
        "microformat": {"playerMicroformatRenderer": {"publishDate": "2025-01-02"}}
    };</script>"#;

    const CHANNEL_PAGE: &str = r#"<script>var ytInitialData = {"header": {"avatar": {
        "thumbnails": [{"url": "https://yt3.ggpht.com/avatar"}]
    }}};</script>"#;

    #[test]
    fn details_batch_reads_every_seeded_watch_page() {
        let _guard = http::test_lock();
        http::reset();
        let ids = vec!["dQw4w9WgXcQ".into(), "abcdefghijk".into()];
        for id in &ids {
            http::cache_for_test(&format!("video:{id}"), WATCH_PAGE.as_bytes());
        }

        let result = video_details(&ids).unwrap();

        assert_eq!(result.len(), 2);
        assert_eq!(result["dQw4w9WgXcQ"].view_count, Some(1234));
        assert_eq!(
            result["dQw4w9WgXcQ"].published_at.as_deref(),
            Some("2025-01-02")
        );
    }

    #[test]
    fn profile_batch_reads_every_seeded_channel_page() {
        let _guard = http::test_lock();
        http::reset();
        let ids = vec![
            GOOD_CHANNEL.to_owned(),
            "UCbbbbbbbbbbbbbbbbbbbbbb".to_owned(),
        ];
        for id in &ids {
            http::cache_for_test(
                &format!("channel:https://www.youtube.com/channel/{id}"),
                CHANNEL_PAGE.as_bytes(),
            );
        }

        let result = channel_profiles(&ids).unwrap();

        assert_eq!(result.len(), 2);
        assert_eq!(result[GOOD_CHANNEL], "https://yt3.ggpht.com/avatar");
    }

    #[test]
    fn partial_feed_returns_successful_videos_and_channel_failures() {
        let _guard = http::test_lock();
        http::reset();
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), RSS_VIDEO.as_bytes());
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);

        let result = feed(&[
            test_channel(GOOD_CHANNEL, "Healthy", BAD_PLAYLIST),
            test_channel("bad", "Broken", BAD_PLAYLIST),
        ])
        .unwrap();

        assert_eq!(result.videos.len(), 1);
        assert_eq!(result.videos[0].id, "dQw4w9WgXcQ");
        assert_eq!(result.failures.len(), 1);
        assert_eq!(result.failures[0].channel_id, "bad");
        assert_eq!(result.failures[0].channel_title, "Broken");
        assert!(result.failures[0].message.contains("Invalid channel ID"));

        let value = serde_json::to_value(&result).unwrap();
        assert_eq!(value["videos"][0]["id"], "dQw4w9WgXcQ");
        assert_eq!(value["failures"][0]["channelId"], "bad");
        assert_eq!(value["failures"][0]["channelTitle"], "Broken");
        assert!(value["failures"][0]["message"]
            .as_str()
            .unwrap()
            .contains("Invalid channel ID"));
    }

    #[test]
    fn rss_fallback_success_is_not_reported_as_a_failure() {
        let _guard = http::test_lock();
        http::reset();
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), RSS_VIDEO.as_bytes());
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);

        let result = feed(&[test_channel(GOOD_CHANNEL, "Healthy", BAD_PLAYLIST)]).unwrap();

        assert_eq!(result.videos.len(), 1);
        assert!(result.failures.is_empty());
    }

    #[test]
    fn an_empty_playlist_page_falls_back_to_rss() {
        let _guard = http::test_lock();
        http::reset();
        let playlist = "UUaaaaaaaaaaaaaaaaaaaaaa";
        // A page variant can parse without exposing uploads; RSS then keeps
        // the channel from silently disappearing from the feed.
        let page = r#"<html><script id="yt-initial-data" type="application/json">{"contents": {"items": []}}</script></html>"#;
        http::cache_for_test(&format!("playlist:{playlist}"), page.as_bytes());
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), RSS_VIDEO.as_bytes());
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);

        let result = feed(&[test_channel(GOOD_CHANNEL, "Healthy", playlist)]).unwrap();

        assert_eq!(result.videos.len(), 1);
        assert_eq!(result.videos[0].id, "dQw4w9WgXcQ");
        assert!(result.failures.is_empty());
    }

    #[test]
    fn rss_fallback_drops_shorts_listed_on_the_shorts_tab() {
        let _guard = http::test_lock();
        http::reset();
        // RSS has no durations, and the Short's title carries no hint.
        let rss = r#"<feed>
            <entry><videoId>dQw4w9WgXcQ</videoId><title>Full episode</title><author><name>Channel</name></author></entry>
            <entry><videoId>abcdefghijk</videoId><title>Unmarked clip</title><author><name>Channel</name></author></entry>
        </feed>"#;
        let shorts = r#"<html><script>var ytInitialData = {"contents": {"items": [
            {"shortsLockupViewModel": {"entityId": "shorts-shelf-item-abcdefghijk"}}
        ]}}</script></html>"#;
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), rss.as_bytes());
        cache_shorts(GOOD_CHANNEL, shorts);

        let result = feed(&[test_channel(GOOD_CHANNEL, "Healthy", BAD_PLAYLIST)]).unwrap();

        assert_eq!(
            result
                .videos
                .iter()
                .map(|video| video.id.as_str())
                .collect::<Vec<_>>(),
            ["dQw4w9WgXcQ"]
        );
        assert!(result.failures.is_empty());
    }

    #[test]
    fn empty_successful_channel_is_not_reported_as_a_failure() {
        let _guard = http::test_lock();
        http::reset();
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), b"<feed></feed>");
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);

        let result = feed(&[test_channel(GOOD_CHANNEL, "Empty", BAD_PLAYLIST)]).unwrap();

        assert!(result.videos.is_empty());
        assert!(result.failures.is_empty());
    }

    #[test]
    fn an_empty_playlist_page_swallows_an_rss_failure() {
        let _guard = http::test_lock();
        http::reset();
        // The playlist answered, so the RSS fallback is tried; an invalid
        // channel id makes that fallback fail without touching the network.
        let playlist = "UUaaaaaaaaaaaaaaaaaaaaaa";
        let page = r#"<html><script id="yt-initial-data" type="application/json">{"contents": {"items": []}}</script></html>"#;
        http::cache_for_test(&format!("playlist:{playlist}"), page.as_bytes());

        let result = feed(&[test_channel("bad", "Broken", playlist)]).unwrap();

        assert!(result.videos.is_empty());
        assert!(result.failures.is_empty());
    }

    #[test]
    fn feed_keeps_channel_order_and_dedupes_across_channels() {
        let _guard = http::test_lock();
        http::reset();
        let other = "UCbbbbbbbbbbbbbbbbbbbbbb";
        http::cache_for_test(
            &format!("rss:{GOOD_CHANNEL}"),
            rss_feed(&["dQw4w9WgXcQ", "abcdefghijk"]).as_bytes(),
        );
        http::cache_for_test(
            &format!("rss:{other}"),
            rss_feed(&["dQw4w9WgXcQ", "hijklmnopqr"]).as_bytes(),
        );
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);
        cache_shorts(other, NO_SHORTS);

        let result = feed(&[
            test_channel(GOOD_CHANNEL, "First", BAD_PLAYLIST),
            test_channel(other, "Second", BAD_PLAYLIST),
        ])
        .unwrap();

        let ids: Vec<_> = result
            .videos
            .iter()
            .map(|video| video.id.as_str())
            .collect();
        assert_eq!(ids, ["dQw4w9WgXcQ", "abcdefghijk", "hijklmnopqr"]);
        assert!(result.failures.is_empty());
    }

    #[test]
    fn feed_quota_shares_the_budget_and_keeps_a_floor() {
        assert_eq!(feed_quota(0), MAX_FEED_VIDEOS);
        assert_eq!(feed_quota(1), MAX_FEED_VIDEOS);
        assert_eq!(feed_quota(10), 30);
        assert_eq!(feed_quota(20), 15);
        assert_eq!(feed_quota(50), 6);
        assert_eq!(feed_quota(60), MIN_FEED_PER_CHANNEL);
        assert_eq!(feed_quota(500), MIN_FEED_PER_CHANNEL);
    }

    #[test]
    fn feed_keeps_only_the_newest_quota_per_channel() {
        let _guard = http::test_lock();
        http::reset();
        // 60 subscriptions put the quota at the 5-per-channel floor; seed 7
        // uploads each so trimming, not availability, decides the total.
        let channels: Vec<Channel> = (0..60)
            .map(|index| {
                let channel_id = format!("UC{index:022}");
                cache_shorts(&channel_id, NO_SHORTS);
                let ids: Vec<String> = (0..7)
                    .map(|slot| format!("{:011}", index * 10 + slot))
                    .collect();
                let refs: Vec<&str> = ids.iter().map(String::as_str).collect();
                http::cache_for_test(&format!("rss:{channel_id}"), rss_feed(&refs).as_bytes());
                test_channel(&channel_id, "Channel", BAD_PLAYLIST)
            })
            .collect();

        let result = feed(&channels).unwrap();

        assert_eq!(result.videos.len(), MAX_FEED_VIDEOS);
        assert!(result.failures.is_empty());
        // The newest five of the first and last channels survive, in order.
        let first: Vec<_> = result
            .videos
            .iter()
            .take(5)
            .map(|video| video.id.as_str())
            .collect();
        assert_eq!(
            first,
            [
                "00000000000",
                "00000000001",
                "00000000002",
                "00000000003",
                "00000000004"
            ]
        );
        let last: Vec<_> = result
            .videos
            .iter()
            .rev()
            .take(5)
            .map(|video| video.id.as_str())
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>();
        assert_eq!(
            last,
            [
                "00000000590",
                "00000000591",
                "00000000592",
                "00000000593",
                "00000000594"
            ]
        );
    }

    #[test]
    fn parallel_feed_reports_failures_in_channel_order() {
        let _guard = http::test_lock();
        http::reset();
        http::cache_for_test(&format!("rss:{GOOD_CHANNEL}"), RSS_VIDEO.as_bytes());
        cache_shorts(GOOD_CHANNEL, NO_SHORTS);

        let result = feed(&[
            test_channel("bad1", "First broken", BAD_PLAYLIST),
            test_channel(GOOD_CHANNEL, "Healthy", BAD_PLAYLIST),
            test_channel("bad2", "Second broken", BAD_PLAYLIST),
        ])
        .unwrap();

        assert_eq!(result.videos.len(), 1);
        let failed: Vec<_> = result
            .failures
            .iter()
            .map(|failure| failure.channel_id.as_str())
            .collect();
        assert_eq!(failed, ["bad1", "bad2"]);
    }

    #[test]
    fn all_failing_channels_keep_the_existing_error_behavior() {
        let _guard = http::test_lock();
        http::reset();

        let error = feed(&[test_channel("bad", "Broken", BAD_PLAYLIST)]).unwrap_err();

        assert!(matches!(error, ScrapeError::InvalidInput(_)));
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
