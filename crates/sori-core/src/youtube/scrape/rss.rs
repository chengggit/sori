//! Keyless uploads feed: YouTube's public Atom endpoint, ~15 recent videos,
//! no pagination. Separate from InnerTube, so it survives search pushback.

use super::http;
use super::parse::{decode_html, valid_channel_id, valid_video_id};
use super::types::{ScrapeError, Video};
use roxmltree::Node;
use std::time::Duration;

const CACHE_TTL: Duration = Duration::from_secs(5 * 60);

fn child_text(node: Node<'_, '_>, name: &str) -> Option<String> {
    node.children()
        .find(|child| child.has_tag_name(name))
        .and_then(|child| child.text())
        .map(|text| decode_html(text.trim()))
        .filter(|text| !text.is_empty())
}

pub fn parse_feed(xml: &str) -> Result<Vec<Video>, ScrapeError> {
    let document = roxmltree::Document::parse(xml).map_err(|_| ScrapeError::Malformed)?;
    let root = document.root_element();
    if !root.has_tag_name("feed") {
        return Err(ScrapeError::Malformed);
    }
    Ok(root
        .descendants()
        .filter(|node| node.has_tag_name("entry"))
        .filter_map(|entry| {
            let id = child_text(entry, "videoId")?;
            if !valid_video_id(&id) {
                return None;
            }
            let title = child_text(entry, "title")?;
            let channel = entry
                .children()
                .find(|child| child.has_tag_name("author"))
                .and_then(|author| child_text(author, "name"))?;
            Some(Video {
                id,
                title,
                channel,
                published_at: child_text(entry, "published"),
                channel_thumbnail: None,
                view_count: None,
                duration_seconds: None,
            })
        })
        .collect())
}

pub fn fetch(channel_id: &str) -> Result<Vec<Video>, ScrapeError> {
    if !valid_channel_id(channel_id) {
        return Err(ScrapeError::InvalidInput("Invalid channel ID.".into()));
    }
    let url = format!("https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}");
    let body = http::cached(&format!("rss:{channel_id}"), CACHE_TTL, || http::get(&url))?;
    parse_feed(&String::from_utf8_lossy(&body))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_public_atom_feed() {
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <yt:videoId>dQw4w9WgXcQ</yt:videoId>
    <title>First &amp; foremost</title>
    <published>2025-01-02T03:04:05+00:00</published>
    <author><name>Channel</name><uri>https://www.youtube.com/channel/UCaaaaaaaaaaaaaaaaaaaaaa</uri></author>
  </entry>
  <entry>
    <yt:videoId>bad</yt:videoId>
    <title>Skipped</title>
    <author><name>Channel</name></author>
  </entry>
</feed>"#;
        let videos = parse_feed(xml).unwrap();
        assert_eq!(videos.len(), 1);
        assert_eq!(videos[0].id, "dQw4w9WgXcQ");
        assert_eq!(videos[0].title, "First & foremost");
        assert_eq!(videos[0].channel, "Channel");
        assert_eq!(
            videos[0].published_at.as_deref(),
            Some("2025-01-02T03:04:05+00:00")
        );
    }

    #[test]
    fn empty_feed_is_valid_but_broken_xml_is_not() {
        assert!(
            parse_feed("<feed xmlns='http://www.w3.org/2005/Atom'></feed>")
                .unwrap()
                .is_empty()
        );
        assert!(parse_feed("<html>consent</html>").is_err());
        assert!(parse_feed("<feed><entry>").is_err());
    }
}
