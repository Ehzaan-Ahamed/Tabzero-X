import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, AlertTriangle } from 'lucide-react';

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-lg transition-all duration-150 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap';
  const variants = {
    primary: 'accent-button',
    secondary: 'bg-elevated text-ink-primary border border-line-strong hover:bg-hoverwash',
    outline: 'bg-transparent text-ink-primary border border-line-strong hover:bg-hoverwash',
    ghost: 'bg-transparent text-ink-secondary hover:bg-hoverwash hover:text-ink-primary border border-transparent',
    danger: 'bg-signal-errTint text-signal-err border border-signal-err/30 hover:bg-signal-err hover:text-white',
  };
  const sizes = {
    xs: 'text-[11px] px-2.5 py-1 h-7',
    sm: 'text-xs px-3 py-1.5 h-8',
    md: 'text-sm px-3.5 py-1.5 h-9',
    lg: 'text-sm px-5 py-2.5 h-10',
  };
  return (
    <button className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Badge({
  tone = 'muted',
  className = '',
  children,
}: {
  tone?: 'cobalt' | 'ok' | 'warn' | 'err' | 'muted' | 'outline';
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    cobalt: 'bg-cobalt-tint text-cobalt border-cobalt/20',
    ok: 'bg-signal-okTint text-signal-ok border-signal-ok/20',
    warn: 'bg-signal-warnTint text-signal-warn border-signal-warn/20',
    err: 'bg-signal-errTint text-signal-err border-signal-err/20',
    muted: 'bg-recessed text-ink-secondary border-line-subtle',
    outline: 'bg-transparent text-ink-primary border-line-strong',
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium font-mono uppercase tracking-wider rounded-md border ${tones[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function Input({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-9 w-full rounded-lg border border-line-strong bg-elevated px-3 text-sm text-ink-primary placeholder:text-ink-muted focus:border-cobalt focus:outline-none transition-colors ${className}`}
      {...props}
    />
  );
}

export function Textarea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-lg border border-line-strong bg-elevated px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted focus:border-cobalt focus:outline-none transition-colors ${className}`}
      {...props}
    />
  );
}

export function Select({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`h-9 rounded-lg border border-line-strong bg-elevated px-2.5 text-sm font-medium text-ink-primary focus:border-cobalt focus:outline-none ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  width = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  width?: string;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.2, ease: [0.25, 1, 0.5, 1] }}
            className={`w-full ${width} surface-card rounded-xl overflow-hidden max-h-[90vh] flex flex-col`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between px-5 py-4 border-b border-line-subtle bg-elevated">
              <div>
                <h2 className="text-base font-display font-semibold text-ink-primary">{title}</h2>
                {description && <p className="text-xs text-ink-muted mt-0.5">{description}</p>}
              </div>
              <button
                aria-label="Close dialog"
                onClick={onClose}
                className="text-ink-muted hover:text-ink-primary p-1.5 rounded-lg hover:bg-hoverwash transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = true,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onClose={onCancel} title={title} width="max-w-md">
      <div className="flex items-start gap-3">
        {danger && (
          <div className="p-2 rounded-lg bg-signal-errTint text-signal-err shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
        )}
        <p className="text-sm text-ink-secondary leading-relaxed">{message}</p>
      </div>
      <div className="flex justify-end gap-2 mt-5">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-14 px-6 rounded-xl surface-card">
      <div className="h-11 w-11 rounded-lg bg-cobalt-tint text-cobalt flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-lg font-display font-semibold text-ink-primary">{title}</h3>
      <p className="text-xs text-ink-secondary max-w-md mt-1.5 leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-medium bg-recessed text-ink-secondary border border-line-subtle rounded">
      {children}
    </kbd>
  );
}
