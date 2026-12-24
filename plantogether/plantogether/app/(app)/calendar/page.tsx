'use client';
import Link from 'next/link';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { toICS } from '@/lib/ics';
import { download } from '@/components/group/itinerary';
import { Empty, Form, Input, Loaded, Title, niceDay, today, useAction, useLoad } from '@/components/ui';

const add = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
/** Weeks start on Monday; month view always shows six of them. */
function gridDays(view: 'month' | 'week' | 'day', anchor: string) {
  if (view === 'day') return [anchor];
  const first = view === 'month' ? anchor.slice(0, 8) + '01' : anchor;
  const start = add(first, -((new Date(first).getUTCDay() + 6) % 7));
  return Array.from({ length: view === 'month' ? 42 : 7 }, (_, i) => add(start, i));
}
function shift(view: 'month' | 'week' | 'day', anchor: string, dir: number) {
  if (view !== 'month') return add(anchor, dir * (view === 'week' ? 7 : 1));
  const d = new Date(anchor.slice(0, 8) + '01');
  d.setUTCMonth(d.getUTCMonth() + dir);
  return d.toISOString().slice(0, 10);
}

export default function Calendar() {
  const [group, setGroup] = useState('');
  const [view, setView] = useState<'agenda' | 'month' | 'week' | 'day'>('agenda');
  const [anchor, setAnchor] = useState(today());
  const a = useAction();
  const load = useLoad(async () => {
    const [groups, decisions, items, polls, reminders] = await Promise.all([
      q<any[]>(db().from('groups').select('id,name')),
      q<any[]>(db().from('decisions').select('id,group_id,plan_options(title,option_date)')),
      q<any[]>(db().from('itinerary_items').select().not('day', 'is', null)),
      q<any[]>(db().from('polls').select('id,group_id,question,deadline').is('closed_at', null).not('deadline', 'is', null)),
      q<any[]>(db().from('reminders').select()),
    ]);
    const events = [
      ...decisions.filter(d => d.plan_options?.option_date).map(d => ({ id: d.id, group: d.group_id, day: d.plan_options.option_date, title: d.plan_options.title, kind: 'Confirmed event', time: null as string | null })),
      ...items.map(i => ({ id: i.id, group: i.group_id, day: i.day, title: i.title, kind: 'Itinerary', time: i.at_time })),
      ...polls.map(p => ({ id: p.id, group: p.group_id, day: new Intl.DateTimeFormat('en-CA').format(new Date(p.deadline)), title: p.question, kind: 'Vote deadline', time: null })),
      ...reminders.map(r => ({ id: r.id, group: '', day: r.remind_on, title: r.title, kind: 'Reminder', time: null })),
    ].sort((x, y) => x.day.localeCompare(y.day) || (x.time ?? '').localeCompare(y.time ?? ''));
    return { groups, events };
  }, []);
  return <Loaded load={load}>{d => {
    const all = d.events.filter(e => !group || e.group === group);
    const range = view === 'agenda' ? [] : gridDays(view, anchor);
    const shown = all.filter(e => view === 'agenda' ? e.day >= today() : view === 'day' ? e.day === anchor : view === 'week' ? range.includes(e.day) : e.day.slice(0, 7) === anchor.slice(0, 7));
    return <>
      <Title action={<button className="btn btn-ghost" disabled={!shown.length} onClick={() => download('plantogether.ics', toICS(shown))}>Export .ics</button>} sub="Import the .ics file into Google or Apple Calendar. PlanTogether never reads your other calendars.">Calendar</Title>
      <select className="input mb-4 max-w-xs" aria-label="Filter by group" value={group} onChange={e => setGroup(e.target.value)}><option value="">All groups</option>{d.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(['agenda', 'month', 'week', 'day'] as const).map(v => <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`chip !px-3 !py-1.5 capitalize ${view === v ? '!bg-brand !text-white' : ''}`}>{v}</button>)}
        {view !== 'agenda' && <div className="ml-auto flex items-center gap-2"><button className="btn btn-ghost" aria-label="Previous" onClick={() => setAnchor(shift(view, anchor, -1))}>‹</button>
          <b className="min-w-32 text-center text-sm">{view === 'month' ? new Date(anchor).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }) : niceDay(range[0])}</b>
          <button className="btn btn-ghost" aria-label="Next" onClick={() => setAnchor(shift(view, anchor, 1))}>›</button></div>}
      </div>
      {(view === 'month' || view === 'week') && <div className="card mb-4 grid grid-cols-7 gap-1 !p-2">{range.map(day => {
        const items = all.filter(e => e.day === day);
        return <button key={day} onClick={() => { setAnchor(day); setView('day'); }} aria-label={`${niceDay(day)}, ${items.length} item${items.length === 1 ? '' : 's'}`}
          className={`min-h-16 min-w-0 rounded-xl p-1 text-left text-xs ${day === today() ? 'bg-sky ring-1 ring-brand' : 'bg-slate-50'} ${view === 'month' && day.slice(0, 7) !== anchor.slice(0, 7) ? 'opacity-40' : ''}`}>
          <b>{Number(day.slice(8))}</b>
          {items.slice(0, 2).map(e => <span key={e.id} className="mt-0.5 block truncate rounded bg-violet/15 px-1 max-sm:h-1.5 max-sm:bg-coral max-sm:text-[0px]">{e.title}</span>)}
          {items.length > 2 && <span className="text-muted">+{items.length - 2}</span>}
        </button>;
      })}</div>}
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <section className="space-y-3">{shown.length ? [...new Set(shown.map(e => e.day))].map(day => <div key={day} className="card"><h2 className="mb-2 font-semibold text-brand">{niceDay(day)}</h2>
          {shown.filter(e => e.day === day).map(e => <div key={e.id} className="flex items-center gap-2 py-1 text-sm"><span className="chip">{e.kind}</span>
            <span className="mr-auto">{e.time?.slice(0, 5)} {e.group ? <Link href={`/groups/${e.group}?tab=${e.kind === 'Vote deadline' ? 'polls' : 'itinerary'}`}>{e.title}</Link> : e.title}</span>
            {e.kind === 'Reminder' && <button className="text-xs text-rose-600" onClick={() => a.run(async () => { await q(db().from('reminders').delete().eq('id', e.id)); await load.reload(); })}>Remove</button>}</div>)}
        </div>) : <Empty>{view === 'agenda' ? 'Nothing coming up.' : 'Nothing in this period.'}</Empty>}{a.note}</section>
        <section className="card h-fit"><h2 className="mb-3 font-semibold">Add a reminder</h2><Form submit="Add reminder" reset onSubmit={async v => { await q(db().from('reminders').insert({ title: v.title, remind_on: v.remind_on })); await load.reload(); }}>
          <Input label="Remind me about" name="title" required /><Input label="On" name="remind_on" type="date" min={today()} required /></Form></section>
      </div>
    </>;
  }}</Loaded>;
}
