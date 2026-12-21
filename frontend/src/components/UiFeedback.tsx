import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Info,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';

export type FeedbackTone = 'primary' | 'success' | 'warning' | 'danger';
export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ConfirmDetailRow {
  label: string;
  value: string;
  mono?: boolean;
  highlight?: boolean;
}

export interface ConfirmDialogOptions {
  title: string;
  description: string;
  tone?: FeedbackTone;
  confirmLabel?: string;
  cancelLabel?: string;
  details?: ConfirmDetailRow[];
  footnote?: string;
}

export interface ToastInput {
  tone?: ToastTone;
  title: string;
  description?: string;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'tone' | 'title'>> {
  id: number;
  description?: string;
}

interface ActiveConfirm extends ConfirmDialogOptions {
  resolve: (accepted: boolean) => void;
}

interface UiFeedbackContextValue {
  confirm: (options: ConfirmDialogOptions) => Promise<boolean>;
  toast: {
    show: (input: ToastInput) => void;
    success: (title: string, description?: string) => void;
    error: (title: string, description?: string) => void;
    warning: (title: string, description?: string) => void;
    info: (title: string, description?: string) => void;
  };
}

const UiFeedbackContext = createContext<UiFeedbackContextValue | null>(null);

const MODAL_THEME: Record<
  FeedbackTone,
  {
    icon: typeof CreditCard;
    iconBox: string;
    confirmBtn: string;
    accentBar: string;
  }
> = {
  primary: {
    icon: CreditCard,
    iconBox: 'bg-blue-50 text-[var(--color-primary)] ring-1 ring-blue-200',
    confirmBtn: 'bg-[var(--color-primary)] text-white hover:bg-blue-900',
    accentBar: 'bg-[var(--color-primary)]',
  },
  success: {
    icon: CheckCircle2,
    iconBox: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
    confirmBtn: 'bg-emerald-700 text-white hover:bg-emerald-800',
    accentBar: 'bg-emerald-600',
  },
  warning: {
    icon: AlertTriangle,
    iconBox: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
    confirmBtn: 'bg-amber-700 text-white hover:bg-amber-800',
    accentBar: 'bg-amber-600',
  },
  danger: {
    icon: ShieldAlert,
    iconBox: 'bg-red-50 text-red-700 ring-1 ring-red-200',
    confirmBtn: 'bg-red-600 text-white hover:bg-red-700',
    accentBar: 'bg-red-600',
  },
};

const TOAST_THEME: Record<
  ToastTone,
  {
    icon: typeof CheckCircle2;
    border: string;
    iconColor: string;
    badgeBg: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    border: 'border-emerald-200 border-l-4 border-l-emerald-600',
    iconColor: 'text-emerald-700',
    badgeBg: 'bg-emerald-50',
  },
  error: {
    icon: XCircle,
    border: 'border-red-200 border-l-4 border-l-red-600',
    iconColor: 'text-red-700',
    badgeBg: 'bg-red-50',
  },
  warning: {
    icon: AlertTriangle,
    border: 'border-amber-200 border-l-4 border-l-amber-500',
    iconColor: 'text-amber-700',
    badgeBg: 'bg-amber-50',
  },
  info: {
    icon: Info,
    border: 'border-blue-200 border-l-4 border-l-[var(--color-primary)]',
    iconColor: 'text-[var(--color-primary)]',
    badgeBg: 'bg-blue-50',
  },
};

