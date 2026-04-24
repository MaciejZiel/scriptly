import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ApiError } from "@/types";

type ErrorDisplayProps = {
  error: ApiError | null;
  /** Tighter layout for inline / queue rows */
  compact?: boolean;
};

export function ErrorDisplay({ error, compact = false }: ErrorDisplayProps) {
  const [expanded, setExpanded] = useState(false);
  if (!error) {
    return null;
  }

  const hasDetails = Boolean(error.details && error.details.trim().length > 0);

  return (
    <div
      className={cn(
        "flex items-start rounded border border-destructive/30 bg-destructive/5",
        compact ? "gap-2 px-2 py-1.5" : "gap-2.5 px-3 py-2.5",
      )}
      role="alert"
    >
      <AlertTriangle className={cn("mt-px shrink-0 text-destructive", compact ? "size-3.5" : "size-[14px]")} />
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium text-foreground", compact ? "text-xs leading-snug" : "text-sm")}>{error.message}</p>
        <p
          className={cn(
            "font-mono uppercase tracking-widest text-destructive",
            compact ? "mt-0.5 text-[9px]" : "mt-0.5 text-[10px]",
          )}
        >
          {error.error_type}
        </p>
        {hasDetails ? (
          <div className={cn("mt-1")}>
            <button
              aria-expanded={expanded}
              className={cn(
                "inline-flex items-center gap-1 font-mono uppercase tracking-widest text-muted-foreground/70 transition-colors hover:text-foreground",
                compact ? "text-[9px]" : "text-[10px]",
              )}
              onClick={() => setExpanded((value) => !value)}
              type="button"
            >
              {expanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
              {expanded ? "Hide details" : "Show details"}
            </button>
            {expanded ? (
              <pre
                className={cn(
                  "mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded border border-border/50 bg-background/60 p-2 font-mono text-muted-foreground",
                  compact ? "text-[10px] leading-snug" : "text-[11px] leading-relaxed",
                )}
              >
                {error.details}
              </pre>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
