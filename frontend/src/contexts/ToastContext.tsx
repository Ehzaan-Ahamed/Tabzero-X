import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react';

type ToastKind = 'ok' | 'warn' | 'err' | 'info';

interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  push: (message: string, kind?: ToastKind, action?: { label: string; onClick: () => void }) => void;
}

const ToastContext = createContext<ToastContextValue>({ push: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: string) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (message: string, kind: ToastKind = 'info', action?: { label: string; onClick: () => void }) => {
      const id = `${Date.now()}-${Math.random()}`;
      setItems((prev) => [
        ...prev.slice(-4),
        { id, kind, message, actionLabel: action?.label, onAction: action?.onClick },
      ]);
      window.setTimeout(() => remove(id), action ? 6500 : 4000);
    },
    [remove]
  );

  const iconMap = {
    ok: <CheckCircle2 className="h-4 w-4 text-signal-ok shrink-0" />,
    warn: <AlertTriangle className="h-4 w-4 text-signal-warn shrink-0" />,
    err: <XCircle className="h-4 w-4 text-signal-err shrink-0" />,
    info: <Info className="h-4 w-4 text-cobalt shrink-0" />,
  };

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-2.5 bg-surface border border-line-strong rounded-md px-3.5 py-2.5 shadow-lg text-sm text-ink-primary"
          >
            <div className="mt-0.5">{iconMap[t.kind]}</div>
            <div className="flex-1 leading-snug">{t.message}</div>
            {t.actionLabel && t.onAction && (
              <button
                onClick={() => {
                  t.onAction?.();
                  remove(t.id);
                }}
                className="text-xs font-medium text-cobalt hover:underline shrink-0"
              >
                {t.actionLabel}
              </button>
            )}
            <button
              aria-label="Dismiss notification"
              onClick={() => remove(t.id)}
              className="text-ink-muted hover:text-ink-primary shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
