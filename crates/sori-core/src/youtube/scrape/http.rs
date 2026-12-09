//! Shared HTTP client, browser-like headers, bounded reads, a small TTL cache
//! and a per-process cooldown after pushback. No app paths or config objects.

use super::types::ScrapeError;
use reqwest::blocking::{Client, Response};
use reqwest::header::{ACCEPT, ACCEPT_LANGUAGE, RETRY_AFTER};
use serde_json::Value;
use std::collections::HashMap;
use std::io::Read;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

const MAX_BYTES: u64 = 8 * 1024 * 1024;
const COOLDOWN: Duration = Duration::from_secs(120);
const CACHE_LIMIT: usize = 200;
const CACHE_BYTES_LIMIT: usize = 64 * 1024 * 1024;

struct CacheEntry {
    body: Arc<[u8]>,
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
                if let Ok(value) = "ko-KR,ko;q=0.9,en;q=0.8".parse() {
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

fn start_cooldown(until: Instant) {
    let mut guard = cooldown().lock().unwrap_or_else(|e| e.into_inner());
    if guard.is_none_or(|current| current < until) {
        *guard = Some(until);
    }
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

/// Pure classification of a bounded HTTP response, so recorded failure bodies
/// can be tested without a network client.
pub fn classify(status: u16, retry_after: Option<u64>, body: &[u8]) -> Result<(), ScrapeError> {
    if status == 429 || status == 503 {
        return Err(ScrapeError::RateLimited {
            retry_after_secs: retry_after,
        });
    }
    if matches!(status, 401 | 402 | 403 | 451) {
        return Err(ScrapeError::Blocked);
    }
    if !(200..300).contains(&status) {
        return Err(ScrapeError::Temporary(format!(
            "YouTube returned HTTP {status}. Try again."
        )));
    }
    if is_pushback(&String::from_utf8_lossy(body)) {
        return Err(ScrapeError::Consent);
    }
    Ok(())
}

/// Backoff deadline for an error; `now` is passed in so tests use a fixed clock.
fn cooldown_until(now: Instant, error: &ScrapeError) -> Instant {
    let duration = match error {
        ScrapeError::RateLimited {
            retry_after_secs: Some(secs),
        } => Duration::from_secs((*secs).min(600)),
        ScrapeError::RateLimited {
            retry_after_secs: None,
        } => Duration::from_secs(30),
        ScrapeError::Consent | ScrapeError::Blocked => COOLDOWN,
        _ => Duration::ZERO,
    };
    now + duration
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
    if let Err(error) = classify(status, retry_after, &body) {
        start_cooldown(cooldown_until(Instant::now(), &error));
        return Err(error);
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

fn trim_cache(cache: &mut HashMap<String, CacheEntry>, bytes_limit: usize) {
    let now = Instant::now();
    cache.retain(|_, entry| entry.expires > now);
    let mut bytes: usize = cache.values().map(|entry| entry.body.len()).sum();
    while cache.len() > CACHE_LIMIT || bytes > bytes_limit {
        let oldest = cache
            .iter()
            .min_by_key(|(_, entry)| entry.expires)
            .map(|(key, _)| key.clone());
        let Some(key) = oldest else { break };
        if let Some(removed) = cache.remove(&key) {
            bytes = bytes.saturating_sub(removed.body.len());
        }
    }
}

/// Serve a bounded, short-lived response from memory so one card render does
/// not turn into a request per video or channel. Callers share one decoded
/// buffer, so a cache miss does not keep a second copy alive.
pub fn cached(
    key: &str,
    ttl: Duration,
    fetch: impl FnOnce() -> Result<Vec<u8>, ScrapeError>,
) -> Result<Arc<[u8]>, ScrapeError> {
    let guard = cache().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(entry) = guard.get(key) {
        if entry.expires > Instant::now() {
            return Ok(Arc::clone(&entry.body));
        }
    }
    drop(guard);
    let body = Arc::<[u8]>::from(fetch()?);
    let mut guard = cache().lock().unwrap_or_else(|e| e.into_inner());
    guard.insert(
        key.to_owned(),
        CacheEntry {
            body: Arc::clone(&body),
            expires: Instant::now() + ttl,
        },
    );
    trim_cache(&mut guard, CACHE_BYTES_LIMIT);
    Ok(body)
}

/// Serialize tests that use the process-wide cache and cooldown.
#[cfg(test)]
pub fn test_lock() -> std::sync::MutexGuard<'static, ()> {
    static LOCK: Mutex<()> = Mutex::new(());
    LOCK.lock().unwrap_or_else(|e| e.into_inner())
}

/// Clear cached responses and cooldown; used by tests only.
#[cfg(test)]
pub fn reset() {
    cache().lock().unwrap_or_else(|e| e.into_inner()).clear();
    *cooldown().lock().unwrap_or_else(|e| e.into_inner()) = None;
}

/// Seed a cached response so feed behavior can be tested without network access.
#[cfg(test)]
pub fn cache_for_test(key: &str, body: &[u8]) {
    cache().lock().unwrap_or_else(|e| e.into_inner()).insert(
        key.to_owned(),
        CacheEntry {
            body: Arc::from(body),
            expires: Instant::now() + Duration::from_secs(60),
        },
    );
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
    fn classifies_recorded_failure_responses() {
        let consent = b"<html><body>Before you continue to YouTube</body></html>";
        assert_eq!(classify(200, None, consent), Err(ScrapeError::Consent));
        assert_eq!(
            classify(429, Some(12), b"rate limited"),
            Err(ScrapeError::RateLimited {
                retry_after_secs: Some(12)
            })
        );
        assert_eq!(classify(403, None, b"blocked"), Err(ScrapeError::Blocked));
        assert!(matches!(
            classify(500, None, b"oops"),
            Err(ScrapeError::Temporary(_))
        ));
        assert!(classify(200, None, b"<html>ok</html>").is_ok());
    }

    #[test]
    fn backoff_uses_retry_after_and_a_fixed_clock() {
        let now = Instant::now();
        let limited = ScrapeError::RateLimited {
            retry_after_secs: Some(17),
        };
        assert_eq!(cooldown_until(now, &limited), now + Duration::from_secs(17));
        assert_eq!(
            cooldown_until(now, &ScrapeError::Consent),
            now + Duration::from_secs(120)
        );
        assert_eq!(cooldown_until(now, &ScrapeError::Malformed), now);
    }

    #[test]
    fn network_failures_have_a_retryable_message() {
        assert!(ScrapeError::Network
            .message()
            .contains("Check your connection"));
    }

    #[test]
    fn cache_evicts_oldest_entries_under_a_byte_budget() {
        let now = Instant::now();
        let mut cache = HashMap::new();
        cache.insert(
            "old".into(),
            CacheEntry {
                body: Arc::from(vec![0u8; 4]),
                expires: now + Duration::from_secs(10),
            },
        );
        cache.insert(
            "new".into(),
            CacheEntry {
                body: Arc::from(vec![0u8; 4]),
                expires: now + Duration::from_secs(20),
            },
        );

        trim_cache(&mut cache, 5);

        assert!(!cache.contains_key("old"));
        assert!(cache.contains_key("new"));
    }

    #[test]
    fn cache_drops_expired_entries() {
        let mut cache = HashMap::new();
        cache.insert(
            "expired".into(),
            CacheEntry {
                body: Arc::from(vec![0u8; 4]),
                expires: Instant::now() - Duration::from_secs(1),
            },
        );

        trim_cache(&mut cache, 64);

        assert!(cache.is_empty());
    }

    #[test]
    fn cache_reuses_a_live_entry() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::Arc;
        let _guard = test_lock();
        reset();
        let calls = Arc::new(AtomicUsize::new(0));
        let count = Arc::clone(&calls);
        let fetch = || {
            count.fetch_add(1, Ordering::Relaxed);
            Ok::<_, ScrapeError>(b"body".to_vec())
        };
        let first = cached("k", Duration::from_secs(60), fetch).unwrap();
        let second = cached("k", Duration::from_secs(60), fetch).unwrap();
        assert_eq!(&*first, b"body");
        assert_eq!(&*second, b"body");
        // A cache hit shares one buffer instead of copying the body.
        assert!(Arc::ptr_eq(&first, &second));
        assert_eq!(calls.load(Ordering::Relaxed), 1);
        reset();
    }
}
