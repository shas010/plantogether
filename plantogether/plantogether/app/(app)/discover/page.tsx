'use client';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { ideas } from '@/lib/ideas';
import { Loaded, Title, useAction, useLoad } from '@/components/ui';

export default function Discover() {
  const [filter, setFilter] = useState('All');
  const a = useAction();
  const load = useLoad(async () => {
    const [saved, plans] = await Promise.all([
      q<any[]>(db().from('saved_ideas').select('idea')),
      q<any[]>(db().from('plans').select('id,title,group_id,groups(name)').eq('status', 'planning')),
    ]);
    return { saved: saved.map(s => s.idea), plans };
  }, []);
  return <><Title sub="Starter ideas written for PlanTogether. They aren't live trends or listings.">Discover</Title>
    <div className="mb-4 flex flex-wrap gap-2">{['All', 'Saved', 'Travel', 'Weekend', 'College', 'Templates'].map(f => <button key={f} onClick={() => setFilter(f)} className={`chip !px-3 !py-1.5 ${filter === f ? '!bg-brand !text-white' : ''}`}>{f}</button>)}</div>
    <div className="mb-3">{a.note}</div>
    <Loaded load={load}>{d => <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ideas.filter(i => filter === 'All' || (filter === 'Saved' ? d.saved.includes(i.key) : i.kind === filter)).map(i => <article key={i.key} className="card flex flex-col gap-2">
      <span className="text-3xl">{i.icon}</span><h2 className="font-semibold">{i.title}</h2><p className="text-sm text-muted">{i.text}</p>
      <div className="mt-auto space-y-2">
        <button className="btn btn-ghost w-full" onClick={() => a.run(async () => { await q(d.saved.includes(i.key) ? db().from('saved_ideas').delete().eq('idea', i.key) : db().from('saved_ideas').insert({ idea: i.key })); await load.reload(); })}>{d.saved.includes(i.key) ? '★ Saved' : '☆ Save'}</button>
        <select className="input" aria-label={`Add ${i.title} to a plan`} value="" onChange={e => { const p = d.plans.find(x => x.id === e.target.value); if (p) a.run(async () => { await q(db().from('plan_options').insert({ plan_id: p.id, group_id: p.group_id, title: i.title, description: i.text, tags: i.tags })); }, `Added to ${p.title}.`); }}>
          <option value="">{d.plans.length ? 'Add to a plan…' : 'Create a plan in a group first'}</option>{d.plans.map(p => <option key={p.id} value={p.id}>{p.groups.name}: {p.title}</option>)}
        </select>
      </div>
    </article>)}</div>}</Loaded>
  </>;
}
