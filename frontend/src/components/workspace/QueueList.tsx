import { useEffect, useState } from "react";
import { AlertCircle, Ban, Check, FileAudio2, FileVideo, Youtube } from "lucide-react";

import { Button } from "@/components/ui/button";
import { canRetry, type FileJob, type QueueItem } from "@/hooks/useQueue";
import { formatTimecode } from "@/lib/transcript";
import { cn } from "@/lib/utils";

function useSecondTicker(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/** Stopped on request, which is not a failure and is not shown as one. */
function wasCancelled(item: QueueItem) {
  return item.error?.error_type === "JobCancelled";
}

/** Whisper's progress is known: the row shows the tape being written. */
function writing(job: FileJob | undefined): job is FileJob & { progress: number; durationSeconds: number } {
  return job?.stage === "transcribing" && job.progress !== null && job.durationSeconds !== null && !job.cancelRequested;
}

/** What a running file is doing, with real numbers where the backend has them. */
function fileStatus(job: FileJob, elapsed: number) {
  if (job.cancelRequested) return "Cancelling";
  switch (job.stage) {
    case "uploading":
      return `Uploading ${formatTimecode(elapsed)}`;
    case "waiting_for_room":
      return "The queue is full; sending it when a place frees up";
    case "queued":
      if (job.queuePosition === null || job.queuePosition <= 1) return "Waiting, next in line";
      return `Waiting, ${job.queuePosition - 1} ${job.queuePosition === 2 ? "file" : "files"} ahead`;
    case "extracting":
      return "Extracting the audio";
    case "transcribing":
      if (job.durationSeconds === null || job.progress === null) return `Transcribing with Whisper ${formatTimecode(elapsed)}`;
      return "Transcribing";
    case "saving":
      return "Saving to the library";
    default:
      return "Transcribing with Whisper";
  }
}

type QueueListProps = {
  items: QueueItem[];
  /** Transcripts that were already in the library before this fetch. */
  refreshedIds: ReadonlySet<number>;
  onOpen: (id: number) => void;
  onRetry: (id: string) => void;
  onCancel: (id: string) => void;
  onEdit: (id: string) => void;
  onDismiss: (id: string) => void;
};

function ItemIcon({ item }: { item: QueueItem }) {
  if (item.status === "done") return <Check aria-label="Done" className="shrink-0 text-success" size={18} />;
  if (item.status === "error") {
    return wasCancelled(item) ? (
      <Ban aria-label="Cancelled" className="shrink-0 text-muted-foreground" size={18} />
    ) : (
      <AlertCircle aria-label="Failed" className="shrink-0 text-destructive" size={18} />
    );
  }
  const Icon = item.kind === "url" ? Youtube : /\.mp4$/i.test(item.label) ? FileVideo : FileAudio2;
  return <Icon aria-hidden className="shrink-0 text-muted-foreground" size={18} />;
}

/** The upload drawn as tape being written: the written part grows linearly with Whisper's progress. */
function Reel({ job, label }: { job: FileJob & { progress: number; durationSeconds: number }; label: string }) {
  const share = Math.min(1, Math.max(0, job.progress));
  return (
    <div
      aria-label={`Transcribing ${label}`}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={Math.floor(share * 100)}
      aria-valuetext={`${formatTimecode(job.processedSeconds)} of ${formatTimecode(job.durationSeconds)}`}
      className="relative h-[18px] min-w-[10rem] flex-1 overflow-hidden rounded-[3px] bg-foreground/10 max-sm:order-last max-sm:basis-full"
      role="progressbar"
    >
      <span
        className="absolute inset-0 opacity-90 transition-[clip-path] duration-700 ease-linear [background:repeating-linear-gradient(90deg,oklch(var(--tape))_0_2px,transparent_2px_4px)]"
        style={{ clipPath: `inset(0 ${(1 - share) * 100}% 0 0)` }}
      />
      <span
        className="absolute inset-0 transition-transform duration-700 ease-linear"
        style={{ transform: `translateX(${share * 100}%)` }}
      >
        <span className="absolute inset-y-0 -left-px w-0.5 bg-signal" />
      </span>
    </div>
  );
}

/** Everything that was submitted: running with real numbers, finished, or failed with the reason. */
export function QueueList({ items, refreshedIds, onOpen, onRetry, onCancel, onEdit, onDismiss }: QueueListProps) {
  const now = useSecondTicker(items.some((item) => item.status === "fetching"));
  if (items.length === 0) return null;

  return (
    <ul aria-label="Fetch queue" aria-live="polite" className="flex flex-wrap items-center gap-x-7 gap-y-1.5">
      {items.map((item) => {
        const failed = item.status === "error" && !wasCancelled(item);
        const job = item.job;
        const reel = item.status === "fetching" && writing(job);
        const name = item.status === "done" && item.result ? item.result.title : item.label;
        let status: string | null = null;
        if (item.status === "fetching") {
          status = job ? fileStatus(job, (now - item.startedAt) / 1000) : null;
        } else if (item.status === "done" && item.result && refreshedIds.has(item.result.id)) {
          status = "Already in your library, updated";
        } else if (item.status === "done") {
          status = "Ready";
        }

        return (
          <li
            className={cn(
              "flex min-h-10 min-w-0 flex-wrap items-center gap-x-3.5 gap-y-1",
              reel ? "flex-[1_1_34rem]" : failed ? "basis-full" : "flex-[0_1_auto]",
            )}
            key={item.id}
          >
            <ItemIcon item={item} />
            <span className={cn("min-w-0 truncate text-sm font-semibold max-sm:flex-1", reel ? "max-w-[18rem]" : "max-w-[22rem]")} title={item.label}>
              {name}
            </span>
            {status ? (
              <span className={cn("text-meta text-muted-foreground", reel ? "max-sm:hidden" : "max-sm:order-last max-sm:basis-full max-sm:pl-8")}>
                {status}
              </span>
            ) : item.status === "fetching" ? (
              <span className="text-meta text-muted-foreground max-sm:order-last max-sm:basis-full max-sm:pl-8">
                Fetching captions <span className="num text-xs">{formatTimecode((now - item.startedAt) / 1000)}</span>
              </span>
            ) : null}
            {reel && job ? (
              <>
                <Reel job={job} label={item.label} />
                <span className="num whitespace-nowrap text-[0.78rem] text-foreground">
                  {formatTimecode(job.processedSeconds)} <span className="text-faint">/ {formatTimecode(job.durationSeconds)}</span>
                </span>
              </>
            ) : null}
            {item.status === "error" && item.error ? (
              <span
                className={cn(
                  "min-w-0 text-meta max-sm:order-last max-sm:basis-full max-sm:pl-8",
                  failed ? "sm:flex-1 text-destructive" : "text-muted-foreground",
                )}
              >
                {item.error.message}
              </span>
            ) : null}

            <span className="-my-1 flex shrink-0 gap-0.5">
              {item.status === "done" && item.result ? (
                <Button onClick={() => onOpen(item.result!.id)} size="sm" variant="ghost">
                  Open
                </Button>
              ) : null}
              {item.status === "fetching" && item.kind === "file" ? (
                <Button
                  disabled={job?.cancelRequested}
                  onClick={() => onCancel(item.id)}
                  size="sm"
                  title={job?.cancelRequested ? "Whisper stops after the segment it is on" : undefined}
                  variant="ghost"
                >
                  Cancel
                </Button>
              ) : null}
              {canRetry(item) ? (
                <Button onClick={() => onRetry(item.id)} size="sm" variant="outline">
                  Retry
                </Button>
              ) : item.status === "error" && item.kind === "url" ? (
                <Button onClick={() => onEdit(item.id)} size="sm" variant="outline">
                  Edit link
                </Button>
              ) : null}
              {item.status !== "fetching" ? (
                <Button onClick={() => onDismiss(item.id)} size="sm" variant="ghost">
                  Dismiss
                </Button>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
