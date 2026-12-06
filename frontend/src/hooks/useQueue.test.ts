import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TranscriptBatchItem, TranscriptBatchSuccess } from "@/types";

vi.mock("@/lib/api", () => ({
  fetchTranscriptBatch: vi.fn(),
  uploadTranscriptFiles: vi.fn(),
}));

import { fetchTranscriptBatch, uploadTranscriptFiles } from "@/lib/api";
import { canRetry, finishedTranscripts, type QueueItem, useQueue } from "@/hooks/useQueue";

const mockedFetch = vi.mocked(fetchTranscriptBatch);
const mockedUpload = vi.mocked(uploadTranscriptFiles);

function success(url: string, id: number): TranscriptBatchSuccess {
  return {
    id,
    status: "success",
    url,
    source_type: "youtube",
    original_filename: null,
    title: `Video ${id}`,
    channel: "Channel",
    transcript_text: "hi",
    transcript_json: [],
    duration: 10,
    language: "en",
    label: null,
    notes: null,
    summary: null,
    has_thumbnail: false,
    already_saved: false,
    created_at: "2026-12-01T12:00:00",
  };
}

const A = "https://www.youtube.com/watch?v=aaaaaaaaaaa";
const B = "https://www.youtube.com/watch?v=bbbbbbbbbbb";

describe("useQueue.enqueue", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("collapses duplicate URLs so no item waits for a response that never comes", async () => {
    // The backend dedupes, so three inputs produce two rows.
    const response: TranscriptBatchItem[] = [
      success(A, 1),
      { status: "error", url: B, error_type: "NoTranscriptError", message: "No transcript", details: "" },
    ];
    mockedFetch.mockResolvedValue(response);
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      await result.current.enqueue([A, ` ${A} `, B]);
    });

    expect(mockedFetch).toHaveBeenCalledWith([A, B]);
    expect(result.current.items.map((item) => [item.label, item.status])).toEqual([
      [A, "done"],
      [B, "error"],
    ]);
  });

  it("matches responses by URL, not by position", async () => {
    mockedFetch.mockResolvedValue([
      { status: "error", url: B, error_type: "InvalidURLError", message: "Bad", details: "" },
      success(A, 7),
    ]);
    const { result } = renderHook(() => useQueue());

    let results: QueueItem[] = [];
    await act(async () => {
      results = await result.current.enqueue([A, B]);
    });

    expect(finishedTranscripts(results).map((item) => item.id)).toEqual([7]);
    const byLabel = Object.fromEntries(result.current.items.map((item) => [item.label, item.status]));
    expect(byLabel).toEqual({ [A]: "done", [B]: "error" });
  });

  it("marks an item as failed when the backend skipped it", async () => {
    mockedFetch.mockResolvedValue([success(A, 1)]);
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      await result.current.enqueue([A, B]);
    });

    const itemB = result.current.items.find((item) => item.label === B);
    expect(itemB?.status).toBe("error");
  });
});

describe("useQueue auto-clear", () => {
  it("clears finished items 12 s after they finish, even if other items arrive meanwhile", async () => {
    vi.useFakeTimers();
    try {
      mockedFetch.mockReset();
      mockedFetch.mockResolvedValueOnce([success(A, 1)]);
      mockedFetch.mockReturnValueOnce(new Promise(() => {}));
      const { result } = renderHook(() => useQueue());

      await act(async () => {
        await result.current.enqueue([A]);
      });
      await act(async () => {
        vi.advanceTimersByTime(8_000);
        void result.current.enqueue([B]);
      });
      await act(async () => {
        vi.advanceTimersByTime(5_000);
      });

      expect(result.current.items.map((item) => item.label)).toEqual([B]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useQueue.enqueueFiles", () => {
  it("uploads one file per request, so the request size cap is about one file", async () => {
    const files = [new File(["a"], "a.mp3"), new File(["b"], "b.mp3")];
    mockedUpload.mockReset();
    mockedUpload
      .mockResolvedValueOnce([success("a.mp3", 1)])
      .mockRejectedValueOnce({ response: { status: 413, data: { detail: "Request Entity Too Large" } } });
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      await result.current.enqueueFiles(files);
    });

    expect(mockedUpload.mock.calls).toEqual([[[files[0]]], [[files[1]]]]);
    expect(result.current.items.map((item) => [item.label, item.status, item.error?.error_type])).toEqual([
      ["a.mp3", "done", undefined],
      ["b.mp3", "error", "UnsupportedMediaError"],
    ]);
  });
});

describe("canRetry", () => {
  it("offers Retry for errors that can go away, not for a bad link or file", () => {
    const failed = (error_type: string) =>
      ({ status: "error", error: { error_type, message: "", details: "" } }) as QueueItem;

    expect(canRetry(failed("NetworkError"))).toBe(true);
    expect(canRetry(failed("RateLimitError"))).toBe(true);
    expect(canRetry(failed("BackendUnreachable"))).toBe(true);
    expect(canRetry(failed("InvalidURLError"))).toBe(false);
    expect(canRetry(failed("UnsupportedMediaError"))).toBe(false);
    expect(canRetry(failed("NoTranscriptError"))).toBe(false);
  });
});
