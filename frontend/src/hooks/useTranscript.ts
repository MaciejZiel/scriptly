import { useCallback, useEffect, useRef, useState } from "react";

import { exportTranscript, type ExportKind, summarizeTranscript, translateTranscript } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptRecord } from "@/types";

export type TranslationDirection = "pl_to_en" | "en_to_pl";

export function useTranscript(transcript: TranscriptRecord | null) {
  const transcriptId = transcript?.id ?? null;
  const transcriptText = transcript?.transcript_text ?? null;
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summary, setSummary] = useState<string | null>(transcript?.summary ?? null);
  const [error, setError] = useState<ApiError | null>(null);

  // Requests can outlive the selection. Results are only applied if the user is still
  // looking at the transcript the request was made for.
  const currentIdRef = useRef(transcriptId);
  currentIdRef.current = transcriptId;
  const isCurrent = (id: number) => currentIdRef.current === id;

  const initialSummaryRef = useRef(transcript?.summary ?? null);
  initialSummaryRef.current = transcript?.summary ?? null;

  // Reset on another transcript, or on the same one fetched again with different text. Saving
  // notes or a label also replaces the record object, and must not throw the results away.
  useEffect(() => {
    setTranslatedText(null);
    setTranslating(false);
    setSummarizing(false);
    setSummary(initialSummaryRef.current);
    setError(null);
  }, [transcriptId, transcriptText]);

  const translate = useCallback(
    async (direction: TranslationDirection) => {
      if (transcriptId === null) return;
      setTranslating(true);
      setError(null);
      try {
        const response = await translateTranscript(transcriptId, direction);
        if (isCurrent(transcriptId)) setTranslatedText(response.translated_text);
      } catch (requestError) {
        if (isCurrent(transcriptId)) setError(normalizeApiError(requestError));
      } finally {
        if (isCurrent(transcriptId)) setTranslating(false);
      }
    },
    [transcriptId],
  );

  const summarize = useCallback(async () => {
    if (transcriptId === null) return null;
    setSummarizing(true);
    setError(null);
    try {
      const response = await summarizeTranscript(transcriptId);
      if (!isCurrent(transcriptId)) return null;
      setSummary(response.summary);
      return response.summary;
    } catch (requestError) {
      if (isCurrent(transcriptId)) setError(normalizeApiError(requestError));
      return null;
    } finally {
      if (isCurrent(transcriptId)) setSummarizing(false);
    }
  }, [transcriptId]);

  const runExport = useCallback(
    async (kind: ExportKind) => {
      if (transcriptId === null) return null;
      setError(null);
      try {
        return await exportTranscript(kind, transcriptId, includeTimestamps);
      } catch (requestError) {
        if (isCurrent(transcriptId)) setError(normalizeApiError(requestError));
        return null;
      }
    },
    [includeTimestamps, transcriptId],
  );

  return {
    includeTimestamps,
    setIncludeTimestamps,
    translatedText,
    translating,
    summary,
    summarizing,
    error,
    clearError: () => setError(null),
    translate,
    summarize,
    runExport,
  };
}
