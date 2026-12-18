import { describe, expect, it } from "vitest";
import { displayTitle, sentenceContext } from "./text";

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

describe("sentenceContext", () => {
  it("extracts the full sentence around the selected word", () => {
    const text =
      "몸이 추워지는 그리고 소름 돋는 그런 생각이 날 때가 있잖아요.\n그리고 아까 얘기했던 그런 자유로 도로처럼";
    const start = text.indexOf("생각이");
    expect(sentenceContext(text, start, start + "생각이".length)).toBe(
      "몸이 추워지는 그리고 소름 돋는 그런 생각이 날 때가 있잖아요.",
    );
  });

  it("handles wrapped PDF lines, multiple sentences and closing quotes", () => {
    const softWrap = "몸이 추워지는\n그리고 소름 돋는 그런 생각이\n날 때가 있잖아요.\n다음 문장";
    const start = softWrap.indexOf("생각이");
    expect(sentenceContext(softWrap, start, start + 3)).toBe(
      "몸이 추워지는 그리고 소름 돋는 그런 생각이 날 때가 있잖아요.",
    );

    const text = '그는 "값은 3.5예요."라고 말했다. 생각이 났어요? 다음 문장.';
    const thought = text.indexOf("생각");
    expect(sentenceContext(text, thought, thought + 2)).toBe("생각이 났어요?");
    const quoted = text.indexOf("3.5");
    expect(sentenceContext(text, quoted, quoted + 3)).toBe('그는 "값은 3.5예요."라고 말했다.');
  });

  it("stops at paragraph breaks and clamps ranges", () => {
    const text = "첫 문장\n\n생각이 나는 문장\n\n다음";
    const start = text.indexOf("생각");
    expect(sentenceContext(text, start, start + 2)).toBe("생각이 나는 문장");
    expect(sentenceContext("", 0, 0)).toBe("");
    expect(sentenceContext("짧은 문장", 99, 100)).toBe("짧은 문장");
  });
});
