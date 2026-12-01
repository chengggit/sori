use super::*;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ChannelSuggestion {
    channel_id: String,
    title: String,
    handle: Option<String>,
    thumbnail: Option<String>,
}

fn valid_channel(id: &str) -> bool {
    id.len() == 24
        && id.starts_with("UC")
        && id
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

pub(crate) fn search_channels(query: &str) -> Result<Vec<ChannelSuggestion>, String> {
    let query = query.trim();
    if !searchable_query(query) {
        return Ok(vec![]);
    }
    if query.len() > 250 {
        return Err("Channel search is too long.".into());
    }
    let key = api_key().ok_or("Add a YouTube API key in Settings first.")?;
    let mut url =
        Url::parse("https://www.googleapis.com/youtube/v3/search").expect("constant search URL");
    url.query_pairs_mut().extend_pairs([
        ("part", "snippet"),
        ("type", "channel"),
        ("q", query),
        ("maxResults", "6"),
        ("key", &key),
    ]);
    let search = get_json(url)?;
    let mut ids = vec![];
    for item in search["items"].as_array().into_iter().flatten() {
        if let Some(id) = item["id"]["channelId"]
            .as_str()
            .filter(|id| valid_channel(id))
        {
            if !ids.contains(&id.to_owned()) {
                ids.push(id.to_owned());
            }
        }
    }
    if ids.is_empty() {
        return Ok(vec![]);
    }
    let mut url = Url::parse("https://www.googleapis.com/youtube/v3/channels")
        .expect("constant channels URL");
    url.query_pairs_mut().extend_pairs([
        ("part", "snippet"),
        ("id", &ids.join(",")),
        ("key", &key),
    ]);
    let data = get_json(url)?;
    Ok(parse_suggestions(
        &ids,
        data["items"]
            .as_array()
            .map(Vec::as_slice)
            .unwrap_or_default(),
    ))
}

fn searchable_query(query: &str) -> bool {
    query.chars().count() >= 2 || query.chars().any(|c| ('\u{ac00}'..='\u{d7a3}').contains(&c))
}

fn parse_suggestions(ids: &[String], items: &[Value]) -> Vec<ChannelSuggestion> {
    let artwork = profile_urls(items);
    ids.iter()
        .filter_map(|id| {
            if !valid_channel(id) {
                return None;
            }
            let item = items
                .iter()
                .find(|item| item["id"].as_str() == Some(id.as_str()))?;
            let title = decode_title(item["snippet"]["title"].as_str()?.trim());
            if title.is_empty() {
                return None;
            }
            Some(ChannelSuggestion {
                channel_id: id.clone(),
                title,
                handle: item["snippet"]["customUrl"]
                    .as_str()
                    .filter(|handle| handle.starts_with('@'))
                    .map(str::to_owned),
                thumbnail: artwork.get(id).cloned(),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn suggestions_keep_ranking_handles_and_trusted_artwork() {
        let first = "UCaaaaaaaaaaaaaaaaaaaaaa";
        let second = "UCbbbbbbbbbbbbbbbbbbbbbb";
        let items = json!([
            {"id": second, "snippet": {"title": "Two &amp; More", "customUrl": "@two", "thumbnails": {"default": {"url": "https://example.com/bad"}}}},
            {"id": first, "snippet": {"title": "First", "thumbnails": {"medium": {"url": "https://yt3.ggpht.com/first"}}}},
            {"id": "bad", "snippet": {"title": "Invalid"}}
        ]);
        let result = parse_suggestions(
            &[first.into(), second.into(), "bad".into()],
            items.as_array().unwrap(),
        );
        assert_eq!(result.len(), 2);
        assert_eq!(result[0].channel_id, first);
        assert!(result[0].thumbnail.is_some());
        assert!(result[0].handle.is_none());
        assert_eq!(result[1].title, "Two & More");
        assert_eq!(result[1].handle.as_deref(), Some("@two"));
        assert!(result[1].thumbnail.is_none());
    }
    #[test]
    fn validates_query_before_network_access() {
        assert!(search_channels(" ").unwrap().is_empty());
        assert!(search_channels("ㅎ").unwrap().is_empty());
        assert!(searchable_query("짧"));
        assert!(searchable_query("짧은"));
        assert!(!searchable_query("a"));
        assert!(search_channels(&"a".repeat(251)).is_err());
    }
}
