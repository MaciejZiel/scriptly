import { useRef } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";
import { useModalLayer } from "@/lib/useModalLayer";

type DeleteDialogProps = {
  title: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteDialog({ title, onCancel, onConfirm }: DeleteDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const open = title !== null;
  useModalLayer(dialogRef, open, onCancel);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div aria-hidden className="absolute inset-0 bg-[var(--overlay)] duration-200 ease-out animate-in fade-in-0" onClick={onCancel} />
      <div
        aria-describedby="delete-dialog-text"
        aria-labelledby="delete-dialog-title"
        aria-modal="true"
        className="relative w-full max-w-md rounded-lg bg-popover p-6 text-popover-foreground shadow-lift duration-200 ease-out animate-in fade-in-0 zoom-in-95"
        ref={dialogRef}
        role="alertdialog"
      >
        <h2 className="condensed text-title font-bold" id="delete-dialog-title">
          Delete this transcript?
        </h2>
        <p className="mt-2 text-ui text-muted-foreground" id="delete-dialog-text">
          “{title}” and its notes and summary will be removed from this computer. This can't be undone.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <Button onClick={onCancel} variant="outline">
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
