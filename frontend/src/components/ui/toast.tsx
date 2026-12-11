import { createContext, ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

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

const VARIANT_ICON: Record<ToastVariant, ReactNode> = {
  success: <CheckCircle2 className="size-4 shrink-0 text-success" />,
  error: <AlertTriangle className="size-4 shrink-0 text-destructive" />,
  info: <Info className="size-4 shrink-0 text-muted-foreground" />,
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
      duration: Math.max(1500, options?.duration ?? (options?.variant === "error" ? 6000 : 3000)),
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
            <div
              aria-live="polite"
              data-stays-live=""
              className="pointer-events-none fixed inset-x-4 bottom-4 z-[200] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
            >
              {toasts.map((toast) => (
                <div
                  className="pointer-events-auto flex max-w-sm items-start gap-2.5 rounded bg-popover py-2.5 pl-3.5 pr-2 text-ui text-popover-foreground shadow-lift duration-200 ease-out animate-in fade-in-0 slide-in-from-bottom-2"
                  key={toast.id}
                  role={toast.variant === "error" ? "alert" : "status"}
                >
                  <span className="mt-0.5">{VARIANT_ICON[toast.variant]}</span>
                  <span className="min-w-0 flex-1">{toast.message}</span>
                  <button
                    aria-label="Dismiss"
                    className="-my-1 flex h-8 w-8 items-center justify-center rounded text-muted-foreground transition-colors duration-150 hover:text-foreground"
                    onClick={() => dismiss(toast.id)}
                    type="button"
                  >
                    <X size={14} />
                  </button>
                </div>
              ))}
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
