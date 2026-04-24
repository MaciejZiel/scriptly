import axios, { AxiosError } from "axios";

import type {
  ApiError,
  HistoryItem,
  SettingsMap,
  TranscriptBatchItem,
  TranscriptRecord,
} from "@/types";

export type ExportKind = "txt" | "pdf" | "docx";

function resolveApiBaseUrl() {
  if (typeof window === "undefined") {
    return import.meta.env.VITE_API_URL || "http://localhost:8000";
  }

  const runtimeApiUrl =
    window.__SCRIPTLY_API_URL__ ||
    window.__SCRIPTLY_DESKTOP_RUNTIME__?.apiUrl ||
    window.localStorage.getItem("scriptly.apiUrl") ||
    new URLSearchParams(window.location.search).get("apiUrl");

  return runtimeApiUrl || import.meta.env.VITE_API_URL || "http://localhost:8000";
}

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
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

export async function patchSetting(
  key: keyof SettingsMap,
  value: string,
  options: { allowClear?: boolean } = {},
) {
  const response = await api.patch<{ settings: SettingsMap }>("/settings", {
    key,
    value,
    ...(options.allowClear ? { allow_clear: true } : {}),
  });
  return response.data.settings;
}

export function buildThumbnailUrl(id: number): string {
  const base = (api.defaults.baseURL ?? "").replace(/\/$/, "");
  return `${base}/history/${id}/thumbnail`;
}

async function blobToJson(blob: Blob): Promise<unknown> {
  const text = await blob.text();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function exportTranscript(kind: ExportKind, id: number, includeTimestamps = true) {
  try {
    const response = await api.post(
      `/export/${kind}`,
      { id, include_timestamps: includeTimestamps },
      { responseType: "blob" },
    );
    return response.data as Blob;
  } catch (rawError) {
    // When an error comes back with responseType=blob we need to unwrap the JSON body ourselves.
    const axiosError = rawError as AxiosError<Blob | ApiError>;
    const data = axiosError.response?.data;
    if (data instanceof Blob) {
      const parsed = (await blobToJson(data)) as Partial<ApiError> | null;
      if (parsed && typeof parsed.error_type === "string" && typeof parsed.message === "string") {
        throw {
          ...axiosError,
          response: { ...axiosError.response, data: parsed },
        } as AxiosError<ApiError>;
      }
    }
    throw rawError;
  }
}

export default api;
