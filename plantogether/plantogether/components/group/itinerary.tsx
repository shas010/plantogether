'use client';
import { useState } from 'react';
import { Download } from 'lucide-react';
import { db, q } from '@/lib/supabase';
import { toICS } from '@/lib/ics';
import { Empty, Field, Form, Input, Loaded, Select, money, niceDay, num, useAction, useLoad } from '@/components/ui';
import { useGroup, useLive } from './context';

export function download(name: string, text: string, type = 'text/calendar') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Itinerary() {
  const { g, voters, me, can, name } = useGroup();
  const [editing, setEditing] = useState<string>();
  const a = useAction();
  const load = useLoad(async () => {
    const [trips, items, history] = await Promise.all([
      q<any[]>(db().from('itineraries').select().eq('group_id', g.id)),
      q<any[]>(db().from('itinerary_items').select().eq('group_id', g.id).order('day', { nullsFirst: false }).order('at_time', { nullsFirst: false })),
      me.role === 'viewer' ? Promise.resolve([]) : q<any[]>(db().from('itinerary_history').select().eq('group_id', g.id).order('changed_at', { ascending: false }).limit(20)),
    ]);
    return { trips, items, history };
  }, [g.id]);
  useLive(['itinerary_items'], g.id, load.reload);
  const edit = can('edit_itinerary');

  const fields = (item: any) => <>
    <Input label="Activity" name="title" required defaultValue={item?.title} />
    <div className="grid gap-3 sm:grid-cols-2"><Input label="Date" name="day" type="date" defaultValue={item?.day ?? ''} /><Input label="Time" name="at_time" type="time" defaultValue={item?.at_time?.slice(0, 5) ?? ''} />
      <Input label="Location" name="location" defaultValue={item?.location ?? ''} /><Input label={`Estimated cost (${g.currency})`} name="cost" type="number" min={0} defaultValue={item?.cost ?? ''} />
      <Select label="Responsible" name="assignee" defaultValue={item?.assignee ?? ''} options={[['', 'Nobody yet'], ...voters.map(m => [m.user_id, m.profiles.name] as [string, string])]} />
      <Input label="Link" name="link" type="url" defaultValue={item?.link ?? ''} /></div>
    <Field label="Description, travel info and notes"><textarea className="input" name="description" defaultValue={item?.description ?? ''} /></Field>
  </>;
  const row = (v: Record<string, string>) => ({ title: v.title, day: v.day || null, at_time: v.at_time || null, location: v.location || null, cost: num(v.cost), assignee: v.assignee || null, link: v.link || null, description: v.description || null, updated_at: new Date().toISOString() });

  return <Loaded load={load}>{d => d.trips.length ? <div className="space-y-6">{a.note}
    {d.trips.map(trip => {
      const items = d.items.filter(i => i.itinerary_id === trip.id);
      return <section key={trip.id} className="card">
        <div className="mb-3 flex flex-wrap justify-between gap-2"><h2 className="text-lg font-bold">{trip.title}</h2>
          <button className="btn btn-ghost" disabled={!items.some(i => i.day)} onClick={() => download('plan.ics', toICS(items.filter(i => i.day).map(i => ({ id: i.id, title: i.title, day: i.day, time: i.at_time, location: i.location }))))}><Download size={16} />Calendar file</button></div>
        {!items.length && <Empty>Add the first activity.</Empty>}
        {[...new Set(items.map(i => i.day))].map(day => <div key={day ?? 'none'} className="mb-4"><h3 className="mb-2 font-semibold text-brand">{day ? niceDay(day) : 'Date to be decided'}</h3>
          <ol className="space-y-3 border-l-2 border-violet/30 pl-4">{items.filter(i => i.day === day).map(i => <li key={i.id} className="text-sm">
            {editing === i.id ? <Form submit="Save" onSubmit={async v => { await q(db().from('itinerary_items').update(row(v)).eq('id', i.id)); setEditing(undefined); await load.reload(); }}>{fields(i)}</Form> : <>
              <p><b>{i.at_time?.slice(0, 5) ?? 'Any time'}</b> · {i.title} {i.ai_suggested && <span className="chip">AI suggestion, check details</span>}</p>
              <p className="text-muted">{[i.location, i.cost != null && money(i.cost, g.currency), i.assignee && `${name(i.assignee)} is on it`].filter(Boolean).join(' · ')}</p>
              {i.description && <p className="whitespace-pre-wrap">{i.description}</p>}
              {i.link && <a className="text-brand underline" href={i.link} target="_blank" rel="noopener noreferrer">Link</a>}
            </>}
            {i.day && <button className="mr-3 text-xs text-brand" onClick={() => a.run(async () => { await q(db().from('reminders').insert({ title: i.title.slice(0, 120), remind_on: i.day })); }, `You'll be reminded about ${i.title} on ${niceDay(i.day)}.`)}>Remind me</button>}
            {edit && <div className="inline-flex gap-3 text-xs"><button className="text-brand" onClick={() => setEditing(editing === i.id ? undefined : i.id)}>{editing === i.id ? 'Cancel' : 'Edit'}</button>
              <button className="text-rose-600" onClick={() => confirm('Remove this activity?') && a.run(async () => { await q(db().from('itinerary_items').delete().eq('id', i.id)); await load.reload(); })}>Remove</button></div>}
          </li>)}</ol></div>)}
        {edit && <details><summary className="cursor-pointer text-sm font-semibold text-brand">Add activity</summary><div className="mt-3 max-w-xl"><Form submit="Add to plan" reset onSubmit={async v => { await q(db().from('itinerary_items').insert({ ...row(v), itinerary_id: trip.id, group_id: g.id })); await load.reload(); }}>{fields(null)}</Form></div></details>}
      </section>;
    })}
    {!!d.history.length && <details className="card text-sm"><summary className="cursor-pointer font-semibold">Version history</summary><ul className="mt-3 space-y-2">{d.history.map(h => <li key={h.id}>
      <b>{name(h.changed_by)}</b> {h.action === 'insert' ? 'added' : h.action === 'update' ? 'edited' : 'removed'} “{h.snapshot.title}” <span className="text-muted">{h.snapshot.day} {h.snapshot.at_time?.slice(0, 5)} · {new Date(h.changed_at).toLocaleString()}</span></li>)}</ul></details>}
  </div> : <Empty>The itinerary opens once a decision is finalised under Compare plans.</Empty>}</Loaded>;
}
