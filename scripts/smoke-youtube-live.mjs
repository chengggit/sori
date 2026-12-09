// Opt-in developer smoke for the keyless YouTube scraper. Not part of CI:
// live YouTube responses can change or rate-limit, so this is run by hand
// before a release. Uses a temporary library; your own library is untouched.
//
// Elapsed times for each scraper call are always printed. Set SORI_PERF=1 for
// the performance run: it seeds 20 subscriptions and times a cold 20-channel
// feed plus 50-ID details and profiles batches, which is the workload release
// notes compare before and after a scraper change.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const addon = require("../native/sori-node.node");
const directory = mkdtempSync(join(tmpdir(), "sori-youtube-live-"));
const query = process.argv[2] ?? "한국어 대화";
const perf = process.env.SORI_PERF === "1";

const timings = {};

async function call(command, payload = {}) {
  const reply = JSON.parse(await addon.invoke(command, JSON.stringify(payload)));
  assert.equal(reply.ok, true, `${command}: ${reply.error}`);
  return reply.data;
}

async function timed(label, run) {
  const started = performance.now();
  const result = await run();
  timings[label] = Math.round(performance.now() - started);
  return result;
}

/** Pause between live requests so the smoke does not look like a burst. */
function pause(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Collect `wanted` channel IDs from channel search and subscribe to them.
 * Resolution fetches one channel page each, so pace the loop.
 */
async function seedSubscriptions(known, wanted) {
  const queries = ["한국어", "korean podcast", "한국어 공부", "korean vlog"];
  const ids = new Set(known.map((channel) => channel.channelId));
  for (const searchQuery of queries) {
    if (ids.size >= wanted) break;
    await pause(1000);
    for (const channel of await call("youtube:searchChannels", { query: searchQuery })) {
      ids.add(channel.channelId);
    }
  }
  const subscribed = new Set(known.map((channel) => channel.channelId));
  let added = 0;
  for (const id of [...ids].slice(0, wanted)) {
    if (subscribed.has(id)) continue;
    await call("youtube:addSubscription", { input: id });
    subscribed.add(id);
    added++;
    await pause(250);
  }
  return added;
}

/** Up to 50 unique IDs from the feed and one search page, as a detail batch. */
function detailBatch(feed, search) {
  const ids = new Set();
  for (const video of feed.videos) ids.add(video.id);
  for (const video of search.videos) ids.add(video.id);
  return [...ids].slice(0, 50);
}

try {
  addon.initLibrary(directory);
  const search = await timed("search", () => call("youtube:search", { query, page: "" }));
  assert.ok(search.videos.length > 0, "search returned no videos");

  // Channel suggestions use YouTube's channel-only filter. An English query
  // must find an English-named Korean channel and carry trusted HTTPS icons.
  await pause(1500);
  const channelSearch = await timed("searchChannels", () =>
    call("youtube:searchChannels", { query: "didi" }),
  );
  assert.ok(channelSearch.length >= 10, "channel search returned too few results");
  assert.ok(
    channelSearch.some((channel) => channel.handle === "@DidiKoreanPodcast"),
    "channel search missed @DidiKoreanPodcast",
  );
  assert.ok(
    channelSearch.filter((channel) => channel.thumbnail?.startsWith("https://")).length >= 10,
    "channel suggestions are missing trusted icons",
  );

  const added = await call("youtube:addSubscription", {
    input: "UC5r3WHrX4Z7peSYpDlgktGw",
  });
  assert.equal(added, null);
  const channels = await call("youtube:subscriptions");
  assert.ok(channels.some((channel) => channel.channelId === "UC5r3WHrX4Z7peSYpDlgktGw"));

  let batch = [search.videos[0].id];
  let profileIds = channels.map((channel) => channel.channelId);
  let seeded = channels.length;
  let feed;

  if (perf) {
    // The 20-subscription feed is the measured feed; only the subscription
    // channel pages are cached, so every uploads playlist is a cold fetch.
    seeded += await seedSubscriptions(channels, 20);
    await pause(1500);
    feed = await timed("feed", () => call("youtube:feed"));
    batch = detailBatch(feed, search);
    assert.ok(batch.length >= 20, "perf run could not collect 20 video IDs");
    profileIds = (await call("youtube:subscriptions")).map((channel) => channel.channelId);
    await pause(1000);
  } else {
    feed = await timed("feed", () => call("youtube:feed"));
  }
  assert.ok(Array.isArray(feed.videos), "feed did not return a video list");

  const details = await timed(`videoDetails(${batch.length})`, () =>
    call("youtube:videoDetails", { ids: batch }),
  );
  if (perf) await pause(1000);
  const profiles = await timed(`channelProfiles(${profileIds.length})`, () =>
    call("youtube:channelProfiles", { ids: profileIds }),
  );

  console.log(
    JSON.stringify(
      {
        search: {
          count: search.videos.length,
          first: search.videos[0].title,
          nextPage: !!search.nextPage,
        },
        channelSearch: {
          count: channelSearch.length,
          withArtwork: channelSearch.filter((channel) => !!channel.thumbnail).length,
        },
        subscriptions: seeded,
        feed: { count: feed.videos.length, first: feed.videos[0]?.title ?? null },
        details: Object.keys(details).length,
        profiles: Object.keys(profiles).length,
        perf,
        timings,
      },
      null,
      2,
    ),
  );
  if (perf) {
    // One line per measured call, cold paths first, for release-note comparison.
    console.log(
      `Perf timings (ms): ${Object.entries(timings)
        .map(([label, ms]) => `${label}=${ms}`)
        .join(" ")}`,
    );
  }
  console.log("Live YouTube smoke passed.");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
