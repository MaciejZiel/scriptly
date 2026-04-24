import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type DeleteHistoryDialogProps = {
  itemTitle: string;
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteHistoryDialog({
  itemTitle,
  open,
  onCancel,
  onConfirm,
}: DeleteHistoryDialogProps) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    cancelButtonRef.current?.focus();

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCancel();
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      previousFocusRef.current?.focus();
    };
  }, [onCancel, open]);

  if (!open) {
    return null;
  }

  return (
    <div
      aria-labelledby="delete-history-title"
      aria-describedby="delete-history-description"
      aria-modal="true"
      className="fixed inset-0 z-[110] flex items-center justify-center bg-background/75 px-4"
      role="dialog"
    >
      <Card className="w-full max-w-md border-destructive/20 bg-background shadow-2xl">
        <CardHeader className="space-y-2">
          <CardTitle className="text-base" id="delete-history-title">Delete transcript?</CardTitle>
          <CardDescription className="leading-6 text-muted-foreground" id="delete-history-description">
            This will remove <span className="font-medium text-foreground">{itemTitle}</span> from your local history.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-end gap-2">
          <Button onClick={onCancel} ref={cancelButtonRef} variant="outline">
            Cancel
          </Button>
          <Button onClick={onConfirm} variant="destructive">
            Delete
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
