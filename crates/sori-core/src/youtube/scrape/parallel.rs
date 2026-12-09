//! Bounded worker threads for batch scrapes.
//!
//! One request per item is dominated by round trips, so a batch runs on a few
//! threads. The bound is deliberately small: more concurrency means more
//! simultaneous requests to the same unofficial endpoint.

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;

/// Run `f` over `items` on at most `limit` threads, preserving input order.
/// A zero limit still makes progress, and the result has one entry per item.
pub(super) fn parallel_map<T, R, F>(items: &[T], limit: usize, f: F) -> Vec<R>
where
    T: Sync,
    R: Send,
    F: Fn(&T) -> R + Sync,
{
    if items.is_empty() {
        return Vec::new();
    }
    let next = AtomicUsize::new(0);
    let slots: Vec<Mutex<Option<R>>> = items.iter().map(|_| Mutex::new(None)).collect();
    std::thread::scope(|scope| {
        for _ in 0..limit.clamp(1, items.len()) {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, Ordering::Relaxed);
                let Some(item) = items.get(index) else { break };
                *slots[index].lock().unwrap_or_else(|e| e.into_inner()) = Some(f(item));
            });
        }
    });
    slots
        .into_iter()
        .map(|slot| {
            slot.into_inner()
                .unwrap_or_else(|e| e.into_inner())
                .expect("slot filled")
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    fn range(length: usize) -> Vec<usize> {
        (0..length).collect()
    }

    #[test]
    fn empty_input_returns_an_empty_result() {
        assert!(parallel_map(&[], 4, |value: &usize| *value).is_empty());
    }

    #[test]
    fn preserves_input_order_regardless_of_the_limit() {
        let items = range(50);
        for limit in [1, 3, 7, 50, 200] {
            assert_eq!(
                parallel_map(&items, limit, |value| value * 10),
                range(50).iter().map(|value| value * 10).collect::<Vec<_>>()
            );
        }
    }

    #[test]
    fn a_zero_limit_still_visits_every_item_once() {
        let items = range(10);
        let calls = AtomicUsize::new(0);
        let result = parallel_map(&items, 0, |value| {
            calls.fetch_add(1, Ordering::Relaxed);
            value + 1
        });
        assert_eq!(result, (1..=10).collect::<Vec<_>>());
        assert_eq!(calls.load(Ordering::Relaxed), items.len());
    }

    #[test]
    fn runs_large_items_concurrently_without_losing_results() {
        let items = range(40);
        let result = parallel_map(&items, 8, |value| {
            std::thread::sleep(std::time::Duration::from_millis(1));
            value * value
        });
        assert_eq!(
            result,
            range(40)
                .iter()
                .map(|value| value * value)
                .collect::<Vec<_>>()
        );
    }
}
