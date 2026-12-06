import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TranscriptRecord } from "@/types";

vi.mock("@/lib/api", () => ({
  deleteHistoryItem: vi.fn(),
  fetchHistory: vi.fn(),
  fetchHistoryItem: vi.fn(),
  updateHistoryItem: vi.fn(),
}));

import { fetchHistoryItem } from "@/lib/api";
import { useHistory } from "@/hooks/useHistory";

describe("useHistory.selectHistoryItem", () => {
  it("shows the item clicked last even if an earlier request answers later", async () => {
    const resolvers = new Map<number, (value: TranscriptRecord) => void>();
    vi.mocked(fetchHistoryItem).mockImplementation(
      (id: number) => new Promise<TranscriptRecord>((resolve) => resolvers.set(id, resolve)),
    );
    const { result } = renderHook(() => useHistory());

    let first: Promise<void> | undefined;
    let second: Promise<void> | undefined;
    act(() => {
      first = result.current.selectHistoryItem(1);
      second = result.current.selectHistoryItem(2);
    });
    await act(async () => {
      resolvers.get(2)!({ id: 2, title: "Second" } as TranscriptRecord);
      await second;
      resolvers.get(1)!({ id: 1, title: "First" } as TranscriptRecord);
      await first;
    });

    expect(result.current.selectedId).toBe(2);
    expect(result.current.selectedItem?.title).toBe("Second");
  });
});
