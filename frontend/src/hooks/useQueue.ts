import { useCallback, useState } from "react";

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
};

export function useQueue() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [active, setActive] = useState(false);

  const enqueue = useCallback(async (urls: string[]) => {
    const cleanUrls = urls.map((url) => url.trim()).filter(Boolean);
    if (cleanUrls.length === 0) {
      return [];
    }

    const freshItems = cleanUrls.map<QueueItem>((url) => ({
      id: `${url}-${crypto.randomUUID()}`,
      label: url,
      source_type: "url",
      status: "pending",
      error: null,
      result: null,
    }));

    setItems((currentItems) => [...freshItems, ...currentItems]);
    setActive(true);
    setItems((currentItems) =>
      currentItems.map((currentItem) =>
        freshItems.some((item) => item.id === currentItem.id)
          ? { ...currentItem, status: "fetching", error: null }
          : currentItem,
      ),
    );

    const results: TranscriptBatchSuccess[] = [];
    try {
      const response = await fetchTranscriptBatch(cleanUrls);
      for (const [index, item] of freshItems.entries()) {
        const batchItem = response[index];
        if (!batchItem) {
          continue;
        }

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

    setActive(false);
    return results;
  }, []);

  const enqueueFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) {
      return [];
    }

    const freshItems = files.map<QueueItem>((file) => ({
      id: `${file.name}-${crypto.randomUUID()}`,
      label: file.name,
      source_type: "file",
      status: "pending",
      error: null,
      result: null,
    }));

    setItems((currentItems) => [...freshItems, ...currentItems]);
    setActive(true);
    setItems((currentItems) =>
      currentItems.map((currentItem) =>
        freshItems.some((item) => item.id === currentItem.id)
          ? { ...currentItem, status: "fetching", error: null }
          : currentItem,
      ),
    );

    const results: TranscriptBatchSuccess[] = [];
    try {
      const response = await uploadTranscriptFiles(files);
      for (const [index, item] of freshItems.entries()) {
        const batchItem = response[index];
        if (!batchItem) {
          continue;
        }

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

    setActive(false);
    return results;
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((currentItems) => currentItems.filter((item) => item.id !== id));
  }, []);

  return {
    items,
    active,
    enqueue,
    enqueueFiles,
    removeItem,
  };
}
