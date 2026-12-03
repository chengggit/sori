//! Shared HTTP client, browser-like headers, bounded reads, a small TTL cache
//! and a per-process cooldown after pushback. No app paths or config objects.

use super::types::ScrapeError;
use reqwest::blocking::{Client, Response};
use reqwest::header::{ACCEPT, ACCEPT_LANGUAGE, RETRY_AFTER};
use serde_json::Value;
use std::collections::HashMap;
use std::io::Read;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const MAX_BYTES: u64 = 2 * 1024 * 1024;
const COOLDOWN: Duration = Duration::from_secs(120);
const CACHE_LIMIT: usize = 200;

struct CacheEntry {
    body: Vec<u8>,
    expires: Instant,
}

fn client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .user_agent(concat!(
                "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 ",
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ))
            .default_headers({
                let mut headers = reqwest::header::HeaderMap::new();
                if let Ok(value) =
                    "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8".parse()
                {
                    headers.insert(ACCEPT, value);
                }
                if let Ok(value) = "en-US,en;q=0.9,ko;q=0.8".parse() {
                    headers.insert(ACCEPT_LANGUAGE, value);
                }
                headers
            })
            .timeout(Duration::from_secs(15))
            .redirect(reqwest::redirect::Policy::limited(3))
            .build()
            .expect("constant browser-like client configuration")
    })
}

fn cache() -> &'static Mutex<HashMap<String, CacheEntry>> {
    static CACHE: OnceLock<Mutex<HashMap<String, CacheEntry>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn cooldown() -> &'static Mutex<Option<Instant>> {
    static COOLDOWN: OnceLock<Mutex<Option<Instant>>> = OnceLock::new();
    COOLDOWN.get_or_init(|| Mutex::new(None))
}

fn guard_cooldown() -> Result<(), ScrapeError> {
    if let Some(until) = *cooldown().lock().unwrap_or_else(|e| e.into_inner()) {
        if until > Instant::now() {
            return Err(ScrapeError::Consent);
        }
    }
    Ok(())
}

fn start_cooldown(duration: Duration) {
    let mut guard = cooldown().lock().unwrap_or_else(|e| e.into_inner());
    let until = Instant::now() + duration;
    if guard.is_none_or(|current| current < until) {
        *guard = Some(until);
    }
}

/// Remaining cooldown in seconds, for a UI hint without making a request.
pub fn cooldown_remaining() -> u64 {
    let guard = cooldown().lock().unwrap_or_else(|e| e.into_inner());
    guard
        .map(|until| until.saturating_duration_since(Instant::now()).as_secs())
        .unwrap_or_default()
}

fn parse_retry_after(value: &str) -> Option<u64> {
    let secs = value.trim().parse::<u64>().ok();
    secs.filter(|secs| *secs <= 3600)
}

fn is_pushback(body: &str) -> bool {
    let head = body.get(..body.len().min(128 * 1024)).unwrap_or(body);
    let lower = head.to_ascii_lowercase();
    [
        "consent.youtube.com",
        "before you continue to youtube",
        "/sorry/",
        "unusual traffic",
        "captcha",
    ]
    .iter()
    .any(|marker| lower.contains(marker))
}

fn read_response(response: Response) -> Result<Vec<u8>, ScrapeError> {
    let status = response.status().as_u16();
    let retry_after = response
        .headers()
        .get(RETRY_AFTER)
        .and_then(|value| value.to_str().ok())
        .and_then(parse_retry_after);
    let mut body = Vec::new();
    response
        .take(MAX_BYTES + 1)
        .read_to_end(&mut body)
        .map_err(|_| ScrapeError::Network)?;
    if body.len() as u64 > MAX_BYTES {
        return Err(ScrapeError::Malformed);
    }

    if status == 429 || status == 503 {
        let pause = Duration::from_secs(retry_after.unwrap_or(30).min(600));
        start_cooldown(pause);
        return Err(ScrapeError::RateLimited {
            retry_after_secs: retry_after,
        });
    }
    if matches!(status, 401 | 402 | 403 | 451) {
        start_cooldown(COOLDOWN);
        return Err(ScrapeError::Blocked);
    }
    if !(200..300).contains(&status) {
        return Err(ScrapeError::Temporary(format!(
            "YouTube returned HTTP {status}. Try again."
        )));
    }
    let text = String::from_utf8_lossy(&body);
    if is_pushback(&text) {
        start_cooldown(COOLDOWN);
        return Err(ScrapeError::Consent);
    }
    Ok(body)
}

