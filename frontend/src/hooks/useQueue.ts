import { useCallback, useEffect, useRef, useState } from "react";

import { cancelUploadJob, createUploadJob, fetchTranscriptBatch } from "@/lib/api";
import { followUploadJob, isFinished } from "@/lib/uploadJobs";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptBatchItem, TranscriptBatchSuccess, UploadJobStatus } from "@/types";

type RetryPayload = { kind: "url"; url: string } | { kind: "file"; file: File };

/** Where an uploaded file is: being sent, waiting for Whisper, or being transcribed. */
export type FileJob = {
  /** waiting_for_room: the backend's queue was full; the file is sent again once a place frees up. */
  stage: "uploading" | "waiting_for_room" | UploadJobStatus["stage"];
  progress: number | null;
  processedSeconds: number;
  durationSeconds: number | null;
  queuePosition: number | null;
  cancelRequested: boolean;
};

export type QueueItem = {
  id: string;
  label: string;
  kind: "url" | "file";
  status: "fetching" | "done" | "error";
  startedAt: number;
  finishedAt?: number;
  error?: ApiError;
  result?: TranscriptBatchSuccess;
  retry: RetryPayload;
  /** Set for files once the backend has accepted them. */
  jobId?: string;
  job?: FileJob;
};

const UPLOADING: FileJob = {
  stage: "uploading",
  progress: null,
  processedSeconds: 0,
  durationSeconds: null,
  queuePosition: null,
  cancelRequested: false,
};

// After a 429 the file is sent again when one of this queue's files finishes, or after this long
// at the latest (the queue may be full because of another tab).
const QUEUE_FULL_RETRY_MS = 10_000;

const CANCELLED: ApiError = { error_type: "JobCancelled", message: "Cancelled.", details: "" };

function jobOf(status: UploadJobStatus): FileJob {
  return {
    stage: status.stage,
    progress: status.progress,
    processedSeconds: status.processed_seconds,
    durationSeconds: status.duration_seconds,
    queuePosition: status.queue_position,
    cancelRequested: status.cancel_requested,
  };
}

function settleJob(item: QueueItem, status: UploadJobStatus): QueueItem {
  const settled = { ...item, jobId: status.job_id, job: jobOf(status) };
  if (status.state === "done" && status.result) {
    return { ...settled, status: "done", result: status.result, finishedAt: Date.now() };
  }
  return { ...settled, status: "error", error: status.error ?? MISSING_RESPONSE };
}

// Finished items leave the queue on their own; failed ones stay until dismissed or retried.
const AUTO_CLEAR_DONE_MS = 12_000;

const MISSING_RESPONSE: ApiError = {
  error_type: "MissingResponse",
  message: "The backend returned no result for this item. Try again.",
  details: "",
};

function uniqueUrls(urls: string[]) {
  return [...new Set(urls.map((url) => url.trim()).filter(Boolean))];
}

function newItem(label: string, retry: RetryPayload): QueueItem {
  return {
    id: crypto.randomUUID(),
    label,
    kind: retry.kind,
    status: "fetching",
    startedAt: Date.now(),
    retry,
  };
}

function settle(item: QueueItem, response: TranscriptBatchItem | undefined): QueueItem {
  if (!response) return { ...item, status: "error", error: MISSING_RESPONSE };
  if (response.status === "success") return { ...item, status: "done", result: response, finishedAt: Date.now() };
  return {
    ...item,
    status: "error",
    error: { error_type: response.error_type, message: response.message, details: response.details },
  };
}

// Retrying these gives the same answer: the link or file itself has to change.
const PERMANENT_ERRORS = new Set([
  "InvalidURLError",
  "UnsupportedMediaError",
  "FileTooLargeError",
  "NoTranscriptError",
  "PrivateVideoError",
  "UnsupportedLanguageError",
]);

export function canRetry(item: QueueItem) {
  return item.status === "error" && !PERMANENT_ERRORS.has(item.error?.error_type ?? "");
}

/** The transcripts that came back from a settled batch. */
export function finishedTranscripts(items: QueueItem[]): TranscriptBatchSuccess[] {
  return items.flatMap((item) => (item.result ? [item.result] : []));
}

