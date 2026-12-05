import { afterEach, expect, it, vi } from "vitest";
import { fetchVideoDetails } from "./commands";
vi.mock("./commands", () => ({ fetchVideoDetails: vi.fn() }));
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  vi.resetModules();
});

it("batches visible videos, deduplicates requests and reuses session results", async () => {
  vi.useFakeTimers();
  vi.mocked(fetchVideoDetails).mockResolvedValue({
    ok: true,
    data: {
      one: {
        channelThumbnail: "https://yt3.ggpht.com/avatar",
        viewCount: 9300,
        publishedAt: "2026-11-29T00:00:00Z",
      },
    },
    error: "",
  });
  const { videoDetails } = await import("./profile-cache");
  const first = videoDetails("one");
  expect(videoDetails("one")).toBe(first);
  const second = videoDetails("two");
  await vi.runAllTimersAsync();
  expect(fetchVideoDetails).toHaveBeenCalledExactlyOnceWith(["one", "two"]);
  expect((await first)?.channelThumbnail).toBe("https://yt3.ggpht.com/avatar");
  expect((await first)?.viewCount).toBe(9300);
  expect(await second).toBeNull();
  expect(await videoDetails("one")).toBe(await first);

  vi.mocked(fetchVideoDetails).mockResolvedValue({
    ok: true,
    data: { two: { viewCount: 42 } },
    error: "",
  });
  const retry = videoDetails("two");
  await vi.runAllTimersAsync();
  expect((await retry)?.viewCount).toBe(42);
  expect(fetchVideoDetails).toHaveBeenLastCalledWith(["two"]);
});

it("splits large batches and allows retries after failures", async () => {
  vi.useFakeTimers();
  vi.mocked(fetchVideoDetails).mockResolvedValue({ ok: false, data: null, error: "Offline" });
  const { videoDetails } = await import("./profile-cache");
  const pending = Array.from({ length: 51 }, (_, i) => videoDetails(String(i)));
  await vi.runAllTimersAsync();
  expect(vi.mocked(fetchVideoDetails).mock.calls.map(([ids]) => ids.length)).toEqual([50, 1]);
  expect(await Promise.all(pending)).toEqual(Array(51).fill(null));
  vi.mocked(fetchVideoDetails).mockResolvedValue({
    ok: true,
    data: { "0": { channelThumbnail: "picture" } },
    error: "",
  });
  const retry = videoDetails("0");
  await vi.runAllTimersAsync();
  expect((await retry)?.channelThumbnail).toBe("picture");
});
