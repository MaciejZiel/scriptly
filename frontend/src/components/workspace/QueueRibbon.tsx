import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { QueueItem } from "@/hooks/useQueue";

function queueTone(status: QueueItem["status"]) {
  switch (status) {
    case "pending":
      return "secondary";
    case "fetching":
      return "outline";
    case "done":
      return "default";
    case "error":
      return "destructive";
  }
}

function sourceLabel(sourceType: QueueItem["source_type"]) {
  switch (sourceType) {
    case "file":
      return "Local file";
    case "url":
    default:
      return "YouTube URL";
  }
}

export function QueueRibbon({ items }: { items: QueueItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <Card className="surface-panel border-white/10">
      <CardContent className="flex flex-wrap items-center gap-3 p-4">
        <Badge variant="secondary">Queue</Badge>
        {items.map((item) => (
          <div
            className="flex min-w-[220px] flex-1 items-center justify-between rounded-full border border-white/10 bg-background/55 px-4 py-2"
            key={item.id}
          >
            <div className="min-w-0 pr-3">
              <p className="truncate text-xs text-muted-foreground">{item.label}</p>
              <p className="mt-0.5 text-[10px] uppercase tracking-[0.2em] text-muted-foreground/70">{sourceLabel(item.source_type)}</p>
            </div>
            <Badge variant={queueTone(item.status)}>{item.status}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
