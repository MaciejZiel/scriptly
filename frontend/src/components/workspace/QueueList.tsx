import { useEffect, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { canRetry, type QueueItem } from "@/hooks/useQueue";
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

type QueueListProps = {
  items: QueueItem[];
  /** Transcripts that were already in the library before this fetch. */
  refreshedIds: ReadonlySet<number>;
  onOpen: (id: number) => void;
  onRetry: (id: string) => void;
  onEdit: (id: string) => void;
  onDismiss: (id: string) => void;
};

/** Everything that was submitted: running with elapsed time, finished, or failed with the reason. */
export function QueueList({ items, refreshedIds, onOpen, onRetry, onEdit, onDismiss }: QueueListProps) {
  const now = useSecondTicker(items.some((item) => item.status === "fetching"));
  if (items.length === 0) return null;

  return (
    <ul aria-label="Fetch queue" aria-live="polite" className="divide-y rounded border">
      {items.map((item) => (
        <li
          className={cn("flex flex-wrap items-start gap-x-3 gap-y-1 px-3 py-2.5", item.status === "error" && "bg-destructive/[0.04]")}
          key={item.id}
        >
          <span className="mt-0.5 shrink-0">
            {item.status === "fetching" ? (
              <Loader2 aria-label="Fetching" className="animate-spin text-muted-foreground" size={16} />
            ) : item.status === "done" ? (
              <Check aria-label="Done" className="text-success" size={16} />
            ) : (
              <AlertCircle aria-label="Failed" className="text-destructive" size={16} />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm" title={item.label}>
              {item.status === "done" && item.result ? item.result.title : item.label}
            </p>
            {item.status === "fetching" ? (
              <p className="text-meta text-muted-foreground">
                {item.kind === "file" ? "Transcribing with Whisper" : "Fetching captions"}{" "}
                <span className="font-mono tabular-nums">{formatTimecode((now - item.startedAt) / 1000)}</span>
              </p>
            ) : null}
            {item.status === "error" && item.error ? (
              <p className="text-meta text-destructive">{item.error.message}</p>
            ) : null}
            {item.status === "done" && item.result && refreshedIds.has(item.result.id) ? (
              <p className="text-meta text-muted-foreground">Already in your library, updated</p>
            ) : null}
          </div>

          <div className="-my-1 ml-auto flex shrink-0 gap-1 max-sm:basis-full max-sm:justify-end">
            {item.status === "done" && item.result ? (
              <Button onClick={() => onOpen(item.result!.id)} size="sm" variant="ghost">
                Open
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
          </div>
        </li>
      ))}
    </ul>
  );
}
