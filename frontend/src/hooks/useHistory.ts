import { useCallback, useRef, useState } from "react";

import { deleteHistoryItem, fetchHistory, fetchHistoryItem, updateHistoryItem } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, HistoryItem, TranscriptRecord } from "@/types";

export function useHistory() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState<TranscriptRecord | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  // Both the list (debounced search) and the detail view can have several requests in flight;
  // only the most recent one is allowed to update state.
  const listRequestRef = useRef(0);
  const selectedIdRef = useRef<number | null>(null);

  const loadHistory = useCallback(async (nextSearch = "") => {
    const request = ++listRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const history = await fetchHistory(nextSearch);
      if (request === listRequestRef.current) setItems(history);
    } catch (requestError) {
      if (request === listRequestRef.current) setError(normalizeApiError(requestError));
    } finally {
      if (request === listRequestRef.current) setLoading(false);
    }
  }, []);

  const selectHistoryItem = useCallback(async (id: number) => {
    selectedIdRef.current = id;
    setSelectedId(id);
    setError(null);
    try {
      const item = await fetchHistoryItem(id);
      if (selectedIdRef.current === id) setSelectedItem(item);
    } catch (requestError) {
      if (selectedIdRef.current === id) setError(normalizeApiError(requestError));
    }
  }, []);

  const removeHistoryItem = useCallback(async (id: number) => {
    await deleteHistoryItem(id);
    setItems((current) => current.filter((item) => item.id !== id));
    if (selectedIdRef.current === id) {
      selectedIdRef.current = null;
      setSelectedId(null);
      setSelectedItem(null);
    }
  }, []);

  const patchHistoryItem = useCallback(async (id: number, payload: { label?: string | null; notes?: string | null }) => {
    const item = await updateHistoryItem(id, payload);
    if (selectedIdRef.current === id) setSelectedItem(item);
    setItems((current) =>
      current.map((historyItem) => (historyItem.id === id ? { ...historyItem, label: item.label } : historyItem)),
    );
    return item;
  }, []);

  return {
    items,
    selectedId,
    selectedItem,
    search,
    loading,
    error,
    setSearch,
    loadHistory,
    selectHistoryItem,
    removeHistoryItem,
    patchHistoryItem,
    setSelectedItem,
  };
}
