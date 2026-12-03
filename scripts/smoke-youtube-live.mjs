// Opt-in developer smoke for the keyless YouTube scraper. Not part of CI:
// live YouTube responses can change or rate-limit, so this is run by hand
// before a release. Uses a temporary library; your own library is untouched.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const addon = require("../native/sori-node.node");
const directory = mkdtempSync(join(tmpdir(), "sori-youtube-live-"));
const query = process.argv[2] ?? "한국어 대화";

async function call(command, payload = {}) {
  const reply = JSON.parse(await addon.invoke(command, JSON.stringify(payload)));
  assert.equal(reply.ok, true, `${command}: ${reply.error}`);
  return reply.data;
}

try {
  addon.initLibrary(directory);
  const search = await call("youtube:search", { query, page: "" });
  assert.ok(search.videos.length > 0, "search returned no videos");

  // Channel suggestions use YouTube's channel-only filter. An English query
  // must find an English-named Korean channel and carry trusted HTTPS icons.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const channelSearch = await call("youtube:searchChannels", { query: "didi" });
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

  const feed = await call("youtube:feed", { tokens: {} });
  assert.ok(Array.isArray(feed.videos), "feed did not return a video list");

  const details = await call("youtube:videoDetails", { ids: [search.videos[0].id] });
  const profiles = await call("youtube:channelProfiles", {
    ids: [channels[0].channelId],
  });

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
        subscriptions: channels.length,
        feed: { count: feed.videos.length, first: feed.videos[0]?.title ?? null },
        details: Object.keys(details).length,
        profiles: Object.keys(profiles).length,
      },
      null,
      2,
    ),
  );
  console.log("Live YouTube smoke passed.");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
