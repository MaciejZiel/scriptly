import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TranscriptBatchItem, TranscriptBatchSuccess, UploadJobStatus } from "@/types";

vi.mock("@/lib/api", () => ({
  fetchTranscriptBatch: vi.fn(),
  createUploadJob: vi.fn(),
  cancelUploadJob: vi.fn(),
}));
vi.mock("@/lib/uploadJobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/uploadJobs")>()),
  followUploadJob: vi.fn(),
}));

import { cancelUploadJob, createUploadJob, fetchTranscriptBatch } from "@/lib/api";
import { followUploadJob } from "@/lib/uploadJobs";
import { canRetry, finishedTranscripts, type QueueItem, useQueue } from "@/hooks/useQueue";

const mockedFetch = vi.mocked(fetchTranscriptBatch);
const mockedCreate = vi.mocked(createUploadJob);
const mockedCancel = vi.mocked(cancelUploadJob);
const mockedFollow = vi.mocked(followUploadJob);

function job(overrides: Partial<UploadJobStatus> = {}): UploadJobStatus {
  return {
    job_id: "job-1",
    filename: "a.mp3",
    state: "queued",
    stage: "queued",
    progress: null,
    processed_seconds: 0,
    duration_seconds: null,
    queue_position: 1,
    cached: false,
    cancel_requested: false,
    error: null,
    result: null,
    ...overrides,
  };
}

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
  beforeEach(() => {
    mockedCreate.mockReset();
    mockedFollow.mockReset();
    mockedCancel.mockReset();
  });

  it("uploads one file per request and follows each job to its transcript", async () => {
    const files = [new File(["a"], "a.mp3"), new File(["b"], "b.mp3")];
    mockedCreate
      .mockResolvedValueOnce(job({ job_id: "job-a" }))
      .mockRejectedValueOnce({
        isAxiosError: true,
        response: { status: 413, data: { error_type: "FileTooLargeError", message: "Too big", details: "" } },
      });
    mockedFollow.mockImplementation(async (jobId, onUpdate) => {
      onUpdate(job({ job_id: jobId, state: "processing", stage: "transcribing", progress: 0.5 }));
      return job({ job_id: jobId, state: "done", stage: "done", progress: 1, result: success("a.mp3", 1) });
    });
    const { result } = renderHook(() => useQueue());

    let settled: QueueItem[] = [];
    await act(async () => {
      settled = await result.current.enqueueFiles(files);
    });

    expect(mockedCreate.mock.calls.map(([file]) => file)).toEqual(files);
    expect(mockedFollow).toHaveBeenCalledTimes(1);
    expect(finishedTranscripts(settled).map((item) => item.id)).toEqual([1]);
    expect(result.current.items.map((item) => [item.label, item.status, item.error?.error_type])).toEqual([
      ["a.mp3", "done", undefined],
      ["b.mp3", "error", "FileTooLargeError"],
    ]);
  });

  it("sends the next file once the previous one is stored, not once it is transcribed", async () => {
    const files = [new File(["a"], "a.mp3"), new File(["b"], "b.mp3")];
    mockedCreate.mockImplementation(async (file) => job({ job_id: `job-${file.name}` }));
    mockedFollow.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      void result.current.enqueueFiles(files);
    });

    expect(mockedCreate).toHaveBeenCalledTimes(2);
    expect(result.current.items.map((item) => item.jobId)).toEqual(["job-a.mp3", "job-b.mp3"]);
    expect(result.current.items.every((item) => item.status === "fetching")).toBe(true);
  });

  it("settles a file the backend already knew at once, without following it", async () => {
    mockedCreate.mockResolvedValue(job({ state: "done", stage: "done", cached: true, result: success("a.mp3", 3) }));
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      await result.current.enqueueFiles([new File(["a"], "a.mp3")]);
    });

    expect(mockedFollow).not.toHaveBeenCalled();
    expect(result.current.items[0].status).toBe("done");
  });

  it("reports a failed job with the backend's reason", async () => {
    mockedCreate.mockResolvedValue(job());
    mockedFollow.mockResolvedValue(
      job({ state: "error", stage: "failed", error: { error_type: "TranscriptionError", message: "No speech", details: "" } }),
    );
    const { result } = renderHook(() => useQueue());

    await act(async () => {
      await result.current.enqueueFiles([new File(["a"], "a.mp3")]);
    });

    expect(result.current.items[0].error?.message).toBe("No speech");
  });

  it("cancels a queued job through the backend", async () => {
    let finish: (status: UploadJobStatus) => void = () => {};
    mockedCreate.mockResolvedValue(job());
    mockedFollow.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mockedCancel.mockResolvedValue(job({ cancel_requested: true }));
    const { result } = renderHook(() => useQueue());
    await act(async () => {
      void result.current.enqueueFiles([new File(["a"], "a.mp3")]);
    });

    await act(async () => {
      await result.current.cancelItem(result.current.items[0].id);
    });
    expect(mockedCancel).toHaveBeenCalledWith("job-1");
    expect(result.current.items[0].job?.cancelRequested).toBe(true);

    await act(async () => {
      finish(job({ state: "cancelled", stage: "cancelled", error: { error_type: "JobCancelled", message: "Cancelled.", details: "" } }));
    });
    expect(result.current.items[0].status).toBe("error");
    expect(canRetry(result.current.items[0])).toBe(true);
  });

  it("waits for a free place when the backend queue is full, instead of failing the file", async () => {
    vi.useFakeTimers();
    try {
      const queueFull = {
        isAxiosError: true,
        response: { status: 429, data: { error_type: "QueueFullError", message: "Full", details: "" } },
      };
      mockedCreate.mockRejectedValueOnce(queueFull).mockResolvedValueOnce(job({ job_id: "job-late" }));
      mockedFollow.mockResolvedValue(job({ job_id: "job-late", state: "done", stage: "done", result: success("a.mp3", 4) }));
      const { result } = renderHook(() => useQueue());

      let done: Promise<QueueItem[]> = Promise.resolve([]);
      await act(async () => {
        done = result.current.enqueueFiles([new File(["a"], "a.mp3")]);
      });
      expect(result.current.items[0].job?.stage).toBe("waiting_for_room");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
        await done;
      });

      expect(mockedCreate).toHaveBeenCalledTimes(2);
      expect(result.current.items[0].status).toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends a waiting file again as soon as another file of the queue finishes", async () => {
    const queueFull = {
      isAxiosError: true,
      response: { status: 429, data: { error_type: "QueueFullError", message: "Full", details: "" } },
    };
    let finishFirst: (status: UploadJobStatus) => void = () => {};
    mockedCreate
      .mockResolvedValueOnce(job({ job_id: "job-1" }))
      .mockRejectedValueOnce(queueFull)
      .mockResolvedValueOnce(job({ job_id: "job-2" }));
    mockedFollow
      .mockReturnValueOnce(new Promise((resolve) => (finishFirst = resolve)))
      .mockResolvedValueOnce(job({ job_id: "job-2", state: "done", stage: "done", result: success("b.mp3", 2) }));
    const { result } = renderHook(() => useQueue());

    let done: Promise<QueueItem[]> = Promise.resolve([]);
    await act(async () => {
      done = result.current.enqueueFiles([new File(["a"], "a.mp3"), new File(["b"], "b.mp3")]);
    });
    expect(result.current.items[1].job?.stage).toBe("waiting_for_room");

    await act(async () => {
      finishFirst(job({ job_id: "job-1", state: "done", stage: "done", result: success("a.mp3", 1) }));
      await done;
    });

    expect(mockedCreate).toHaveBeenCalledTimes(3);
    expect(result.current.items.map((item) => item.status)).toEqual(["done", "done"]);
  });

  it("cancelling during the upload aborts the request", async () => {
    mockedCreate.mockImplementation(
      (_file, signal) =>
        new Promise((_resolve, reject) => signal?.addEventListener("abort", () => reject(new Error("canceled")))),
    );
    const { result } = renderHook(() => useQueue());
    let done: Promise<QueueItem[]> = Promise.resolve([]);
    await act(async () => {
      done = result.current.enqueueFiles([new File(["a"], "a.mp3")]);
    });

    await act(async () => {
      await result.current.cancelItem(result.current.items[0].id);
      await done;
    });

    expect(mockedCancel).not.toHaveBeenCalled();
    expect(result.current.items[0].error?.error_type).toBe("JobCancelled");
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
    expect(canRetry(failed("FileTooLargeError"))).toBe(false);
    expect(canRetry(failed("QueueFullError"))).toBe(true);
  });
});
