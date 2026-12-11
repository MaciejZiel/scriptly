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
  has_thumbnail: boolean;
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
  has_thumbnail: boolean;
};

export type TranscriptBatchSuccess = {
  id: number;
  /** The video was in the library before; this fetch refreshed it. */
  already_saved: boolean;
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
  has_thumbnail: boolean;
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

export type UploadJobState = "queued" | "processing" | "done" | "error" | "cancelled";

export type UploadJobStatus = {
  job_id: string;
  filename: string;
  state: UploadJobState;
  stage: "queued" | "extracting" | "transcribing" | "saving" | "done" | "failed" | "cancelled" | "interrupted";
  /** Share of the audio transcribed so far, 0 to 1; null until Whisper knows the length. */
  progress: number | null;
  processed_seconds: number;
  duration_seconds: number | null;
  /** 1 for the next file a worker picks up; null once it is no longer waiting. */
  queue_position: number | null;
  /** The transcript came from an earlier upload of the same file. */
  cached: boolean;
  cancel_requested: boolean;
  error: ApiError | null;
  result: TranscriptBatchSuccess | null;
};

export type SettingsMap = {
  gemini_api_key: string;
};

export type ApiError = {
  error_type: string;
  message: string;
  details?: string;
};
