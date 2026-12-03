import type React from 'react';
import { useId } from 'react';
import { Cx } from '@/core/ui/cx';

interface FieldMeta {
  label: string;
  hint?: string;
  /** 就地错误（后端 400 的那句话），挂在输入框下面，并把边框变红。 */
  error?: string | null;
}

/** 输入框的共用样式与无障碍关联（设计稿 Kit 04 · Field）。 */
export class FieldStyle {
  static control(error?: string | null): string {
    return Cx.join(
      'w-full rounded-input border bg-ground px-3 py-[11px] text-sm text-ink placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-brand/40',
      error ? 'border-red' : 'border-field',
    );
  }

  /** 错误与提示的 id，挂到输入框的 `aria-describedby` 上，读屏能读到它们。 */
  static describedBy(id: string, meta: FieldMeta): string | undefined {
    const ids = [meta.error ? `${id}-error` : '', meta.hint ? `${id}-hint` : ''].filter(Boolean);
    return ids.length ? ids.join(' ') : undefined;
  }
}

/** 标签 + 输入 + 错误 + 提示。标签用 `htmlFor` 指向输入框。 */
const FieldShell: React.FC<FieldMeta & { id: string; children: React.ReactNode }> = ({ id, label, hint, error, children }) => (
  <div className="flex flex-col gap-1.5">
    <label htmlFor={id} className="text-[13px] font-semibold text-ink">
      {label}
    </label>
    {children}
    {error ? (
      <span id={`${id}-error`} role="alert" className="text-xs text-red">
        {error}
      </span>
    ) : null}
    {hint ? (
      <span id={`${id}-hint`} className="text-xs text-muted">
        {hint}
      </span>
    ) : null}
  </div>
);

export const TextField: React.FC<FieldMeta & React.InputHTMLAttributes<HTMLInputElement>> = ({ label, hint, error, className, ...input }) => {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input
        id={id}
        type="text"
        aria-invalid={error ? true : undefined}
        aria-describedby={FieldStyle.describedBy(id, { label, hint, error })}
        className={Cx.join(FieldStyle.control(error), 'min-h-11', className)}
        {...input}
      />
    </FieldShell>
  );
};

export const TextAreaField: React.FC<FieldMeta & React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  label,
  hint,
  error,
  className,
  ...textarea
}) => {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={FieldStyle.describedBy(id, { label, hint, error })}
        className={Cx.join(FieldStyle.control(error), 'resize-y', className)}
        {...textarea}
      />
    </FieldShell>
  );
};
