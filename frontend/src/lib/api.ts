import axios from "axios";

import type {
  HistoryItem,
  SettingsMap,
  TranscriptBatchItem,
  TranscriptRecord,
} from "@/types";

export type ExportKind = "txt" | "pdf" | "docx" | "gdocs";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:8000",
  timeout: 60000,
});

export async function fetchTranscriptBatch(urls: string[]) {
  const response = await api.post<TranscriptBatchItem[]>("/transcript/batch", {
    urls,
    include_timestamps: true,
  });
  return response.data;
}

export async function uploadTranscriptFiles(files: File[]) {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }

  const response = await api.post<TranscriptBatchItem[]>("/transcript/upload", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: 0,
  });
  return response.data;
}

export async function fetchHistory(search = "") {
  const response = await api.get<HistoryItem[]>("/history", {
    params: search ? { search } : undefined,
  });
  return response.data;
}

export async function fetchHistoryItem(id: number) {
  const response = await api.get<TranscriptRecord>(`/history/${id}`);
  return response.data;
}

export async function updateHistoryItem(id: number, payload: { label?: string | null; notes?: string | null }) {
  const response = await api.patch<TranscriptRecord>(`/history/${id}`, payload);
  return response.data;
}

export async function deleteHistoryItem(id: number) {
  await api.delete(`/history/${id}`);
}

export async function translateTranscript(id: number, direction: "pl_to_en" | "en_to_pl") {
  const response = await api.post<{ translated_text: string }>("/translate", { id, direction });
  return response.data;
}

export async function summarizeTranscript(id: number) {
  const response = await api.post<{ summary: string }>("/summarize", { id });
  return response.data;
}

export async function getSettings() {
  const response = await api.get<{ settings: SettingsMap }>("/settings");
  return response.data.settings;
}

export async function patchSetting(key: keyof SettingsMap, value: string) {
  const response = await api.patch<{ settings: SettingsMap }>("/settings", { key, value });
  return response.data.settings;
}

export async function exportTranscript(kind: ExportKind, id: number, includeTimestamps = true) {
  if (kind === "gdocs") {
    const response = await api.post(`/export/${kind}`, { id, include_timestamps: includeTimestamps });
    return response.data;
  }

  const response = await api.post(`/export/${kind}`, { id, include_timestamps: includeTimestamps }, { responseType: "blob" });
  return response.data as Blob;
}

export default api;
