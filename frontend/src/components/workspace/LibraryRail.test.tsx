import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { LibraryRail } from "@/components/workspace/LibraryRail";
import type { HistoryItem } from "@/types";

const item = (id: number, title: string): HistoryItem => ({
  id,
  title,
  source_type: "youtube",
  original_filename: null,
  channel: "Channel",
  duration: 60,
  language: "en",
  label: null,
  created_at: "2026-12-01T12:00:00",
  has_thumbnail: false,
});

function renderRail(selectedId: number | null = 1) {
  const onSelect = vi.fn();
  const onDelete = vi.fn();
  render(
    <MemoryRouter>
      <LibraryRail
        items={[item(1, "First talk"), item(2, "Second talk")]}
        loading={false}
        onDelete={onDelete}
        onSearchChange={vi.fn()}
        onSelect={onSelect}
        search=""
        selectedId={selectedId}
      />
    </MemoryRouter>,
  );
  return { onSelect, onDelete };
}

describe("LibraryRail keyboard", () => {
  it("moves focus with the arrow keys without opening anything", () => {
    const { onSelect } = renderRail();
    const first = screen.getByRole("button", { name: /^First talk/ });
    first.focus();

    fireEvent.keyDown(first, { key: "ArrowDown" });

    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Second talk/ }));
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("deletes the focused transcript with the Delete key and keeps delete buttons out of the Tab order", () => {
    const { onDelete } = renderRail();
    const second = screen.getByRole("button", { name: /^Second talk/ });
    second.focus();

    fireEvent.keyDown(second, { key: "Delete" });

    expect(onDelete).toHaveBeenCalledWith(2);
    expect(screen.getByRole("button", { name: /Delete “First talk”/ })).toHaveProperty("tabIndex", -1);
  });

  it("keeps the Tab stop on the row last focused", () => {
    renderRail();
    const first = screen.getByRole("button", { name: /^First talk/ });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });

    expect(screen.getByRole("button", { name: /^Second talk/ })).toHaveProperty("tabIndex", 0);
    expect(first).toHaveProperty("tabIndex", -1);
  });

  it("puts the Tab stop on the first row when the selected transcript is filtered out", () => {
    renderRail(99);

    expect(screen.getByRole("button", { name: /^First talk/ })).toHaveProperty("tabIndex", 0);
  });
});

describe("LibraryRail on a read-only copy", () => {
  it("has no delete buttons and ignores the Delete key", () => {
    render(
      <MemoryRouter>
        <LibraryRail
          items={[item(1, "First talk")]}
          loading={false}
          onSearchChange={vi.fn()}
          onSelect={vi.fn()}
          remote
          search=""
          selectedId={1}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: /Delete/ })).toBeNull();
    const row = screen.getByRole("button", { name: /First talk/ });
    row.focus();
    fireEvent.keyDown(row, { key: "Delete" });
    expect(screen.getByText(/^1 transcript$/)).toBeTruthy();
  });
});
