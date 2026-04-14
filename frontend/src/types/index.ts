export type TranscriptSegment = {
  text: string;
  start: number;
  duration: number;
};

export type TranscriptRecord = {
  id: number;
  url: string;
  source_type: "youtube" | "audio" | "video" | string;
  original_filename: string | null;
  video_id: string;
  title: string;
  channel: string;
  duration: number | null;
  language: string;
  transcript_json: TranscriptSegment[];
  transcript_text: string;
  summary: string | null;
  label: string | null;
  notes: string | null;
  video_published_at: string | null;
  created_at: string;
  updated_at: string;
  thumbnail_base64: string | null;
};

export type HistoryItem = {
  id: number;
  source_type: "youtube" | "audio" | "video" | string;
  original_filename: string | null;
  title: string;
  channel: string;
  duration: number | null;
  language: string;
  label: string | null;
  created_at: string;
  thumbnail_base64: string | null;
};

export type TranscriptBatchSuccess = {
  id: number;
  status: "success";
  url: string;
  source_type: "youtube" | "audio" | "video" | string;
  original_filename: string | null;
  title: string;
  channel: string;
  transcript_text: string;
  transcript_json: TranscriptSegment[];
  duration: number | null;
  language: string;
  label: string | null;
  notes: string | null;
  summary: string | null;
  thumbnail_base64: string | null;
  created_at: string;
};

export type TranscriptBatchError = {
  status: "error";
  url: string;
  error_type: string;
  message: string;
  details: string;
};

export type TranscriptBatchItem = TranscriptBatchSuccess | TranscriptBatchError;

export type SettingsMap = {
  google_refresh_token: string;
  summary_provider: string;
  gemini_api_key: string;
  huggingface_api_key: string;
  onboarding_shown: string;
};

export type ApiError = {
  error_type: string;
  message: string;
  details?: string;
};
