'use client';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { matchDays, rankDays, zonedToISO, type DayMatch, type Slot, type Status } from '@/lib/matching';
import { Empty, Loaded, niceDay, today, useAction, useLoad } from '@/components/ui';
import { useGroup, useLive } from './context';

const colour: Record<Status, string> = { available: 'bg-mint text-white', flexible: 'bg-sky text-brand', maybe: 'bg-sun', unavailable: 'bg-coral text-white' };
const iso = (d: Date) => d.toISOString().slice(0, 10);
const add = (day: string, n: number) => iso(new Date(Date.parse(day) + n * 864e5));

export function Availability() {
  const { g, voters, me, tz, name } = useGroup();
  const [view, setView] = useState<'month' | 'week' | 'day'>('month');
  const [anchor, setAnchor] = useState(today());
  const [picked, setPicked] = useState<string[]>([]);
  const [status, setStatus] = useState<Status>('available');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [min, setMin] = useState(1);
  const a = useAction();
  const load = useLoad(() => q<Slot[]>(db().from('availability').select().eq('group_id', g.id).gte('day', add(today(), -1)).order('day').limit(1000)), [g.id]);
  useLive(['availability'], g.id, load.reload);

  const first = view === 'month' ? anchor.slice(0, 8) + '01' : anchor;
  const start = view === 'day' ? anchor : add(first, -((new Date(first).getUTCDay() + 6) % 7));
  const days = Array.from({ length: view === 'month' ? 42 : view === 'week' ? 7 : 1 }, (_, i) => add(start, i));
  const move = (dir: number) => {
    if (view !== 'month') return setAnchor(add(anchor, dir * (view === 'week' ? 7 : 1)));
    const d = new Date(anchor.slice(0, 8) + '01'); d.setUTCMonth(d.getUTCMonth() + dir); setAnchor(iso(d));
  };
  // click once to select a day, shift-click to select a range
  const select = (day: string, range: boolean) => setPicked(p => {
    if (range && p.length) { const [x, y] = [p.at(-1)!, day].sort(); const out = []; for (let d = x; d <= y; d = add(d, 1)) out.push(d); return [...new Set([...p, ...out])]; }
    return p.includes(day) ? p.filter(d => d !== day) : [...p, day];
  });
  const save = () => a.run(async () => {
    if (!from !== !to) throw new Error('Enter both a start and an end time, or neither.');
    if (from && to <= from) throw new Error('The end time must be after the start time.');
    await q(db().from('availability').upsert(picked.map(day => ({ group_id: g.id, user_id: me.user_id, day, status,
      starts_at: from ? zonedToISO(day, from, tz) : null, ends_at: to ? zonedToISO(day, to, tz) : null })), { onConflict: 'group_id,user_id,day' }));
    setPicked([]); await load.reload();
  }, 'Availability saved.');
  const clear = () => a.run(async () => { await q(db().from('availability').delete().eq('group_id', g.id).eq('user_id', me.user_id).in('day', picked)); setPicked([]); await load.reload(); }, 'Cleared.');
  const clock = (t: number) => new Intl.DateTimeFormat(undefined, { timeZone: tz, hour: 'numeric', minute: '2-digit' }).format(t);

  return <Loaded load={load}>{slots => {
    const matches = matchDays(slots, voters.map(m => m.user_id), tz);
    const by = new Map(matches.map(m => [m.day, m]));
    const best = rankDays(matches.filter(m => m.day >= today()), min);
    return <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost" onClick={() => move(-1)} aria-label="Previous">‹</button>
          <b className="min-w-36 text-center">{view === 'month' ? new Date(anchor).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : niceDay(start)}</b>
          <button className="btn btn-ghost" onClick={() => move(1)} aria-label="Next">›</button>
          <div className="ml-auto flex gap-1">{(['day', 'week', 'month'] as const).map(v => <button key={v} className={`chip ${view === v ? '!bg-brand !text-white' : ''}`} onClick={() => setView(v)}>{v}</button>)}</div>
        </div>
        <p className="text-xs text-muted">Pick days (shift-click for a range). Times are in {tz}.</p>
        <div className={`grid gap-1 ${view === 'day' ? '' : 'grid-cols-7'}`}>{days.map(day => {
          const mine = slots.find(s => s.user_id === me.user_id && s.day === day);
          const m = by.get(day);
          return <button key={day} disabled={day < today()} onClick={e => select(day, e.shiftKey)} aria-pressed={picked.includes(day)} aria-label={`${niceDay(day)}${mine ? ', you: ' + mine.status : ''}`}
            className={`min-h-14 rounded-xl p-1 text-xs disabled:opacity-30 ${mine ? colour[mine.status] : 'bg-slate-50'} ${picked.includes(day) ? 'ring-2 ring-brand ring-offset-1' : ''} ${view === 'month' && day.slice(0, 7) !== anchor.slice(0, 7) ? 'opacity-40' : ''}`}>
            <b>{Number(day.slice(8))}</b>{m && <span className="block">{m.available.length}/{m.total}</span>}
          </button>;
        })}</div>
        <div className="flex flex-wrap gap-2">{(Object.keys(colour) as Status[]).map(s => <button key={s} onClick={() => setStatus(s)} aria-pressed={status === s} className={`rounded-full px-3 py-1 text-sm capitalize ${colour[s]} ${status === s ? 'ring-2 ring-ink' : 'opacity-60'}`}>{s}</button>)}</div>
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label>From (optional)<input type="time" className="input" value={from} onChange={e => setFrom(e.target.value)} /></label>
          <label>To<input type="time" className="input" value={to} onChange={e => setTo(e.target.value)} /></label>
          <button className="btn" disabled={!picked.length || a.busy} onClick={save}>Save {picked.length || ''} day{picked.length === 1 ? '' : 's'}</button>
          <button className="btn btn-ghost" disabled={!picked.length || a.busy} onClick={clear}>Clear</button>
        </div>{a.note}
      </section>
      <section className="card"><div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-semibold">Best dates</h2>
        <label className="text-sm">At least <select className="input !w-auto" value={min} onChange={e => setMin(Number(e.target.value))}>{voters.map((_, i) => <option key={i}>{i + 1}</option>)}</select></label></div>
        {best.length ? <ul className="space-y-2">{best.slice(0, 8).map((m: DayMatch, i) => <li key={m.day} className={`rounded-xl border p-3 text-sm ${i === 0 ? 'border-mint bg-emerald-50' : 'border-slate-200'}`}>
          <div className="flex justify-between font-semibold"><span>{niceDay(m.day)} {i === 0 && <span className="chip">Strongest</span>}</span><span>{m.available.length}/{m.total} available</span></div>
          {m.window && <p className="text-xs">Best time: {clock(m.window.start)} to {clock(m.window.end)} ({m.window.count} people)</p>}
          {!!m.maybe.length && <p className="text-xs">Maybe: {m.maybe.map(name).join(', ')}</p>}
          {!!m.unavailable.length && <p className="text-xs text-rose-700">Can&apos;t: {m.unavailable.map(name).join(', ')}</p>}
          {!!m.missing.length && <p className="text-xs text-muted">No answer: {m.missing.map(name).join(', ')}</p>}
        </li>)}</ul> : <Empty>No dates match yet.</Empty>}
      </section>
    </div>;
  }}</Loaded>;
}
