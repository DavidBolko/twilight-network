import {
  createContext,
  useState,
  useCallback,
  useRef,
  useMemo,
  useEffect,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, MessageCircle, X } from "lucide-react";
import { getFromCdn } from "../utils";

export type ToastVariant = "success" | "error" | "info" | "message";

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastOptions = {
  description?: string;
  duration?: number;
  avatar?: string | null;
  onClick?: () => void;
  action?: ToastAction;
};

type ToastItem = {
  id: number;
  variant?: ToastVariant;
  title?: string;
  description?: string;
  avatar?: string | null;
  onClick?: () => void;
  action?: ToastAction;
  custom?: ReactNode;
  duration: number;
  leaving: boolean;
};

export type ToastContextType = {
  addToast: (component: ReactNode, duration?: number) => number;
  dismiss: (id: number) => void;
  success: (title: string, options?: ToastOptions) => number;
  error: (title: string, options?: ToastOptions) => number;
  info: (title: string, options?: ToastOptions) => number;
  message: (title: string, options?: ToastOptions) => number;
};

const MAX_TOASTS = 4;
const EXIT_MS = 180;
const DEFAULT_DURATIONS: Record<ToastVariant, number> = {
  success: 3500,
  error: 5000,
  info: 4000,
  message: 4500,
};

// eslint-disable-next-line react-refresh/only-export-components
export const ToastContext = createContext<ToastContextType | null>(null);

