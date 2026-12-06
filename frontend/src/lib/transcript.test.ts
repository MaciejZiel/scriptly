import { describe, expect, it } from "vitest";

import { buildParagraphs, formatTimecode, parseLinks, segmentsMatching, youtubeTimeUrl } from "@/lib/transcript";

const seg = (start: number, text: string) => ({ start, duration: 2, text });

describe("formatTimecode", () => {
  it("uses m:ss under an hour and h:mm:ss above", () => {
    expect(formatTimecode(5.9)).toBe("0:05");
    expect(formatTimecode(754)).toBe("12:34");
    expect(formatTimecode(3723)).toBe("1:02:03");
  });
});

describe("youtubeTimeUrl", () => {
  it("opens the video at the whole second", () => {
    expect(youtubeTimeUrl("dQw4w9WgXcQ", 61.7)).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=61s");
  });
});

describe("parseLinks", () => {
  it("accepts one link per line, commas or spaces, and drops duplicates", () => {
    const text = " https://youtu.be/a \n\nhttps://youtu.be/b, https://youtu.be/a\thttps://youtu.be/c ";

    expect(parseLinks(text)).toEqual(["https://youtu.be/a", "https://youtu.be/b", "https://youtu.be/c"]);
  });
});

describe("buildParagraphs", () => {
  it("starts a new paragraph after a long pause", () => {
    const paragraphs = buildParagraphs([seg(0, "one"), seg(3, "two"), seg(30, "three")]);

    expect(paragraphs.map((p) => p.map((s) => s.text))).toEqual([["one", "two"], ["three"]]);
  });

  it("breaks at a sentence end once a paragraph has a few lines", () => {
    const paragraphs = buildParagraphs([seg(0, "a"), seg(2, "b"), seg(4, "c."), seg(6, "d")]);

    expect(paragraphs.map((p) => p.map((s) => s.text))).toEqual([["a", "b", "c."], ["d"]]);
  });
});

describe("segmentsMatching", () => {
  it("is case-insensitive and returns everything for an empty query", () => {
    const segments = [seg(0, "Hello there"), seg(2, "general Kenobi")];

    expect(segmentsMatching(segments, "  ")).toHaveLength(2);
    expect(segmentsMatching(segments, "GENERAL").map((s) => s.start)).toEqual([2]);
  });
});
