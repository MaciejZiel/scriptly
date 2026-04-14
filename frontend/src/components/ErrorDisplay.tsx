import { AlertTriangle } from "lucide-react";

import type { ApiError } from "@/types";

export function ErrorDisplay({ error }: { error: ApiError | null }) {
  if (!error) {
    return null;
  }

  return (
    <div className="flex items-start gap-2.5 rounded border border-destructive/30 bg-destructive/5 px-3 py-2.5">
      <AlertTriangle className="mt-px shrink-0 text-destructive" size={14} />
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground">{error.message}</p>
        <p className="mt-0.5 font-mono text-[10px] uppercase tracking-widest text-destructive">{error.error_type}</p>
        {error.details ? <p className="mt-1 text-xs text-muted-foreground">{error.details}</p> : null}
      </div>
    </div>
  );
}
