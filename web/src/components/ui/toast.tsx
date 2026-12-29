
import { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Info } from "lucide-react";

interface Toast {
  id: string;
  message: string;
  type: "info" | "warning" | "error" | "success";
  action?: ToastAction;
}

// An action a toast offers, such as Undo; taking it dismisses the toast.
export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastContextType {
  showToast: (message: string, type?: Toast["type"], action?: ToastAction) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within ToastProvider");
  }
  return context;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: Toast["type"] = "info", action?: ToastAction) => {
    const id = Math.random().toString(36).substring(7);
    setToasts((prev) => [...prev, { id, message, type, action }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 6000 : 4000);
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // One calm surface for every toast; the kind shows in its icon's colour,
  // never as a coloured slab (DESIGN §2: status is functional, not brand).
  const iconTone = (type: Toast["type"]) =>
    type === "error" ? "text-destructive" : type === "warning" ? "text-[var(--chart-4)]" : type === "success" ? "text-[var(--chart-2)]" : "text-muted-foreground";

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Over an open sheet, whose own writes toast too, and live, so the
          sheet doesn't hide it from a screen reader. */}
      <div
        data-toasts=""
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 md:inset-x-auto md:right-4 md:bottom-4 md:items-end"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
              transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              role="status"
              className="pointer-events-auto flex max-w-[min(28rem,100%)] items-center gap-2.5 rounded-lg border border-border bg-popover py-2 pl-3 pr-1.5 text-[13px] text-foreground shadow-lg"
            >
              <Info className={`h-4 w-4 shrink-0 ${iconTone(toast.type)}`} aria-hidden />
              <p className="min-w-0 flex-1">{toast.message}</p>
              {toast.action && (
                <button
                  onClick={() => {
                    toast.action?.onClick();
                    removeToast(toast.id);
                  }}
                  className="shrink-0 rounded-md px-2 py-1 font-medium text-primary hover:bg-muted"
                >
                  {toast.action.label}
                </button>
              )}
              <button
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
