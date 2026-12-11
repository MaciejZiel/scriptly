import axios, { AxiosError } from "axios";

import type {
  ApiError,
  HistoryItem,
  SettingsMap,
  TranscriptBatchItem,
  TranscriptRecord,
  UploadJobStatus,
} from "@/types";

export type ExportKind = "txt" | "pdf" | "docx";

const DEFAULT_API_URL = "http://localhost:8000";
const LOOPBACK_URL = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/;

/**
 * The desktop shell starts the backend on a free port and injects it before the page loads.
 * Nothing else may override the URL: requests carry the Gemini key setting, so a value read
 * from the query string or localStorage would let a crafted link point the app elsewhere.
 */
export function resolveApiBaseUrl() {
  const fallback = import.meta.env.VITE_API_URL || DEFAULT_API_URL;
  if (typeof window === "undefined") return fallback;

  const injected = window.__SCRIPTLY_API_URL__ || window.__SCRIPTLY_DESKTOP_RUNTIME__?.apiUrl;
  return injected && LOOPBACK_URL.test(injected) ? injected : fallback;
}

// Milliseconds. 0 means no limit: sending a 1 GB file can take a while on a slow disk, and the
// transcription itself runs as a job the queue follows separately.
export const REQUEST_TIMEOUTS = {
  default: 30_000,
  batch: 10 * 60_000,
  upload: 0,
  // Up to 20 chunk summaries plus a merge, each allowed 60 s by the backend.
  summarize: 22 * 60_000,
  translate: 10 * 60_000,
  export: 2 * 60_000,
} as const;

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: REQUEST_TIMEOUTS.default,
});

export async function fetchTranscriptBatch(urls: string[]) {
  const response = await api.post<TranscriptBatchItem[]>(
    "/transcript/batch",
    { urls },
    { timeout: REQUEST_TIMEOUTS.batch },
  );
  return response.data;
}

/** Sends one file and returns the queued job (202), or a finished one when the file was seen before. */
export async function createUploadJob(file: File, signal?: AbortSignal) {
  const formData = new FormData();
  formData.append("file", file);
  const response = await api.post<UploadJobStatus>("/transcript/jobs", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: REQUEST_TIMEOUTS.upload,
    signal,
  });
  return response.data;
}

export async function getUploadJob(jobId: string) {
  const response = await api.get<UploadJobStatus>(`/transcript/jobs/${encodeURIComponent(jobId)}`);
  return response.data;
}

export async function cancelUploadJob(jobId: string) {
  const response = await api.post<UploadJobStatus>(`/transcript/jobs/${encodeURIComponent(jobId)}/cancel`);
  return response.data;
}

export function uploadJobEventsUrl(jobId: string) {
  return `${apiBaseUrl()}/transcript/jobs/${encodeURIComponent(jobId)}/events`;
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
  const response = await api.post<{ translated_text: string }>(
    "/translate",
    { id, direction },
    { timeout: REQUEST_TIMEOUTS.translate },
  );
  return response.data;
}

export async function summarizeTranscript(id: number) {
  const response = await api.post<{ summary: string }>("/summarize", { id }, { timeout: REQUEST_TIMEOUTS.summarize });
  return response.data;
}

export type Access = { publicMode: boolean; canWrite: boolean };

/** Whether this visitor may change anything. A public copy of the app is read-only until the owner
 * signs in; a backend from before public mode has no /auth route and is always writable. */
export async function getAccess(): Promise<Access> {
  try {
    const response = await api.get<{ public_mode: boolean; can_write: boolean }>("/auth/status");
    return { publicMode: response.data.public_mode, canWrite: response.data.can_write };
  } catch (error) {
    if (error instanceof AxiosError && error.response?.status === 404) return { publicMode: false, canWrite: true };
    throw error;
  }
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

export function apiBaseUrl(): string {
  return (api.defaults.baseURL ?? "").replace(/\/$/, "");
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
      { responseType: "blob", timeout: REQUEST_TIMEOUTS.export },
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