export function UiFeedbackProvider({ children }: { children: ReactNode }) {
  const [dialogQueue, setDialogQueue] = useState<ActiveConfirm[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());
  const activeDialogRef = useRef<ActiveConfirm | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const modalBoxRef = useRef<HTMLDivElement | null>(null);
  const confirmBtnRef = useRef<HTMLButtonElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeDialog = dialogQueue[0] ?? null;
  activeDialogRef.current = activeDialog;

  const closeDialog = useCallback((accepted: boolean) => {
    const current = activeDialogRef.current;
    if (!current) return;
    activeDialogRef.current = null;
    setDialogQueue((prev) => prev.slice(1));
    current.resolve(accepted);
  }, []);

  const confirm = useCallback((options: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      setDialogQueue((prev) => [...prev, { ...options, resolve }]);
    });
  }, []);

  const dismissToast = useCallback((id: number) => {
    const t = toastTimersRef.current.get(id);
    if (t !== undefined) {
      window.clearTimeout(t);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    ({ tone = 'info', title, description, durationMs = 4200 }: ToastInput) => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, tone, title, description }]);
      if (durationMs > 0) {
        const timer = window.setTimeout(() => {
          toastTimersRef.current.delete(id);
          setToasts((prev) => prev.filter((item) => item.id !== id));
        }, durationMs);
        toastTimersRef.current.set(id, timer);
      }
    },
    [],
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!activeDialog) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTarget =
      activeDialog.tone === 'danger' ? cancelBtnRef.current : confirmBtnRef.current;
    focusTarget?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog(false);
        return;
      }
      if (event.key === 'Tab' && modalBoxRef.current) {
        const focusables = modalBoxRef.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [activeDialog, closeDialog]);

  const contextValue = useMemo<UiFeedbackContextValue>(
    () => ({
      confirm,
      toast: {
        show: showToast,
        success: (title, description) => showToast({ tone: 'success', title, description }),
        error: (title, description) =>
          showToast({ tone: 'error', title, description, durationMs: 5600 }),
        warning: (title, description) =>
          showToast({ tone: 'warning', title, description, durationMs: 5000 }),
        info: (title, description) => showToast({ tone: 'info', title, description }),
      },
    }),
    [confirm, showToast],
  );

  const modalTone: FeedbackTone = activeDialog?.tone ?? 'primary';
  const modalTheme = MODAL_THEME[modalTone];
  const ModalIcon = modalTheme.icon;

  return (
    <UiFeedbackContext.Provider value={contextValue}>
      {children}

      {/* On-Screen Toast Notification Viewport */}
      <div
        aria-label="Thông báo hệ thống"
        className="pointer-events-none fixed top-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const theme = TOAST_THEME[item.tone];
          const Icon = theme.icon;
          return (
            <div
              key={item.id}
              role={item.tone === 'error' ? 'alert' : 'status'}
              aria-atomic="true"
              className={`animate-rp-toast pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg ${theme.border}`}
            >
              <span className={`mt-0.5 rounded-lg p-1.5 ${theme.badgeBg} ${theme.iconColor}`}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 sm:text-sm">{item.title}</p>
                {item.description && (
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-600">
                    {item.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(item.id)}
                className="cursor-pointer rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {/* On-Screen Accessible Confirmation Dialog */}
      {activeDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="rp-confirm-title"
          aria-describedby="rp-confirm-desc"
        >
          <div
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] transition-opacity"
            onClick={() => closeDialog(false)}
            aria-hidden="true"
          />

          <div
            ref={modalBoxRef}
            className="animate-rp-modal relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className={`h-1.5 w-full ${modalTheme.accentBar}`} aria-hidden="true" />

            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3.5">
                  <span
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${modalTheme.iconBox}`}
                  >
                    <ModalIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="rp-confirm-title"
                      className="text-base font-bold tracking-tight text-slate-900"
                    >
                      {activeDialog.title}
                    </h2>
                    <p
                      id="rp-confirm-desc"
                      className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-sm"
                    >
                      {activeDialog.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  aria-label="Đóng hộp thoại"
                  onClick={() => closeDialog(false)}
                  className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {activeDialog.details && activeDialog.details.length > 0 && (
                <dl className="mt-4 divide-y divide-slate-200/80 rounded-xl border border-slate-200/90 bg-slate-50/90 px-4 py-1 text-xs sm:text-sm">
                  {activeDialog.details.map((row) => (
                    <div
                      key={row.label}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <dt className="text-slate-600">{row.label}</dt>
                      <dd
                        className={`font-semibold ${
                          row.mono ? 'font-mono-num' : ''
                        } ${
                          row.highlight
                            ? 'text-base font-extrabold text-[var(--color-primary)]'
                            : 'text-slate-900'
                        }`}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {activeDialog.footnote && (
                <p className="mt-3 rounded-lg bg-slate-100/80 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  {activeDialog.footnote}
                </p>
              )}

              <div className="mt-5 flex flex-wrap-reverse items-center justify-end gap-2.5">
                <button
                  ref={cancelBtnRef}
                  type="button"
                  onClick={() => closeDialog(false)}
                  className="inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:text-sm"
                >
                  {activeDialog.cancelLabel ?? 'Hủy bỏ'}
                </button>
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => closeDialog(true)}
                  className={`inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl px-4 py-2 text-xs font-semibold shadow-xs transition-colors sm:text-sm ${modalTheme.confirmBtn}`}
                >
                  {activeDialog.confirmLabel ?? 'Xác nhận'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </UiFeedbackContext.Provider>
  );
}

export function useUiFeedback(): UiFeedbackContextValue {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    throw new Error('useUiFeedback must be used within UiFeedbackProvider');
  }
  return ctx;
}
