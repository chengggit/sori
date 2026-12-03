use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
pub(crate) struct OEmbedResponse {
    #[serde(default)]
    pub(crate) title: String,
    #[serde(default)]
    pub(crate) author_name: String,
}

#[derive(Serialize)]
pub(crate) struct Metadata {
    pub title: String,
    pub channel: String,
}

pub(crate) fn parse_metadata(body: &[u8]) -> Result<Metadata, String> {
    let response: OEmbedResponse = serde_json::from_slice(body)
        .map_err(|_| "Could not read the YouTube video details.".to_string())?;
    let title = decode_title(response.title.trim());
    if title.is_empty() {
        return Err("YouTube did not return a video title.".into());
    }
    Ok(Metadata {
        title,
        channel: decode_title(response.author_name.trim()),
    })
}

pub(crate) fn valid_id(id: &str) -> bool {
    id.len() == 11
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub(crate) fn decode_title(title: &str) -> String {
    scraper::Html::parse_fragment(title)
        .root_element()
        .text()
        .collect::<String>()
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Subscription {
    pub(crate) channel_id: String,
    pub(crate) title: String,
    pub(crate) uploads_playlist_id: String,
}
