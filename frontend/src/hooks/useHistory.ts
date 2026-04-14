import { useEffect, useState } from "react";

import { deleteHistoryItem, fetchHistory, fetchHistoryItem, updateHistoryItem } from "@/lib/api";
import type { ApiError, HistoryItem, TranscriptRecord } from "@/types";
import { normalizeApiError } from "@/lib/utils";

export function useHistory() {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedItem, setSelectedItem] = useState<TranscriptRecord | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  async function loadHistory(nextSearch = search) {
    setLoading(true);
    setError(null);
    try {
      const history = await fetchHistory(nextSearch);
      setItems(history);
    } catch (nextError) {
      setError(normalizeApiError(nextError));
    } finally {
      setLoading(false);
    }
  }

  async function selectHistoryItem(id: number) {
    setSelectedId(id);
    setError(null);
    try {
      const item = await fetchHistoryItem(id);
      setSelectedItem(item);
    } catch (nextError) {
      setError(normalizeApiError(nextError));
    }
  }

  async function removeHistoryItem(id: number) {
    await deleteHistoryItem(id);
    setItems((currentItems) => currentItems.filter((item) => item.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      setSelectedItem(null);
    }
  }

  async function patchHistoryItem(id: number, payload: { label?: string | null; notes?: string | null }) {
    const item = await updateHistoryItem(id, payload);
    setSelectedItem(item);
    setItems((currentItems) =>
      currentItems.map((historyItem) =>
        historyItem.id === id
          ? {
              ...historyItem,
              label: item.label,
            }
          : historyItem,
      ),
    );
    return item;
  }

  useEffect(() => {
    void loadHistory();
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
