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

function Harness() {
  const [tab, setTab] = useState<ToolsTab>("notes");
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
    summary: null,
    summarizing: false,
    hasGeminiKey: false,
    onSummarize: vi.fn(),
    includeTimestamps: true,
    onIncludeTimestampsChange: vi.fn(),
    exporting: null,
    onExport: vi.fn(),
    onCopyText: vi.fn(),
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
