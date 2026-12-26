'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Result } from '@/app/actions';

/** Runs an action, shows that it is running, and keeps what went wrong. */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = useCallback(async <T,>(work: () => Promise<Result<T>>): Promise<{ data: T } | null> => {
    setBusy(true);
    setError('');
    try {
      const result = await work();
      if (!result || result.ok) return { data: result?.data as T };
      setError(result.error);
      return null;
    } catch (err) {
      // Next uses these to move to another page.
      if (String((err as { digest?: string })?.digest).startsWith('NEXT_')) throw err;
      setError('No connection. Check your internet and try again.');
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

export const ErrorLine = ({ children }: { children: string }) => (children ? <p className="error" role="alert">{children}</p> : null);

export function Segment<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, words]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => v !== value && onChange(v)}>{words}</button>)}
    </div>
  );
}

export function Stepper({ value, min, max, step = 1, unit, onChange }: { value: number; min: number; max: number; step?: number; unit: [string, string]; onChange: (v: number) => void }) {
  return (
    <div className="stepper">
      <button type="button" aria-label="Less" disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>−</button>
      <span aria-live="polite">{value} {unit[value === 1 ? 0 : 1]}</span>
      <button type="button" aria-label="More" disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

export const Switch = ({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) => (
  <label className="switch"><input type="checkbox" role="switch" aria-label={label} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label>
);

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && onClose()} aria-label={title}>
      {open && <div className="pad"><h2>{title}</h2>{children}</div>}
    </dialog>
  );
}

/** The link to set a password: emailed already, or here to pass on. */
export function LinkNote({ result }: { result: { email: string; sent?: boolean; link?: string | null; existing?: true } }) {
  const [copied, setCopied] = useState(false);
  if (result.existing) return <p className="good" role="status">{result.email} already has a login. They can open this restaurant with their own password.</p>;
  if (result.sent) return <p className="good" role="status">A password link was emailed to {result.email}.</p>;
  if (!result.link) return null;
  const link = result.link;
  return (
    <div className="card pad" role="status">
      <p>Send this link to <b>{result.email}</b> so they can set their password. It works once and is only shown now.</p>
      <input className="input" readOnly value={link} aria-label="Password link" onFocus={(e) => e.target.select()} />
      <div className="row">
        <button type="button" className="btn small" onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          } catch { /* the link can be selected by hand */ }
        }}>{copied ? 'Copied' : 'Copy link'}</button>
        <a className="btn small" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Set your TV Ads Manager password: ${link}`)}`}>Send on WhatsApp</a>
      </div>
    </div>
  );
}
