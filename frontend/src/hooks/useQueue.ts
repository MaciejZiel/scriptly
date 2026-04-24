import { useCallback, useEffect, useRef, useState } from "react";

import { fetchTranscriptBatch, uploadTranscriptFiles } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptBatchError, TranscriptBatchSuccess } from "@/types";

export type QueueItem = {
  id: string;
  label: string;
  source_type: "url" | "file";
  status: "pending" | "fetching" | "done" | "error";
  error?: ApiError | null;
  result?: TranscriptBatchSuccess | null;
  /** Track when the item flipped to "fetching" so we can time out zombie requests. */
  startedAt?: number;
  /** Reference for retry — urls store themselves, files re-cache the File object in memory. */
  retryPayload?: { kind: "url"; url: string } | { kind: "file"; file: File };
};

// Max time we'll let an item stay in the "fetching" state before flagging it as stale.
const STALE_TIMEOUT_MS = 8 * 60 * 1000; // 8 minutes
const AUTO_CLEAR_DONE_MS = 12 * 1000; // Auto-dismiss successful items from the ribbon.

export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [active, setActive] = useState(false);
  const activeCountRef = useRef(0);

  function beginBatch(count: number) {
    activeCountRef.current += count;
    setActive(activeCountRef.current > 0);
  }

  function endBatch(count: number) {
    activeCountRef.current = Math.max(0, activeCountRef.current - count);
    setActive(activeCountRef.current > 0);
  }

  const enqueue = useCallback(async (urls: string[]) => {
    const cleanUrls = urls.map((url) => url.trim()).filter(Boolean);
    if (cleanUrls.length === 0) {
      return [] as TranscriptBatchSuccess[];
    }

    const freshItems = cleanUrls.map<QueueItem>((url) => ({
      id: `${url}-${crypto.randomUUID()}`,
      label: url,
      source_type: "url",
      status: "pending",
      error: null,
      result: null,
      retryPayload: { kind: "url", url },
    }));

    setItems((currentItems) => [...freshItems, ...currentItems]);
    beginBatch(freshItems.length);
    setItems((currentItems) =>
      currentItems.map((currentItem) =>
        freshItems.some((item) => item.id === currentItem.id)
          ? { ...currentItem, status: "fetching", error: null, startedAt: Date.now() }
          : currentItem,
      ),
    );

    const results: TranscriptBatchSuccess[] = [];
    try {
      const response = await fetchTranscriptBatch(cleanUrls);
      for (const [index, item] of freshItems.entries()) {
        const batchItem = response[index];
        if (!batchItem) continue;

        if (batchItem.status === "success") {
          results.push(batchItem);
          setItems((currentItems) =>
            currentItems.map((currentItem) =>
              currentItem.id === item.id ? { ...currentItem, status: "done", result: batchItem } : currentItem,
            ),
          );
        } else {
          const batchError = batchItem as TranscriptBatchError;
          setItems((currentItems) =>
            currentItems.map((currentItem) =>
              currentItem.id === item.id
                ? {
                    ...currentItem,
                    status: "error",
                    error: {
                      error_type: batchError.error_type,
                      message: batchError.message,
                      details: batchError.details,
                    },
                  }
                : currentItem,
            ),
          );
        }
      }
    } catch (nextError) {
      const normalizedError = normalizeApiError(nextError);
      setItems((currentItems) =>
        currentItems.map((currentItem) =>
          freshItems.some((item) => item.id === currentItem.id)
            ? { ...currentItem, status: "error", error: normalizedError }
            : currentItem,
        ),
      );
    }

    endBatch(freshItems.length);
    return results;
  }, []);

  const enqueueFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) {
      return [] as TranscriptBatchSuccess[];
    }

    const freshItems = files.map<QueueItem>((file) => ({
      id: `${file.name}-${crypto.randomUUID()}`,
      label: file.name,
      source_type: "file",
      status: "pending",
      error: null,
      result: null,
      retryPayload: { kind: "file", file },
    }));

    setItems((currentItems) => [...freshItems, ...currentItems]);
    beginBatch(freshItems.length);
    setItems((currentItems) =>
      currentItems.map((currentItem) =>
        freshItems.some((item) => item.id === currentItem.id)
          ? { ...currentItem, status: "fetching", error: null, startedAt: Date.now() }
          : currentItem,
      ),
    );

    const results: TranscriptBatchSuccess[] = [];
    try {
      const response = await uploadTranscriptFiles(files);
      for (const [index, item] of freshItems.entries()) {
        const batchItem = response[index];
        if (!batchItem) continue;

        if (batchItem.status === "success") {
          results.push(batchItem);
          setItems((currentItems) =>
            currentItems.map((currentItem) =>
              currentItem.id === item.id ? { ...currentItem, status: "done", result: batchItem } : currentItem,
            ),
          );
        } else {
          const batchError = batchItem as TranscriptBatchError;
          setItems((currentItems) =>
            currentItems.map((currentItem) =>
              currentItem.id === item.id
                ? {
                    ...currentItem,
                    status: "error",
                    error: {
                      error_type: batchError.error_type,
                      message: batchError.message,
                      details: batchError.details,
                    },
                  }
                : currentItem,
            ),
          );
        }
      }
    } catch (nextError) {
      const normalizedError = normalizeApiError(nextError);
      setItems((currentItems) =>
        currentItems.map((currentItem) =>
          freshItems.some((item) => item.id === currentItem.id)
            ? { ...currentItem, status: "error", error: normalizedError }
            : currentItem,
        ),
      );
    }

    endBatch(freshItems.length);
    return results;
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((currentItems) => currentItems.filter((item) => item.id !== id));
  }, []);

  const clearDone = useCallback(() => {
    setItems((currentItems) => currentItems.filter((item) => item.status !== "done"));
  }, []);

  const retryItem = useCallback(
    async (id: string) => {
      const target = items.find((item) => item.id === id);
      if (!target || !target.retryPayload) return [] as TranscriptBatchSuccess[];

      setItems((currentItems) => currentItems.filter((item) => item.id !== id));
      if (target.retryPayload.kind === "url") {
        return enqueue([target.retryPayload.url]);
      }
      return enqueueFiles([target.retryPayload.file]);
    },
    [enqueue, enqueueFiles, items],
  );

  // Auto-clear completed items so the ribbon doesn't grow forever.
  useEffect(() => {
    const done = items.filter((item) => item.status === "done");
    if (done.length === 0) return;
    const timer = window.setTimeout(() => {
      setItems((currentItems) => currentItems.filter((item) => item.status !== "done"));
    }, AUTO_CLEAR_DONE_MS);
    return () => window.clearTimeout(timer);
  }, [items]);

  // Mark long-running items as stale to avoid a permanently "fetching" UI.
  useEffect(() => {
    const running = items.some((item) => item.status === "fetching" && item.startedAt);
    if (!running) return;
    const interval = window.setInterval(() => {
      const now = Date.now();
      setItems((currentItems) =>
        currentItems.map((item) => {
          if (item.status !== "fetching" || !item.startedAt) return item;
          if (now - item.startedAt < STALE_TIMEOUT_MS) return item;
          return {
            ...item,
            status: "error",
            error: {
              error_type: "TimeoutError",
              message: "This item has been processing for too long — the backend may be stuck.",
              details: item.label,
            },
          };
        }),
      );
    }, 15000);
    return () => window.clearInterval(interval);
  }, [items]);

  return {
    items,
    active,
    enqueue,
    enqueueFiles,
    removeItem,
    retryItem,
    clearDone,
  };
}
