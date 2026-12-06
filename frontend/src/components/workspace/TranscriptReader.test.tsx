import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TranscriptReader } from "@/components/workspace/TranscriptReader";
import type { TranscriptRecord } from "@/types";

const transcript = {
  id: 1,
  title: "Sourdough basics",
  source_type: "mp3",
  original_filename: "sourdough.mp3",
  language: "en",
  duration: 120,
  transcript_text: "Feed the starter. Bake the loaf.",
  transcript_json: [
    { start: 0, duration: 2, text: "Feed the starter." },
    { start: 30, duration: 2, text: "Wait for the starter to rise." },
    { start: 60, duration: 2, text: "Bake the loaf." },
  ],
} as TranscriptRecord;

function renderReader() {
  render(<TranscriptReader onCopy={vi.fn()} onOpenExport={vi.fn()} transcript={transcript} />);
  return screen.getByRole("searchbox", { name: "Search in transcript" });
}

describe("TranscriptReader search", () => {
  it("highlights matches in context instead of hiding the rest", () => {
    const search = renderReader();

    fireEvent.change(search, { target: { value: "starter" } });

    expect(screen.getByText("Bake the loaf.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("1 of 2");
    expect(document.querySelectorAll("mark")).toHaveLength(2);
    expect(document.querySelector("mark[aria-current='true']")?.textContent).toBe("starter");
  });

  it("steps through matches with Enter, Shift+Enter and the arrow buttons", () => {
    const search = renderReader();
    fireEvent.change(search, { target: { value: "starter" } });

    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByRole("status").textContent).toBe("2 of 2");

    fireEvent.keyDown(search, { key: "Enter" });
    expect(screen.getByRole("status").textContent).toBe("1 of 2");

    fireEvent.keyDown(search, { key: "Enter", shiftKey: true });
    expect(screen.getByRole("status").textContent).toBe("2 of 2");

    fireEvent.click(screen.getByRole("button", { name: "Previous match" }));
    expect(screen.getByRole("status").textContent).toBe("1 of 2");
  });

  it("says so when nothing matches", () => {
    const search = renderReader();

    fireEvent.change(search, { target: { value: "rye" } });

    expect(screen.getByRole("status").textContent).toBe("No matches");
    expect(screen.getByText("Bake the loaf.")).toBeTruthy();
  });

  it("keeps the counter in range when the captions change under the search", () => {
    const { rerender } = render(<TranscriptReader onCopy={vi.fn()} onOpenExport={vi.fn()} transcript={transcript} />);
    const search = screen.getByRole("searchbox", { name: "Search in transcript" });
    fireEvent.change(search, { target: { value: "starter" } });
    fireEvent.keyDown(search, { key: "Enter" });

    const refetched = { ...transcript, transcript_json: transcript.transcript_json.slice(0, 1) };
    rerender(<TranscriptReader onCopy={vi.fn()} onOpenExport={vi.fn()} transcript={refetched} />);

    expect(screen.getByRole("status").textContent).toBe("1 of 1");
    expect(document.querySelector("mark[aria-current='true']")).not.toBeNull();
  });
});
