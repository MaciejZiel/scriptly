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
            <span className="truncate pr-3 text-xs text-muted-foreground">{item.url}</span>
            <Badge variant={queueTone(item.status)}>{item.status}</Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
