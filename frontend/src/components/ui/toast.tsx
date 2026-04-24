import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

import { cn } from "@/lib/utils";

type ToastVariant = "success" | "error" | "info";

type Toast = {
  id: number;
  message: string;
  variant: ToastVariant;
  duration: number;
};

type ToastContextValue = {
  show: (message: string, options?: { variant?: ToastVariant; duration?: number }) => void;
  success: (message: string, duration?: number) => void;
  error: (message: string, duration?: number) => void;
  info: (message: string, duration?: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<ToastVariant, { ring: string; text: string; icon: ReactNode }> = {
  success: {
    ring: "ring-emerald-500/30",
    text: "text-emerald-700 dark:text-emerald-400",
    icon: <CheckCircle2 className="size-4 shrink-0" />,
  },
  error: {
    ring: "ring-destructive/30",
    text: "text-destructive",
    icon: <AlertTriangle className="size-4 shrink-0" />,
  },
  info: {
    ring: "ring-border",
    text: "text-foreground",
    icon: <Info className="size-4 shrink-0" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const show = useCallback<ToastContextValue["show"]>((message, options) => {
    if (!message) return;
    const id = ++idRef.current;
    const toast: Toast = {
      id,
      message,
      variant: options?.variant ?? "info",
      duration: Math.max(1200, options?.duration ?? 2400),
    };
    setToasts((current) => [...current, toast]);
    window.setTimeout(() => dismiss(id), toast.duration);
  }, [dismiss]);

  const value = useMemo<ToastContextValue>(
    () => ({
      show,
      success: (message, duration) => show(message, { variant: "success", duration }),
      error: (message, duration) => show(message, { variant: "error", duration }),
      info: (message, duration) => show(message, { variant: "info", duration }),
    }),
    [show],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {typeof document !== "undefined"
        ? createPortal(
            <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-[200] flex flex-col items-end gap-2">
              {toasts.map((toast) => {
                const styles = VARIANT_STYLES[toast.variant];
                return (
                  <div
                    className={cn(
                      "pointer-events-auto flex items-center gap-2 rounded-md border border-border/60 bg-card px-3 py-2 text-xs shadow-lg ring-1",
                      styles.ring,
                      styles.text,
                    )}
                    key={toast.id}
                    role="status"
                  >
                    {styles.icon}
                    <span className="max-w-[280px] truncate">{toast.message}</span>
                    <button
                      aria-label="Dismiss"
                      className="ml-1 text-muted-foreground/60 transition-colors hover:text-foreground"
                      onClick={() => dismiss(toast.id)}
                      type="button"
                    >
                      <X size={12} />
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    // Fallback so components don't crash if a toast is fired before the provider mounts.
    return {
      show: () => undefined,
      success: () => undefined,
      error: () => undefined,
      info: () => undefined,
    };
  }
  return context;
}

export default ToastProvider;
