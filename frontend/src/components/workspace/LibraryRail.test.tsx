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

function renderRail() {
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
        selectedId={1}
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
});
