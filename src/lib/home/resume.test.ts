import { describe, expect, it } from "vitest";
import { formatTime, recentVideo, watchLink } from "./resume";
describe("continue watching", () => {
  it("chooses the newest watched source, ignoring unplayed imports", () => {
    const local = { id: 1, title: "Local", seconds: 10, duration: 100, watchedAt: 12 };
    const youtube = {
      youtubeId: "abcdefghijk",
      title: "YouTube",
      seconds: 20,
      duration: 100,
      watchedAt: 15,
    };
    expect(recentVideo([{ ...local, watchedAt: null }, local], [youtube])).toEqual(youtube);
    expect(recentVideo([local], [{ ...youtube, seconds: 0 }])).toEqual(local);
    expect(recentVideo([{ ...local, watchedAt: null }], [])).toBeUndefined();
    expect(watchLink(local)).toBe("#/watch?id=1");
    expect(watchLink(youtube)).toBe("#/watch?v=abcdefghijk");
  });
  it("hides absent, unplayed and completed history without resurfacing older videos", () => {
    const older = { id: 1, title: "Older", seconds: 10, duration: 100, watchedAt: 10 };
    const latest = { id: 2, title: "Latest", seconds: 100, duration: 100, watchedAt: 20 };
    expect(recentVideo([], [])).toBeUndefined();
    expect(recentVideo([{ ...older, seconds: 0 }], [])).toBeUndefined();
    expect(recentVideo([older, latest], [])).toBeUndefined();
    expect(recentVideo([older], [{ ...latest, youtubeId: "abcdefghijk" }])).toBeUndefined();
    expect(recentVideo([{ ...latest, seconds: 99.2 }], [])).toBeUndefined();
    expect(recentVideo([{ ...latest, seconds: 97 }], [])).toBeDefined();
    expect(recentVideo([{ ...latest, duration: 0 }], [])).toBeDefined();
  });
  it("formats long video positions", () => {
    expect(formatTime(348)).toBe("5:48");
    expect(formatTime(3873)).toBe("1:04:33");
  });
});
