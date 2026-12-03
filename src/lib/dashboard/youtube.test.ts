import { describe, expect, it } from "vitest";
import { parseYouTubeLink } from "./youtube";

describe("YouTube links", () => {
  it("accepts watch, short, live, embed and youtu.be links", () => {
    expect(parseYouTubeLink("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeLink("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeLink("https://www.youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYouTubeLink("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});