export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);

  const add = useCallback((fresh: QueueItem[]) => setItems((current) => [...fresh, ...current]), []);

  const resolve = useCallback(
    async (
      fresh: QueueItem[],
      request: () => Promise<TranscriptBatchItem[]>,
      responseFor: (responses: TranscriptBatchItem[], item: QueueItem, index: number) => TranscriptBatchItem | undefined,
    ) => {
      let settled: QueueItem[];
      try {
        const responses = await request();
        settled = fresh.map((item, index) => settle(item, responseFor(responses, item, index)));
      } catch (requestError) {
        const error = normalizeApiError(requestError);
        settled = fresh.map((item) => ({ ...item, status: "error", error }));
      }

      const byId = new Map(settled.map((item) => [item.id, item]));
      setItems((current) => current.map((item) => byId.get(item.id) ?? item));
      return settled;
    },
    [],
  );

  const enqueue = useCallback(
    (urls: string[]) => {
      const unique = uniqueUrls(urls);
      if (unique.length === 0) return Promise.resolve([] as QueueItem[]);
      const fresh = unique.map((url) => newItem(url, { kind: "url", url }));
      add(fresh);
      // The backend dedupes and may answer in any order, so match on the URL it echoes back.
      return resolve(
        fresh,
        () => fetchTranscriptBatch(unique),
        (responses, item) => responses.find((response) => response.url === item.label),
      );
    },
    [add, resolve],
  );

  const patch = useCallback((id: string, change: (item: QueueItem) => QueueItem) => {
    setItems((current) => current.map((item) => (item.id === id ? change(item) : item)));
  }, []);

  // Uploads still being sent, so Cancel can stop the request itself.
  const uploads = useRef(new Map<string, AbortController>());
  // Called whenever a file job settles, which frees a place in the backend's queue.
  const settleListeners = useRef(new Set<() => void>());

  const waitForRoom = useCallback((signal: AbortSignal) => {
    return new Promise<void>((resolve) => {
      const done = () => {
        window.clearTimeout(timer);
        settleListeners.current.delete(done);
        signal.removeEventListener("abort", done);
        resolve();
      };
      const timer = window.setTimeout(done, QUEUE_FULL_RETRY_MS);
      settleListeners.current.add(done);
      signal.addEventListener("abort", done);
    });
  }, []);

  /** Sends the file; while the backend answers 429, waits for a free place and sends it again. */
  const sendFile = useCallback(
    async (item: QueueItem, file: File, signal: AbortSignal): Promise<UploadJobStatus> => {
      for (;;) {
        try {
          return await createUploadJob(file, signal);
        } catch (rawError) {
          if (signal.aborted || normalizeApiError(rawError).error_type !== "QueueFullError") throw rawError;
        }
        patch(item.id, (current) => ({ ...current, job: { ...UPLOADING, stage: "waiting_for_room" } }));
        await waitForRoom(signal);
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
        patch(item.id, (current) => ({ ...current, job: UPLOADING }));
      }
    },
    [patch, waitForRoom],
  );

  /** Sends one file and follows its job. `sent` settles once the upload request is over. */
  const startFile = useCallback(
    (item: QueueItem, file: File) => {
      const controller = new AbortController();
      uploads.current.set(item.id, controller);
      let markSent: () => void = () => {};
      const sent = new Promise<void>((resolve) => (markSent = resolve));

      const done = (async (): Promise<QueueItem> => {
        let settled: QueueItem;
        try {
          let status: UploadJobStatus;
          try {
            status = await sendFile(item, file, controller.signal);
          } finally {
            uploads.current.delete(item.id);
            markSent();
          }
          const accepted = { ...item, jobId: status.job_id, job: jobOf(status) };
          patch(item.id, () => accepted);
          if (!isFinished(status)) {
            status = await followUploadJob(status.job_id, (update) =>
              patch(item.id, (current) => ({ ...current, job: jobOf(update) })),
            );
          }
          settled = settleJob(accepted, status);
        } catch (rawError) {
          const error = controller.signal.aborted ? CANCELLED : normalizeApiError(rawError);
          settled = { ...item, status: "error", error };
        }
        patch(item.id, () => settled);
        for (const listener of [...settleListeners.current]) listener();
        return settled;
      })();

      return { sent, done };
    },
    [patch, sendFile],
  );

  const enqueueFiles = useCallback(
    async (files: File[]) => {
      const fresh = files.map((file) => ({ ...newItem(file.name, { kind: "file", file }), job: UPLOADING }));
      add(fresh);
      // One file per request, one after another, so the request size cap stays about one file. The
      // backend answers as soon as a file is stored; the transcription runs as a job meanwhile.
      const followers: Promise<QueueItem>[] = [];
      for (const [index, item] of fresh.entries()) {
        const { sent, done } = startFile(item, files[index]);
        followers.push(done);
        await sent;
      }
      return Promise.all(followers);
    },
    [add, startFile],
  );

  const cancelItem = useCallback(
    async (id: string) => {
      const upload = uploads.current.get(id);
      if (upload) {
        upload.abort();
        return;
      }
      const target = items.find((item) => item.id === id);
      if (!target?.jobId || target.status !== "fetching") return;
      const jobId = target.jobId;
      patch(id, (item) => (item.job ? { ...item, job: { ...item.job, cancelRequested: true } } : item));
      try {
        await cancelUploadJob(jobId);
      } catch (rawError) {
        // 409: it finished first; the follower reports how. Anything else: let the user try again.
        if (normalizeApiError(rawError).error_type !== "ConflictError") {
          patch(id, (item) => (item.job ? { ...item, job: { ...item.job, cancelRequested: false } } : item));
        }
      }
    },
    [items, patch],
  );

  const removeItem = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clearDone = useCallback(() => {
    setItems((current) => current.filter((item) => item.status !== "done"));
  }, []);

  const retryItem = useCallback(
    (id: string) => {
      const target = items.find((item) => item.id === id);
      if (!target) return Promise.resolve([] as QueueItem[]);
      removeItem(id);
      return target.retry.kind === "url" ? enqueue([target.retry.url]) : enqueueFiles([target.retry.file]);
    },
    [enqueue, enqueueFiles, items, removeItem],
  );

  // Each finished item gets its own 12 s, counted from when it finished, so new activity in the
  // queue does not keep old rows around.
  useEffect(() => {
    const finished = items.flatMap((item) => (item.status === "done" && item.finishedAt ? [item.finishedAt] : []));
    if (finished.length === 0) return;
    const delay = Math.max(0, Math.min(...finished) + AUTO_CLEAR_DONE_MS - Date.now());
    const timer = window.setTimeout(() => {
      const cutoff = Date.now() - AUTO_CLEAR_DONE_MS;
      setItems((current) => current.filter((item) => !(item.status === "done" && (item.finishedAt ?? 0) <= cutoff)));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [items]);

  return {
    items,
    active: items.some((item) => item.status === "fetching"),
    enqueue,
    enqueueFiles,
    cancelItem,
    removeItem,
    retryItem,
    clearDone,
  };
}
