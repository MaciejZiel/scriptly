import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { labelTimes, tapePath } from "@/components/workspace/TapeSpine";
import { TranscriptReader } from "@/components/workspace/TranscriptReader";
import type { TranscriptRecord } from "@/types";

const wide = { x0: 46, tape: 30, compact: false };

describe("tapePath", () => {
  it("is as wide as the speech rate, capped at the full width, and a thread during a pause", () => {
    const points = tapePath({ windowSeconds: 10, total: 30, rates: [2, 0, 9] }, 100, wide)
      .split(" ")
      .map((pair) => pair.split(",").map(Number));
    const xs = points.slice(1, 4).map(([x]) => x);
    const mid = 46 + 15;

    // 2 of the 4 words/s that fill the strip: half of the half-width.
    expect(xs[0] - mid).toBeCloseTo(7.5);
    expect(xs[1] - mid).toBeCloseTo(0.4);
    expect(xs[2] - mid).toBeCloseTo(15);
  });
});

describe("labelTimes", () => {
  it("spaces the labels in whole minutes and always ends with the length", () => {
    expect(labelTimes(2320, 760)).toEqual([0, 300, 600, 900, 1200, 1500, 1800, 2100, 2320]);
    expect(labelTimes(200, 760)).toEqual([0, 60, 120, 200]);
  });
});

const base = {
  id: 1,
  title: "Demo",
  source_type: "audio",
  original_filename: "demo.mp3",
  channel: "",
  language: "en",
  transcript_text: "One. Two.",
} as TranscriptRecord;

describe("TranscriptReader spine", () => {
  it("draws the strip, hidden from assistive technology, when segments have times", () => {
    const transcript = {
      ...base,
      duration: 60,
      transcript_json: [
        { start: 0, duration: 5, text: "One." },
        { start: 30, duration: 5, text: "Two." },
      ],
    };
    render(<TranscriptReader onCopy={vi.fn()} onOpenExport={vi.fn()} transcript={transcript} />);

    expect(screen.getByTestId("tape-spine").getAttribute("aria-hidden")).toBe("true");
  });

  it("leaves the strip out for text stored without times", () => {
    const transcript = { ...base, duration: null, transcript_json: [{ start: 0, duration: 0, text: "One. Two." }] };
    render(<TranscriptReader onCopy={vi.fn()} onOpenExport={vi.fn()} transcript={transcript} />);

    expect(screen.queryByTestId("tape-spine")).toBeNull();
    expect(screen.getByText("One. Two.")).toBeTruthy();
  });
});
