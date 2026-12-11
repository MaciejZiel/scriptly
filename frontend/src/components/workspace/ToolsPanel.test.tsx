import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { type ToolsTab, ToolsPanel, type ToolsPanelProps } from "@/components/workspace/ToolsPanel";
import type { TranscriptRecord } from "@/types";

const transcript = {
  id: 1,
  language: "en",
  label: null,
  notes: null,
  summary: null,
} as TranscriptRecord;

function Harness({ readOnly = false, summary = null }: { readOnly?: boolean; summary?: string | null }) {
  const [tab, setTab] = useState<ToolsTab>(readOnly ? "summary" : "notes");
  const props = {
    transcript,
    tab,
    onTabChange: setTab,
    error: null,
    onDismissError: vi.fn(),
    onSave: vi.fn(),
    translatedText: null,
    translating: false,
    onTranslate: vi.fn(),
    summary,
    summarizing: false,
    hasGeminiKey: false,
    onSummarize: vi.fn(),
    includeTimestamps: true,
    onIncludeTimestampsChange: vi.fn(),
    exporting: null,
    onExport: vi.fn(),
    onCopyText: vi.fn(),
    readOnly,
  } satisfies ToolsPanelProps;
  return (
    <MemoryRouter>
      <ToolsPanel {...props} />
    </MemoryRouter>
  );
}

describe("ToolsPanel tabs", () => {
  it("moves between tabs with the arrow keys", () => {
    render(<Harness />);
    const notes = screen.getByRole("tab", { name: "Notes" });
    notes.focus();

    fireEvent.keyDown(notes, { key: "ArrowLeft" });

    const exportTab = screen.getByRole("tab", { name: "Export" });
    expect(exportTab.getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(exportTab);
    expect(notes.tabIndex).toBe(-1);
  });
});

describe("ToolsPanel on a read-only copy", () => {
  it("offers only the saved summary and export, with nothing that writes", () => {
    render(<Harness readOnly summary={"- Point one\n- Point two"} />);

    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual(["Summary", "Export"]);
    expect(screen.getByText("Point one")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /summarize/i })).toBeNull();
    expect(screen.queryByText(/Add a key in Settings/)).toBeNull();
  });

  it("says when there is no summary instead of offering to write one", () => {
    render(<Harness readOnly />);
    expect(screen.getByText("This transcript has no summary.")).toBeTruthy();
  });
});
