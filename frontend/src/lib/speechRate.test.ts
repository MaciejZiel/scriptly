import { describe, expect, it } from "vitest";

import { blockEnd, matchTimes, MAX_WINDOWS, segmentSpans, speechRate } from "@/lib/speechRate";

const seg = (start: number, duration: number, text: string) => ({ start, duration, text });
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

describe("speechRate", () => {
  it("gives words per second for each 10 s window", () => {
    const rate = speechRate([seg(0, 10, words(20)), seg(10, 10, words(30))]);

    expect(rate).toEqual({ windowSeconds: 10, total: 20, rates: [2, 3] });
  });

  it("spreads a segment that crosses a window boundary by time", () => {
    const rate = speechRate([seg(5, 10, words(20)), seg(15, 5, words(5))]);

    // 10 of the first segment's 20 words fall in 0-10 s, 10 in 10-20 s, plus all 5 of the second.
    expect(rate?.rates).toEqual([1, 1.5]);
  });

  it("shows a pause as zero and counts silence at the end from the stored duration", () => {
    const rate = speechRate([seg(0, 10, words(10)), seg(20, 10, words(10))], 40);

    expect(rate?.total).toBe(40);
    expect(rate?.rates).toEqual([1, 0, 1, 0]);
  });

  it("divides a short last window by its own length", () => {
    const rate = speechRate([seg(0, 10, words(10)), seg(10, 5, words(10))]);

    expect(rate?.rates).toEqual([1, 2]);
  });

  it("runs a segment without a length up to the next start, but not across a long pause", () => {
    expect(segmentSpans([seg(0, 0, "a b"), seg(4, 2, "c")])[0]).toEqual({ start: 0, end: 4, words: 2 });
    expect(segmentSpans([seg(0, 0, "a b"), seg(60, 2, "c")])[0].end).toBe(10);
    // The last one has nothing after it: its length is guessed from the words, at least a second.
    expect(segmentSpans([seg(0, 2, "a"), seg(5, 0, "one two three four five")])[1].end).toBe(7);
  });

  it("uses longer windows for long recordings so the strip stays readable", () => {
    const rate = speechRate([seg(0, 5, "a"), seg(3 * 3600 - 5, 5, "b")]);

    expect(rate?.windowSeconds).toBe(30);
    expect(rate?.rates.length).toBeLessThanOrEqual(MAX_WINDOWS);
  });

  it("returns null when there is no timing to draw", () => {
    expect(speechRate([])).toBeNull();
    // Plain text stored as one block, or lines that all start at 0.
    expect(speechRate([seg(0, 0, words(500))], 600)).toBeNull();
    expect(speechRate([seg(0, 0, "a"), seg(0, 0, "b")])).toBeNull();
    expect(speechRate([seg(Number.NaN, 2, "a"), seg(3, 2, "b")])).toBeNull();
  });

  it("ignores segments out of order and empty lines", () => {
    const rate = speechRate([seg(10, 10, words(10)), seg(0, 10, words(10)), seg(5, 2, "  ")]);

    expect(rate?.rates).toEqual([1, 1]);
  });
});

describe("matchTimes", () => {
  it("places each match inside its block by its position in the text", () => {
    const starts = [0, 10];
    // "aaaa|bb|aaaa": the match starts 4 of 10 characters in, so 40% into the 0-10 s block.
    const parts = [["aaaa", "bb", "aaaa"], ["", "bb", ""]];

    expect(matchTimes(starts, parts, 30)).toEqual([4, 10]);
  });

  it("returns nothing without a query", () => {
    expect(matchTimes([0, 10], [["text"], ["more"]], 20)).toEqual([]);
  });
});

describe("blockEnd", () => {
  it("ends a block at the next start, the last one at the end of the recording", () => {
    expect(blockEnd([0, 10, 25], 1, 60)).toBe(25);
    expect(blockEnd([0, 10, 25], 2, 60)).toBe(60);
  });
});
