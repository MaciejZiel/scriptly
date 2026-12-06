import { ReactNode, useRef } from "react";
import { createPortal } from "react-dom";

import { useModalLayer } from "@/lib/useModalLayer";
import { cn } from "@/lib/utils";

type SheetProps = {
  open: boolean;
  onClose: () => void;
  label: string;
  side: "left" | "bottom";
  className?: string;
  children: ReactNode;
};

/** Small-screen drawer: modal (focus stays inside), Escape or a tap outside closes it. */
export function Sheet({ open, onClose, label, side, className, children }: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useModalLayer(panelRef, open, onClose);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div aria-hidden className="absolute inset-0 bg-black/40 animate-in fade-in-0" onClick={onClose} />
      <div
        aria-label={label}
        aria-modal="true"
        className={cn(
          "absolute flex flex-col overflow-hidden shadow-xl focus:outline-none",
          side === "left" && "inset-y-0 left-0 w-[min(88vw,320px)] animate-in slide-in-from-left",
          side === "bottom" && "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-lg bg-background animate-in slide-in-from-bottom",
          className,
        )}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
