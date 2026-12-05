import { describe, expect, it } from "vitest";
import { displayTitle } from "./text";

describe("displayTitle", () => {
  it("cleans release names for display", () => {
    expect(displayTitle("Take.Charge.of.My.Heart.S01E02.NF.x264.1080p[MkvDrama.net]")).toBe(
      "Take Charge of My Heart S01E02",
    );
    expect(displayTitle("한국어.브이로그_[1080p].WEB-DL")).toBe("한국어 브이로그");
  });

  it("keeps plain titles", () => {
    expect(displayTitle("Local video")).toBe("Local video");
    expect(displayTitle("Mr. Kim [Director's cut]")).toBe("Mr. Kim [Director's cut]");
    expect(displayTitle("NF Live")).toBe("NF Live");
    expect(displayTitle("영상.1080p한국")).toBe("영상.1080p한국");
    expect(displayTitle("  ...  ")).toBe("...");
  });

  it("trims surrounding whitespace even when nothing is removed", () => {
    expect(displayTitle("  A plain title  ")).toBe("A plain title");
  });
});
