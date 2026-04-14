import { useCallback, useEffect, useState } from "react";

import { exportTranscript, summarizeTranscript, translateTranscript } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, TranscriptRecord } from "@/types";

export function useTranscript(transcript: TranscriptRecord | null) {
  const [includeTimestamps, setIncludeTimestamps] = useState(true);
  const [translatedText, setTranslatedText] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    setTranslatedText(null);
    setSummary(transcript?.summary ?? null);
    setError(null);
  }, [transcript]);

  const translate = useCallback(async (direction: "pl_to_en" | "en_to_pl") => {
    if (!transcript) {
      return;
    }

    setTranslating(true);
    setError(null);
    try {
      const response = await translateTranscript(transcript.id, direction);
      setTranslatedText(response.translated_text);
    } catch (nextError) {
      setError(normalizeApiError(nextError));
    } finally {
      setTranslating(false);
    }
  }, [transcript]);

  const summarize = useCallback(async () => {
    if (!transcript) {
      return null;
    }

    setSummarizing(true);
    setError(null);
    try {
      const response = await summarizeTranscript(transcript.id);
      setSummary(response.summary);
      return response.summary;
    } catch (nextError) {
      const normalizedError = normalizeApiError(nextError);
      setError(normalizedError);
      return null;
    } finally {
      setSummarizing(false);
    }
  }, [transcript]);

  const runExport = useCallback(async (kind: "txt" | "pdf" | "docx" | "notion" | "gdocs") => {
    if (!transcript) {
      return null;
    }

    setError(null);

    try {
      const result = await exportTranscript(kind, transcript.id, includeTimestamps);
      return result;
    } catch (nextError) {
      const normalizedError = normalizeApiError(nextError);
      setError(normalizedError);
      return null;
    }
  }, [includeTimestamps, transcript]);

  return {
    includeTimestamps,
    setIncludeTimestamps,
    translatedText,
    translating,
    summary,
    summarizing,
    error,
    translate,
    summarize,
    runExport,
  };
}
