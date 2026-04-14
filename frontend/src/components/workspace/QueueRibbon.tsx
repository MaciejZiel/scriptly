import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { QueueItem } from "@/hooks/useQueue";

function StatusDot({ status }: { status: QueueItem["status"] }) {
  return (
    <span
      className={cn(
        "inline-block h-1.5 w-1.5 shrink-0 rounded-full",
        status === "pending" && "bg-muted-foreground",
        status === "fetching" && "animate-pulse bg-primary",
        status === "done" && "bg-green-500",
        status === "error" && "bg-destructive",
      )}
    />
  );
}

export function QueueRibbon({ items }: { items: QueueItem[] }) {
  if (items.length === 0) return null;

  const activeCount = items.filter((i) => i.status === "pending" || i.status === "fetching").length;
  const errorCount = items.filter((i) => i.status === "error").length;

  return (
    <div className="flex items-center gap-3 border-t border-border bg-card/40 px-3 py-1.5">
      <span className="section-label shrink-0">Queue</span>

      <div className="flex min-w-0 flex-1 flex-wrap gap-x-3 gap-y-1">
        {items.map((item) => (
          <div className="flex items-center gap-1.5 min-w-0" key={item.id}>
            <StatusDot status={item.status} />
            <span className="max-w-[180px] truncate text-xs">{item.label}</span>
            {item.error && (
              <span className="truncate text-[10px] text-destructive">{item.error.message}</span>
            )}
          </div>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {errorCount > 0 && (
          <Badge variant="destructive">{errorCount} error{errorCount !== 1 ? "s" : ""}</Badge>
        )}
        <span className="font-mono text-[10px] text-muted-foreground">{activeCount} active</span>
      </div>
    </div>
  );
}
