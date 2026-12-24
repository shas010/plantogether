'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const latest = useRef(fn);
  latest.current = fn;
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const n = ++seq.current;
    try { const d = await latest.current(); if (n === seq.current) { setData(d); setError(''); } }
    catch (e) { if (n === seq.current) setError((e as Error).message); }
  }, []);
  useEffect(() => { setData(undefined); reload(); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload };
}

export function Loaded<T>({ load, children }: { load: { data: T | undefined; error: string; reload: () => void }; children: (d: T) => React.ReactNode }) {
  if (load.error) return <div role="alert" className="card text-sm text-rose-700">{load.error} <button className="btn btn-ghost ml-2" onClick={load.reload}>Try again</button></div>;
  if (load.data === undefined) return <div className="flex justify-center p-10 text-brand" role="status" aria-label="Loading"><Loader2 className="animate-spin" /></div>;
  return <>{children(load.data)}</>;
}

/** Runs a mutation, shows busy / success / error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  async function run(fn: () => Promise<unknown>, success = '') {
    setBusy(true); setMsg(undefined);
    try { await fn(); if (success) setMsg({ ok: true, text: success }); return true; }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; }
    finally { setBusy(false); }
  }
  const note = msg && <p role="status" className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>{msg.text}</p>;
  return { busy, run, note };
}

export function Form({ onSubmit, submit, children, success, reset, className = 'space-y-3' }: {
  onSubmit: (v: Record<string, string>, all: FormData) => Promise<unknown>; submit: string; children: React.ReactNode; success?: string; reset?: boolean; className?: string;
}) {
  const a = useAction();
  return (
    <form className={className} onSubmit={async e => {
      e.preventDefault();
      const form = e.currentTarget, fd = new FormData(form);
      const values = Object.fromEntries([...fd].filter(([, v]) => typeof v === 'string')) as Record<string, string>;
      if (await a.run(() => onSubmit(values, fd), success) && reset) form.reset();
    }}>
      {children}
      {a.note}
      <button className="btn" disabled={a.busy}>{a.busy && <Loader2 size={16} className="animate-spin" />}{submit}</button>
    </form>
  );
}

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) =>
  <label className="block text-sm font-medium"><span className="mb-1 block">{label}</span>{children}</label>;
export const Input = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) =>
  <Field label={label}><input className="input" {...p} /></Field>;
export const Select = ({ label, options, ...p }: { label: string; options: readonly (string | [string, string])[] } & React.SelectHTMLAttributes<HTMLSelectElement>) =>
  <Field label={label}><select className="input" {...p}>{options.map(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t}</option>; })}</select></Field>;
export const Check = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) =>
  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-(--color-brand)" {...p} />{label}</label>;
export const Empty = ({ children }: { children: React.ReactNode }) =>
  <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-muted">{children}</p>;
export const Title = ({ children, sub, action }: { children: React.ReactNode; sub?: string; action?: React.ReactNode }) =>
  <header className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-bold tracking-tight">{children}</h1>{sub && <p className="text-sm text-muted">{sub}</p>}</div>{action}</header>;
export const Avatar = ({ name, url }: { name: string; url?: string | null }) =>
  url ? <img src={url} alt="" className="size-9 rounded-full object-cover" /> : <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-violet/15 text-sm font-bold text-brand">{name.slice(0, 1).toUpperCase()}</span>;

export const money = (n: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
export const niceDay = (d: string) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
export const today = () => new Intl.DateTimeFormat('en-CA').format(new Date());
export const num = (v: string) => (v === '' || v == null ? null : Number(v));
