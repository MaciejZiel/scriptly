import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TranscriptRecord } from "@/types";

vi.mock("@/lib/api", () => ({
  exportTranscript: vi.fn(),
  summarizeTranscript: vi.fn(),
  translateTranscript: vi.fn(),
}));

import { summarizeTranscript, translateTranscript } from "@/lib/api";
import { useTranscript } from "@/hooks/useTranscript";

function record(id: number, overrides: Partial<TranscriptRecord> = {}): TranscriptRecord {
  return {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    source_type: "youtube",
    original_filename: null,
    video_id: String(id),
    title: `Video ${id}`,
    channel: "Channel",
    duration: 60,
    language: "en",
    transcript_json: [],
    transcript_text: "hello",
    summary: null,
    label: null,
    notes: null,
    video_published_at: null,
    created_at: "2026-12-01T12:00:00",
    updated_at: "2026-12-01T12:00:00",
    has_thumbnail: false,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useTranscript", () => {
  beforeEach(() => {
    vi.mocked(translateTranscript).mockReset();
    vi.mocked(summarizeTranscript).mockReset();
  });

  it("drops a translation that finishes after the user opened another transcript", async () => {
    const pending = deferred<{ translated_text: string }>();
    vi.mocked(translateTranscript).mockReturnValue(pending.promise);
    const { result, rerender } = renderHook(({ item }) => useTranscript(item), {
      initialProps: { item: record(1) },
    });

    let translation: Promise<void> | undefined;
    act(() => {
      translation = result.current.translate("en_to_pl");
    });
    rerender({ item: record(2) });
    await act(async () => {
      pending.resolve({ translated_text: "tłumaczenie nagrania 1" });
      await translation;
    });

    expect(result.current.translatedText).toBeNull();
    expect(result.current.translating).toBe(false);
  });

  it("drops a late summary and a late error from the previous transcript", async () => {
    const summary = deferred<{ summary: string }>();
    const failingTranslation = deferred<{ translated_text: string }>();
    vi.mocked(summarizeTranscript).mockReturnValue(summary.promise);
    vi.mocked(translateTranscript).mockReturnValue(failingTranslation.promise);
    const { result, rerender } = renderHook(({ item }) => useTranscript(item), {
      initialProps: { item: record(1) },
    });

    let calls: Promise<unknown>[] = [];
    act(() => {
      calls = [result.current.summarize(), result.current.translate("en_to_pl")];
    });
    rerender({ item: record(2, { summary: "summary of 2" }) });
    await act(async () => {
      summary.resolve({ summary: "summary of 1" });
      failingTranslation.reject({ response: { data: { error_type: "NetworkError", message: "down" } } });
      await Promise.allSettled(calls);
    });

    expect(result.current.summary).toBe("summary of 2");
    expect(result.current.error).toBeNull();
    expect(result.current.summarizing).toBe(false);
  });

  it("keeps the summary when the user stays on the same transcript", async () => {
    vi.mocked(summarizeTranscript).mockResolvedValue({ summary: "- point" });
    const { result } = renderHook(() => useTranscript(record(1)));

    await act(async () => {
      await result.current.summarize();
    });

    expect(result.current.summary).toBe("- point");
  });

  it("keeps the translation when only the notes of the open transcript change", async () => {
    vi.mocked(translateTranscript).mockResolvedValue({ translated_text: "cześć" });
    const { result, rerender } = renderHook(({ item }) => useTranscript(item), {
      initialProps: { item: record(1) },
    });
    await act(async () => {
      await result.current.translate("en_to_pl");
    });

    rerender({ item: record(1, { notes: "new note", updated_at: "2026-12-02T08:00:00" }) });

    expect(result.current.translatedText).toBe("cześć");
  });

  it("drops the old summary and translation when the open transcript is fetched again with new text", async () => {
    vi.mocked(translateTranscript).mockResolvedValue({ translated_text: "cześć" });
    const { result, rerender } = renderHook(({ item }) => useTranscript(item), {
      initialProps: { item: record(1, { summary: "old summary" }) },
    });
    await act(async () => {
      await result.current.translate("en_to_pl");
    });

    rerender({ item: record(1, { transcript_text: "corrected captions", summary: null }) });

    expect(result.current.summary).toBeNull();
    expect(result.current.translatedText).toBeNull();
  });
});
