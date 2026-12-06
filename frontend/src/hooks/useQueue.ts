import { useCallback, useEffect, useState } from "react";

import { fetchTranscriptBatch, uploadTranscriptFiles } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptBatchItem, TranscriptBatchSuccess } from "@/types";

type RetryPayload = { kind: "url"; url: string } | { kind: "file"; file: File };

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
};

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

  const enqueueFiles = useCallback(
    async (files: File[]) => {
      const fresh = files.map((file) => newItem(file.name, { kind: "file", file }));
      add(fresh);
      // One file per request, one after another: the backend transcribes one at a time anyway,
      // each row settles as soon as its file is done, and the request size cap stays about one file.
      const settled: QueueItem[] = [];
      for (const [index, item] of fresh.entries()) {
        settled.push(...(await resolve([item], () => uploadTranscriptFiles([files[index]]), (responses) => responses[0])));
      }
      return settled;
    },
    [add, resolve],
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
    removeItem,
    retryItem,
    clearDone,
  };
}
