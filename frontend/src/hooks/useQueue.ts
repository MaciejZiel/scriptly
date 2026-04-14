import { useCallback, useState } from "react";

import { fetchTranscriptBatch } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptBatchError, TranscriptBatchSuccess } from "@/types";

export type QueueItem = {
  id: string;
  url: string;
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
      url,
      status: "pending",
      error: null,
      result: null,
    }));

    setItems((currentItems) => [...freshItems, ...currentItems]);
    setActive(true);

    const results: TranscriptBatchSuccess[] = [];

    for (const item of freshItems) {
      setItems((currentItems) =>
        currentItems.map((currentItem) =>
          currentItem.id === item.id ? { ...currentItem, status: "fetching", error: null } : currentItem,
        ),
      );

      try {
        const response = await fetchTranscriptBatch([item.url]);
        const firstResult = response[0];

        if (firstResult.status === "success") {
          results.push(firstResult);
          setItems((currentItems) =>
            currentItems.map((currentItem) =>
              currentItem.id === item.id ? { ...currentItem, status: "done", result: firstResult } : currentItem,
            ),
          );
        } else {
          const batchError = firstResult as TranscriptBatchError;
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
      } catch (nextError) {
        const normalizedError = normalizeApiError(nextError);
        setItems((currentItems) =>
          currentItems.map((currentItem) =>
            currentItem.id === item.id ? { ...currentItem, status: "error", error: normalizedError } : currentItem,
          ),
        );
      }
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
    removeItem,
  };
}
