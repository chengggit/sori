import { describe, expect, it } from "vitest";
import { formatInterval } from "./intervals";

describe("review interval labels", () => {
  it("formats review grade previews compactly", () => {
    expect(formatInterval(30)).toBe("< 1m");
    expect(formatInterval(600)).toBe("10m");
    expect(formatInterval(43200)).toBe("12h");
    expect(formatInterval(86400)).toBe("1d");
    expect(formatInterval(345600)).toBe("4d");
    expect(formatInterval(0)).toBe("");
  });
});
