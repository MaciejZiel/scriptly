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
      className={cn("flex items-start gap-2.5 rounded bg-destructive/10 px-3.5 py-3", className)}
      role="alert"
    >
      <AlertCircle aria-hidden className="mt-0.5 shrink-0 text-destructive" size={16} />
      <div className="min-w-0 flex-1 text-ui">
        <p>{error.message}</p>
        {error.details ? <p className="mt-1 break-words text-meta text-muted-foreground">{error.details}</p> : null}
      </div>
      {onDismiss ? (
        <button className="-my-1.5 h-8 shrink-0 rounded px-2.5 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground" onClick={onDismiss} type="button">
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
