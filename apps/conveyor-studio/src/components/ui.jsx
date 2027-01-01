import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  CheckCircle2,
  AlertTriangle,
  Info,
  LoaderCircle,
} from "lucide-react";

export function IconButton({
  icon: Icon,
  label,
  children,
  className = "",
  ...props
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      title={label}
      aria-label={label}
      {...props}
    >
      {Icon && <Icon size={17} strokeWidth={1.8} />}
      {children}
    </button>
  );
}

export function Badge({ children, tone = "neutral", dot = false }) {
  return (
    <span className={`badge badge-${tone}`}>
      {dot && <i />}
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="empty-state">
      {Icon && (
        <div className="empty-icon">
          <Icon size={27} strokeWidth={1.5} />
        </div>
      )}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  footer,
}) {
  const titleId = useId();
  const contentRef = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const active = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = setTimeout(
      () =>
        contentRef.current
          ?.querySelector('input, button, select, [tabindex="0"]')
          ?.focus(),
      0,
    );
    function keydown(event) {
      if (event.key === "Escape") closeRef.current();
      if (event.key !== "Tab") return;
      const focusable = [
        ...(contentRef.current?.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]',
        ) || []),
      ].filter((node) => node.offsetParent !== null);
      if (!focusable.length) {
        event.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", keydown);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", keydown);
      active?.focus?.();
    };
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={contentRef}
        className={`modal ${wide ? "modal-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <IconButton icon={X} label="关闭对话框" onClick={onClose} />
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </section>
    </div>,
    document.body,
  );
}

export function Notices({ notices, onDismiss }) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {notices.map((item) => {
        const Icon =
          item.tone === "error"
            ? AlertTriangle
            : item.tone === "success"
              ? CheckCircle2
              : Info;
        return (
          <div
            className={`toast toast-${item.tone}`}
            key={item.id}
            role={item.tone === "error" ? "alert" : "status"}
          >
            <Icon size={19} />
            <span>{item.message}</span>
            <IconButton
              icon={X}
              label="关闭通知"
              onClick={() => onDismiss(item.id)}
            />
          </div>
        );
      })}
    </div>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.1,
  suffix,
  help,
  testId,
  disabled = false,
  precision,
  className = "",
}) {
  const id = useId();
  const [text, setText] = useState(String(value ?? ""));
  const [error, setError] = useState("");
  useEffect(() => {
    setText(String(value ?? ""));
    setError("");
  }, [value]);
  const apply = () => {
    const next = Number(text);
    if (
      text.trim() === "" ||
      !Number.isFinite(next) ||
      (min !== undefined && next < min) ||
      (max !== undefined && next > max) ||
      (step === 1 && !Number.isInteger(next))
    ) {
      setError(
        `请输入${min ?? "有效"}${max !== undefined ? `～${max}` : "以上"}的数值`,
      );
      return;
    }
    setError("");
    if (next !== value) {
      const result = onChange(
        precision === undefined ? next : Number(next.toFixed(precision)),
      );
      if (result === null || result === false) {
        setText(String(value ?? ""));
        setError("修改未应用，请检查提示信息。");
      }
    }
  };
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      <div className={`input-unit ${error ? "input-error" : ""}`}>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.currentTarget.blur();
            }
          }}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          data-testid={testId}
          aria-invalid={!!error}
          aria-describedby={error || help ? `${id}-help` : undefined}
        />
        {suffix && <span>{suffix}</span>}
      </div>
      {(error || help) && (
        <small
          className={error ? "field-error" : "field-help"}
          id={`${id}-help`}
        >
          {error || help}
        </small>
      )}
    </div>
  );
}

export function Busy({ children = "处理中" }) {
  return (
    <span className="busy">
      <LoaderCircle size={16} className="spin" />
      {children}
    </span>
  );
}
const localDate = new Intl.DateTimeFormat("zh-CN", {
  month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  hour12: false, timeZone: "Asia/Shanghai",
});
export function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : localDate.format(date);
}
const numberFormats = new Map();
export function formatNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return "—";
  if (!numberFormats.has(digits))
    numberFormats.set(digits, new Intl.NumberFormat("zh-CN", { maximumFractionDigits: digits }));
  return numberFormats.get(digits).format(value);
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  maxLength = 200,
  testId,
  multiline = false,
  required = false,
}) {
  const id = useId();
  const [text, setText] = useState(value || "");
  useEffect(() => setText(value || ""), [value]);
  const [error, setError] = useState("");
  const Tag = multiline ? "textarea" : "input";
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <Tag
        id={id}
        value={text}
        maxLength={maxLength}
        rows={multiline ? 3 : undefined}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const next = text.trim();
          if (required && !next) {
            setError("此项不能为空。");
            return;
          }
          setError("");
          if (next !== value) {
            const result = onChange(next);
            if (result === null || result === false) {
              setText(value || "");
              setError("修改未应用，请检查提示信息。");
            }
          }
        }}
        required={required}
        aria-invalid={!!error}
        data-testid={testId}
      />
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}
