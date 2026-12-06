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
  if (response.status === "success") return { ...item, status: "done", result: response };
  return {
    ...item,
    status: "error",
    error: { error_type: response.error_type, message: response.message, details: response.details },
  };
}

export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);

  const run = useCallback(
    async (
      fresh: QueueItem[],
      request: () => Promise<TranscriptBatchItem[]>,
      responseFor: (responses: TranscriptBatchItem[], item: QueueItem, index: number) => TranscriptBatchItem | undefined,
    ) => {
      setItems((current) => [...fresh, ...current]);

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
      return settled.flatMap((item) => (item.result ? [item.result] : []));
    },
    [],
  );

  const enqueue = useCallback(
    (urls: string[]) => {
      const unique = uniqueUrls(urls);
      if (unique.length === 0) return Promise.resolve([] as TranscriptBatchSuccess[]);
      const fresh = unique.map((url) => newItem(url, { kind: "url", url }));
      // The backend dedupes and may answer in any order, so match on the URL it echoes back.
      return run(
        fresh,
        () => fetchTranscriptBatch(unique),
        (responses, item) => responses.find((response) => response.url === item.label),
      );
    },
    [run],
  );

  const enqueueFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return Promise.resolve([] as TranscriptBatchSuccess[]);
      const fresh = files.map((file) => newItem(file.name, { kind: "file", file }));
      // Uploads are never deduped (two files can share a name), so the response keeps the order.
      return run(
        fresh,
        () => uploadTranscriptFiles(files),
        (responses, _item, index) => responses[index],
      );
    },
    [run],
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
      if (!target) return Promise.resolve([] as TranscriptBatchSuccess[]);
      removeItem(id);
      return target.retry.kind === "url" ? enqueue([target.retry.url]) : enqueueFiles([target.retry.file]);
    },
    [enqueue, enqueueFiles, items, removeItem],
  );

  const hasDone = items.some((item) => item.status === "done");
  useEffect(() => {
    if (!hasDone) return;
    const timer = window.setTimeout(clearDone, AUTO_CLEAR_DONE_MS);
    return () => window.clearTimeout(timer);
  }, [clearDone, hasDone, items]);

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