/// GET with a bounded body and typed failures.
pub fn get(url: &str) -> Result<Vec<u8>, ScrapeError> {
    guard_cooldown()?;
    let response = client().get(url).send().map_err(|_| ScrapeError::Network)?;
    read_response(response)
}

/// InnerTube POST using the site's public web key, same as a browser scroll.
pub fn post_json(url: &str, payload: &Value) -> Result<Vec<u8>, ScrapeError> {
    guard_cooldown()?;
    let body = serde_json::to_vec(payload).map_err(|_| ScrapeError::Malformed)?;
    let response = client()
        .post(url)
        .header("content-type", "application/json")
        .body(body)
        .send()
        .map_err(|_| ScrapeError::Network)?;
    read_response(response)
}

/// Serve a bounded, short-lived response from memory so one card render does
/// not turn into a request per video or channel.
pub fn cached(
    key: &str,
    ttl: Duration,
    fetch: impl FnOnce() -> Result<Vec<u8>, ScrapeError>,
) -> Result<Vec<u8>, ScrapeError> {
    let guard = cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(entry) = guard.get(key) {
        if entry.expires > Instant::now() {
            return Ok(entry.body.clone());
        }
    }
    drop(guard);
    let body = fetch()?;
    let mut guard = cache().lock().unwrap_or_else(|e| e.into_inner());
    if guard.len() >= CACHE_LIMIT {
        let stale = guard
            .iter()
            .find(|(_, entry)| entry.expires <= Instant::now())
            .map(|(key, _)| key.clone());
        if let Some(key) = stale {
            guard.remove(&key);
        } else if guard.len() >= CACHE_LIMIT {
            guard.clear();
        }
    }
    guard.insert(
        key.to_owned(),
        CacheEntry {
            body: body.clone(),
            expires: Instant::now() + ttl,
        },
    );
    Ok(body)
}

/// Clear cached responses and cooldown; used by tests only.
#[cfg(test)]
pub fn reset() {
    cache().lock().unwrap_or_else(|e| e.into_inner()).clear();
    *cooldown().lock().unwrap_or_else(|e| e.into_inner()) = None;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retry_after_header_is_bounded() {
        assert_eq!(parse_retry_after(" 12 "), Some(12));
        assert_eq!(parse_retry_after("9999"), None);
        assert_eq!(parse_retry_after("tomorrow"), None);
    }

    #[test]
    fn consent_pages_are_detected() {
        assert!(is_pushback("<html>Before you continue to YouTube</html>"));
        assert!(is_pushback("<title>unusual traffic</title>"));
        assert!(!is_pushback("<html>{\"ytInitialData\":{}}</html>"));
    }

    #[test]
    fn cache_reuses_a_live_entry() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        reset();
        let calls = Arc::new(AtomicUsize::new(0));
        let count = Arc::clone(&calls);
        let fetch = || {
            count.fetch_add(1, Ordering::Relaxed);
            Ok::<_, ScrapeError>(b"body".to_vec())
        };
        assert_eq!(
            cached("k", Duration::from_secs(60), fetch).unwrap(),
            b"body"
        );
        assert_eq!(
            cached("k", Duration::from_secs(60), fetch).unwrap(),
            b"body"
        );
        assert_eq!(calls.load(Ordering::Relaxed), 1);
        reset();
    }
}
