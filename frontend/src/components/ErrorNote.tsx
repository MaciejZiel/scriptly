import { AlertCircle } from "lucide-react";

import { cn } from "@/lib/utils";
import type { ApiError } from "@/types";

type ErrorNoteProps = {
  error: ApiError | null;
  onDismiss?: () => void;
  className?: string;
};

export function ErrorNote({ error, onDismiss, className }: ErrorNoteProps) {
  if (!error) return null;

  return (
    <div
      className={cn("flex items-start gap-2.5 rounded border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5", className)}
      role="alert"
    >
      <AlertCircle aria-hidden className="mt-0.5 shrink-0 text-destructive" size={16} />
      <div className="min-w-0 flex-1 text-sm">
        <p>{error.message}</p>
        {error.details ? <p className="mt-1 break-words text-meta text-muted-foreground">{error.details}</p> : null}
      </div>
      {onDismiss ? (
        <button className="-my-1 shrink-0 rounded px-2 py-1 text-meta text-muted-foreground hover:text-foreground" onClick={onDismiss} type="button">
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
