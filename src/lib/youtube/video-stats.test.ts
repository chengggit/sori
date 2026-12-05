import { expect, it } from "vitest";
import { postedLabel, viewLabel } from "./video-stats";
it("formats actual counts without inventing unavailable statistics", () => {
  expect(viewLabel(9300)).toBe("9.3K views");
  expect(viewLabel(0)).toBe("0 views");
  expect(viewLabel(null)).toBe("");
  expect(viewLabel(-1)).toBe("");
});
it("formats relative publish times and omits invalid dates", () => {
  const now = Date.parse("2026-11-30T00:00:00Z");
  expect(postedLabel("2026-11-29T07:00:00Z", now)).toBe("17 hours ago");
  expect(postedLabel("2026-11-28T00:00:00Z", now)).toBe("2 days ago");
  expect(postedLabel("2026-11-30T00:01:00Z", now)).toBe("Just now");
  expect(postedLabel("invalid", now)).toBe("");
  expect(postedLabel(null, now)).toBe("");
  expect(postedLabel("47 min ago", now)).toBe("47 min ago");
  expect(postedLabel("2d ago", now)).toBe("2d ago");
  expect(postedLabel("5일 전", now)).toBe("5 days ago");
  expect(postedLabel("2개월 전", now)).toBe("2 months ago");
  expect(postedLabel("1시간 전", now)).toBe("1 hour ago");
  expect(postedLabel("방금 전", now)).toBe("Just now");
  expect(postedLabel("어제", now)).toBe("Yesterday");
});
