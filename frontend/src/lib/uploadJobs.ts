import { getUploadJob, uploadJobEventsUrl } from "@/lib/api";
import { normalizeApiError } from "@/lib/utils";
import type { ApiError, UploadJobStatus } from "@/types";

export const POLL_INTERVAL_MS = 1_000;
// Polling gives up after this many failed requests in a row, about half a minute without a backend.
export const MAX_POLL_FAILURES = 30;
// EventSource reconnects forever on its own. After this many errors without a message in between,
// the stream is closed and the job is polled instead, which can give up.
export const MAX_STREAM_ERRORS = 3;

export const JOB_GONE: ApiError = {
  error_type: "JobNotFound",
  message: "The backend no longer knows this upload, probably because it restarted. Upload the file again.",
  details: "",
};

export function isFinished(status: UploadJobStatus) {
  return status.state === "done" || status.state === "error" || status.state === "cancelled";
}

/**
 * Follows a job until it finishes and resolves with its last status, calling `onUpdate` on every
 * change. Updates come over Server-Sent Events; without EventSource, or when the stream keeps
 * failing, the job is polled once a second instead. Rejects with an ApiError.
 */
export function followUploadJob(jobId: string, onUpdate: (status: UploadJobStatus) => void): Promise<UploadJobStatus> {
  return new Promise((resolve, reject) => {
    let finished = false;
    let source: EventSource | null = null;
    let timer: number | undefined;
    let pollFailures = 0;
    let streamErrors = 0;

    function stop() {
      finished = true;
      source?.close();
      source = null;
      window.clearTimeout(timer);
    }

    function fail(error: ApiError) {
      stop();
      reject(error);
    }

    function accept(status: UploadJobStatus) {
      if (finished) return;
      onUpdate(status);
      if (isFinished(status)) {
        stop();
        resolve(status);
      }
    }

    async function poll() {
      if (finished) return;
      try {
        accept(await getUploadJob(jobId));
        pollFailures = 0;
      } catch (rawError) {
        const error = normalizeApiError(rawError);
        pollFailures += 1;
        if (error.error_type === "NotFoundError") return fail(JOB_GONE);
        if (pollFailures >= MAX_POLL_FAILURES) return fail(error);
      }
      if (!finished) timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    }

    if (typeof EventSource === "undefined") {
      void poll();
      return;
    }

    source = new EventSource(uploadJobEventsUrl(jobId));
    source.onmessage = (event: MessageEvent<string>) => {
      streamErrors = 0;
      accept(JSON.parse(event.data) as UploadJobStatus);
    };
    source.addEventListener("not_found", () => fail(JOB_GONE));
    source.onerror = () => {
      if (finished) return;
      // The backend ends each stream after a few seconds and the browser reconnects by itself, so
      // one error is normal. CLOSED, or errors in a row, mean the stream is not coming back.
      streamErrors += 1;
      if (source?.readyState === EventSource.CLOSED || streamErrors >= MAX_STREAM_ERRORS) {
        source?.close();
        source = null;
        void poll();
      }
    };
  });
}
