import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const TYPE_META = {
  ok: { icon: CheckCircle2, label: 'Succès' },
  error: { icon: AlertCircle, label: 'Erreur' },
  warn: { icon: AlertTriangle, label: 'Attention' },
  info: { icon: Info, label: 'Information' },
};

function ToastItem({ item, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef(Date.now());
  const timerRef = useRef(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startTimer = useCallback(() => {
    clearTimer();
    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onDismiss(item.id);
    }, Math.max(0, remainingRef.current));
  }, [clearTimer, item.id, onDismiss]);

  useEffect(() => {
    startTimer();
    return clearTimer;
  }, [startTimer, clearTimer]);

  function handleMouseEnter() {
    setPaused(true);
    clearTimer();
    const elapsed = Date.now() - startedAtRef.current;
    remainingRef.current = Math.max(0, remainingRef.current - elapsed);
  }

  function handleMouseLeave() {
    setPaused(false);
    startTimer();
  }

  const meta = TYPE_META[item.type] || TYPE_META.info;
  const Icon = meta.icon;

  return (
    <div
      className={`mp-toast mp-toast--${item.type}`}
      role="status"
      aria-live={item.type === 'error' ? 'assertive' : 'polite'}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div className="mp-toast__icon" aria-hidden="true">
        <Icon size={17} />
      </div>
      <div className="mp-toast__body">
        <span className="mp-toast__message">{item.message}</span>
      </div>
      <button
        type="button"
        className="mp-toast__close"
        onClick={() => onDismiss(item.id)}
        aria-label="Fermer la notification"
      >
        <X size={14} />
      </button>
      <div
        className="mp-toast__progress"
        style={{
          animationDuration: `${item.duration}ms`,
          animationPlayState: paused ? 'paused' : 'running',
        }}
      />
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seqRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clear = useCallback(() => {
    setToasts([]);
  }, []);

  const push = useCallback((type, message, options = {}) => {
    if (!message) return null;
    seqRef.current += 1;
    const id = `toast-${Date.now()}-${seqRef.current}`;
    const defaultDuration = type === 'error' ? 5500 : 4200;
    const duration = Number(options.duration) > 0 ? Number(options.duration) : defaultDuration;
    setToasts((prev) => [...prev.slice(-4), { id, type, message: String(message), duration }]);
    return id;
  }, []);

  const toast = useMemo(
    () => ({
      ok: (message, options) => push('ok', message, options),
      error: (message, options) => push('error', message, options),
      warn: (message, options) => push('warn', message, options),
      info: (message, options) => push('info', message, options),
      dismiss,
      clear,
    }),
    [push, dismiss, clear]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      {toasts.length > 0 && (
        <div className="mp-toast-stack" aria-label="Notifications">
          {toasts.map((item) => (
            <ToastItem key={item.id} item={item} onDismiss={dismiss} />
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
