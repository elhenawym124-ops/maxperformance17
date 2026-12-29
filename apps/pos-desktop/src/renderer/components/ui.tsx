import { useEffect, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-petrol text-on-petrol hover:bg-petrol-hover',
  outline: 'border bg-card hover:bg-muted',
  ghost: 'hover:bg-muted',
};

export function Button({ variant = 'primary', className = '', ...props }:
ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition active:scale-[0.97] ${VARIANTS[variant]} ${className}`}
    />
  );
}

export const inputClass = 'h-10 w-full rounded-lg border bg-card px-3 text-sm focus:border-petrol focus:outline-none';

export function Field({ label, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; 'data-scan'?: 'fill' }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-medium">{label}</span>
      <input {...props} className={`${inputClass} ${className}`} />
    </label>
  );
}

/** Amounts are typed as text: a number box changes under the mouse wheel and refuses Arabic digits. */
export function AmountField(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <Field inputMode="decimal" dir="ltr" autoComplete="off" {...props} className={`font-mono ${props.className ?? ''}`} />;
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex h-10 cursor-pointer items-center justify-between text-sm">
      {label}
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 accent-petrol" />
    </label>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="rounded-lg bg-persimmon-tint px-3 py-2 text-[13px] text-persimmon-ink">{children}</p>;
}

/** Nothing behind can be reached by Tab or by a scanner; Escape leaves. */
export function useInertPage(onClose?: () => void): void {
  useEffect(() => {
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    return () => root?.removeAttribute('inert');
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

export function Dialog({ title, onClose, children, wide }: {
  title: string; onClose?: () => void; children: ReactNode; wide?: boolean;
}) {
  const titleId = useId();
  useInertPage(onClose);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`flex max-h-full w-full flex-col rounded-xl bg-card ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="flex h-13 shrink-0 items-center justify-between border-b px-5">
          <h2 id={titleId} className="font-semibold">{title}</h2>
          {onClose && (
            <button type="button" aria-label="إغلاق" onClick={onClose} className="rounded-md p-1.5 hover:bg-muted"><X className="size-4" /></button>
          )}
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