function ToastCard({
  item,
  onDismiss,
  onPause,
  onResume,
}: {
  item: ToastItem;
  onDismiss: (id: number) => void;
  onPause: (id: number) => void;
  onResume: (id: number) => void;
}) {
  const isError = item.variant === "error";

  const handleCardClick = () => {
    if (!item.onClick) return;
    item.onClick();
    onDismiss(item.id);
  };

  if (item.custom !== undefined) {
    return (
      <div
        className={`toast-item ${item.leaving ? "toast-item--leaving" : ""}`.trim()}
        role="status"
        onMouseEnter={() => onPause(item.id)}
        onMouseLeave={() => onResume(item.id)}
        onFocus={() => onPause(item.id)}
        onBlur={() => onResume(item.id)}
      >
        <div className="toast-custom">
          {item.custom}
          <button
            type="button"
            className="toast-card__close toast-custom__close"
            onClick={() => onDismiss(item.id)}
            aria-label="Dismiss notification"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  const variant = item.variant ?? "info";
  const Icon =
    variant === "success"
      ? CheckCircle2
      : variant === "error"
        ? AlertCircle
        : variant === "message"
          ? MessageCircle
          : Info;

  return (
    <div
      className={`toast-item ${item.leaving ? "toast-item--leaving" : ""}`.trim()}
      role={isError ? "alert" : "status"}
      onMouseEnter={() => onPause(item.id)}
      onMouseLeave={() => onResume(item.id)}
      onFocus={() => onPause(item.id)}
      onBlur={() => onResume(item.id)}
    >
      <div
        className={`toast-card toast-card--${variant} ${item.onClick ? "toast-card--clickable" : ""}`.trim()}
      >
        {item.onClick ? (
          <button type="button" className="toast-card__hit" onClick={handleCardClick}>
            {item.avatar !== undefined ? (
              <img
                src={getFromCdn(item.avatar)}
                alt=""
                className="avatar avatar--sm shrink-0"
              />
            ) : (
              <span className="toast-card__icon" aria-hidden="true">
                <Icon size={17} strokeWidth={2} />
              </span>
            )}
            <div className="toast-card__body">
              <p className="toast-card__title">{item.title}</p>
              {item.description && <p className="toast-card__desc">{item.description}</p>}
            </div>
          </button>
        ) : (
          <div className="toast-card__content">
            {item.avatar !== undefined ? (
              <img
                src={getFromCdn(item.avatar)}
                alt=""
                className="avatar avatar--sm shrink-0"
              />
            ) : (
              <span className="toast-card__icon" aria-hidden="true">
                <Icon size={17} strokeWidth={2} />
              </span>
            )}
            <div className="toast-card__body">
              <p className="toast-card__title">{item.title}</p>
              {item.description && <p className="toast-card__desc">{item.description}</p>}
              {item.action && (
                <button
                  type="button"
                  className="toast-card__action"
                  onClick={() => {
                    item.action?.onClick();
                    onDismiss(item.id);
                  }}
                >
                  {item.action.label}
                </button>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          className="toast-card__close"
          onClick={() => onDismiss(item.id)}
          aria-label="Dismiss notification"
        >
          <X size={14} aria-hidden="true" />
        </button>

        {item.duration > 0 && (
          <span
            className="toast-card__bar"
            style={{ animationDuration: `${item.duration}ms` }}
            aria-hidden="true"
          />
        )}
      </div>
    </div>
  );
}

type TimerMeta = {
  timer: ReturnType<typeof setTimeout> | null;
  remaining: number;
  startedAt: number;
  paused: boolean;
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const timersRef = useRef<Map<number, TimerMeta>>(new Map());
  const exitTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const removeNow = useCallback((id: number) => {
    const meta = timersRef.current.get(id);
    if (meta?.timer) clearTimeout(meta.timer);
    timersRef.current.delete(id);

    const exitTimer = exitTimersRef.current.get(id);
    if (exitTimer) clearTimeout(exitTimer);
    exitTimersRef.current.delete(id);

    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      const meta = timersRef.current.get(id);
      if (meta?.timer) {
        clearTimeout(meta.timer);
        meta.timer = null;
      }
      if (exitTimersRef.current.has(id)) return;

      setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
      const exitTimer = setTimeout(() => removeNow(id), EXIT_MS);
      exitTimersRef.current.set(id, exitTimer);
    },
    [removeNow],
  );

  const scheduleAutoDismiss = useCallback(
    (id: number, duration: number) => {
      if (duration <= 0) return;
      const timer = setTimeout(() => dismiss(id), duration);
      timersRef.current.set(id, {
        timer,
        remaining: duration,
        startedAt: Date.now(),
        paused: false,
      });
    },
    [dismiss],
  );

  const pause = useCallback((id: number) => {
    const meta = timersRef.current.get(id);
    if (!meta || meta.paused || !meta.timer) return;
    clearTimeout(meta.timer);
    meta.timer = null;
    meta.remaining = Math.max(0, meta.remaining - (Date.now() - meta.startedAt));
    meta.paused = true;
  }, []);

  const resume = useCallback(
    (id: number) => {
      const meta = timersRef.current.get(id);
      if (!meta || !meta.paused || exitTimersRef.current.has(id)) return;
      meta.paused = false;
      meta.startedAt = Date.now();
      meta.timer = setTimeout(() => dismiss(id), Math.max(200, meta.remaining));
    },
    [dismiss],
  );

  const pushToast = useCallback(
    (item: Omit<ToastItem, "id" | "leaving">) => {
      const id = idRef.current++;
      setToasts((prev) => {
        const next = [...prev, { ...item, id, leaving: false }];
        if (next.length > MAX_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_TOASTS);
          for (const old of evicted) {
            const meta = timersRef.current.get(old.id);
            if (meta?.timer) clearTimeout(meta.timer);
            timersRef.current.delete(old.id);
            const exitTimer = exitTimersRef.current.get(old.id);
            if (exitTimer) clearTimeout(exitTimer);
            exitTimersRef.current.delete(old.id);
          }
          return next.slice(next.length - MAX_TOASTS);
        }
        return next;
      });
      scheduleAutoDismiss(id, item.duration);
      return id;
    },
    [scheduleAutoDismiss],
  );

  const addToast = useCallback(
    (component: ReactNode, duration = 4000) =>
      pushToast({ custom: component, duration }),
    [pushToast],
  );

  const createVariant = useCallback(
    (variant: ToastVariant, title: string, options?: ToastOptions) =>
      pushToast({
        variant,
        title,
        description: options?.description,
        avatar: options?.avatar,
        onClick: options?.onClick,
        action: options?.action,
        duration: options?.duration ?? DEFAULT_DURATIONS[variant],
      }),
    [pushToast],
  );

  const success = useCallback(
    (title: string, options?: ToastOptions) => createVariant("success", title, options),
    [createVariant],
  );
  const error = useCallback(
    (title: string, options?: ToastOptions) => createVariant("error", title, options),
    [createVariant],
  );
  const info = useCallback(
    (title: string, options?: ToastOptions) => createVariant("info", title, options),
    [createVariant],
  );
  const message = useCallback(
    (title: string, options?: ToastOptions) => createVariant("message", title, options),
    [createVariant],
  );

  useEffect(() => {
    const timers = timersRef.current;
    const exitTimers = exitTimersRef.current;
    return () => {
      timers.forEach((meta) => {
        if (meta.timer) clearTimeout(meta.timer);
      });
      timers.clear();
      exitTimers.forEach((t) => clearTimeout(t));
      exitTimers.clear();
    };
  }, []);

  const contextValue = useMemo<ToastContextType>(
    () => ({ addToast, dismiss, success, error, info, message }),
    [addToast, dismiss, success, error, info, message],
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((item) => (
          <ToastCard
            key={item.id}
            item={item}
            onDismiss={dismiss}
            onPause={pause}
            onResume={resume}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
