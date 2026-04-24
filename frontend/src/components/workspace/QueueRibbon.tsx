import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { QueueItem } from "@/hooks/useQueue";

function StatusDot({ status }: { status: QueueItem["status"] }) {
  return (
    <div className="flex h-1.5 w-1.5 shrink-0 items-center justify-center">
      <span
        className={cn(
          "h-full w-full rounded-full",
          status === "pending" && "bg-muted-foreground/30",
          status === "fetching" && "animate-pulse bg-primary",
          status === "done" && "bg-emerald-500/50",
          status === "error" && "bg-destructive/50",
        )}
      />
    </div>
  );
}

type QueueRibbonProps = {
  items: QueueItem[];
  onClearDone?: () => void;
};

export function QueueRibbon({ items, onClearDone }: QueueRibbonProps) {
  if (items.length === 0) return null;

  const activeCount = items.filter((i) => i.status === "pending" || i.status === "fetching").length;
  const errorCount = items.filter((i) => i.status === "error").length;
  const doneCount = items.filter((i) => i.status === "done").length;

  return (
    <div className="flex items-center gap-4 border-t border-border/30 bg-muted/5 px-3 py-1">
      <div className="flex items-center gap-1.5 shrink-0">
        <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-muted-foreground/40">Queue</span>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto no-scrollbar">
        {items.map((item) => (
          <div className="flex items-center gap-1.5 shrink-0" key={item.id}>
            <StatusDot status={item.status} />
            <span
              className={cn(
                "max-w-[120px] truncate text-[10px] font-medium transition-colors",
                item.status === "error" ? "text-destructive/60" : "text-muted-foreground/70",
              )}
              title={item.label}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-3 border-l border-border/30 pl-3">
        {errorCount > 0 && (
          <span className="text-[9px] font-bold uppercase text-destructive/60 tracking-tighter">
            {errorCount} ERRORS
          </span>
        )}
        <div className="flex items-baseline gap-1">
          <span className="font-mono text-[10px] font-bold text-muted-foreground/50">{activeCount}</span>
          <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/30">Active</span>
        </div>
        {doneCount > 0 && onClearDone ? (
          <Button
            className="h-5 px-2 text-[9px] font-bold uppercase tracking-widest"
            onClick={onClearDone}
            size="sm"
            type="button"
            variant="ghost"
          >
            Clear {doneCount} done
          </Button>
        ) : null}
      </div>
    </div>
  );
}
