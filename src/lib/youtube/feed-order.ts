import { isFeedOrder, type FeedOrder } from "./feed";

const storageKey = "sori-feed-order";

export function loadFeedOrder(): FeedOrder {
  const stored: unknown = localStorage.getItem(storageKey);
  return isFeedOrder(stored) ? stored : "shuffle";
}

export function saveFeedOrder(order: FeedOrder) {
  localStorage.setItem(storageKey, order);
}
