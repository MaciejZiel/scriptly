import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

type DeleteDialogProps = {
  title: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteDialog({ title, onCancel, onConfirm }: DeleteDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const open = title !== null;

  // Parents pass inline callbacks; keep the latest one without re-running the focus effect.
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-black/40" onClick={onCancel} />
      <div
        aria-describedby="delete-dialog-text"
        aria-labelledby="delete-dialog-title"
        aria-modal="true"
        className="relative w-full max-w-md rounded-lg bg-popover p-5 text-popover-foreground shadow-xl"
        role="alertdialog"
      >
        <h2 className="text-lg font-semibold" id="delete-dialog-title">
          Delete this transcript?
        </h2>
        <p className="mt-2 text-sm text-muted-foreground" id="delete-dialog-text">
          “{title}” and its notes and summary will be removed from this computer. This can't be undone.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={onCancel} ref={cancelRef} variant="outline">
            Keep it
          </Button>
          <Button onClick={onConfirm} variant="destructive">
            Delete
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
