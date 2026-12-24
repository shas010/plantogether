'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { matchDays, type Slot } from '@/lib/matching';
import { score, type Weights } from '@/lib/scoring';
import { Empty, Field, Form, Input, Loaded, money, niceDay, num, useAction, useLoad } from '@/components/ui';
import { rank, useGroup, useLive } from './context';

export async function loadComparison(groupId: string) {
  const [plans, options, interest, slots, prefs, tags] = await Promise.all([
    q<any[]>(db().from('plans').select().eq('group_id', groupId).order('created_at', { ascending: false })),
    q<any[]>(db().from('plan_options').select().eq('group_id', groupId).order('created_at')),
    q<any[]>(db().from('option_interest').select().eq('group_id', groupId)),
    q<Slot[]>(db().from('availability').select().eq('group_id', groupId)),
    q<any[]>(db().from('preferences').select('tags').eq('group_id', groupId).limit(1)),
    q<any>(db().rpc('tag_summary', { g: groupId })),
  ]);
  const costs = options.filter(o => o.cost != null);
  const budget = await q<any>(db().rpc('budget_summary', { g: groupId, costs: costs.map(o => o.cost) }));
  const affordable = new Map<string, number>(budget.ready ? costs.slice(0, 30).map((o, i) => [o.id, budget.affordable[i]]) : []);
  return { plans, options, interest, slots, prefs, tags, budget, affordable };
}

export function Compare() {
  const { g, voters, me, tz, can } = useGroup();
  const [planId, setPlanId] = useState('');
  const router = useRouter();
  const a = useAction();
  const load = useLoad(() => loadComparison(g.id), [g.id]);
  useLive(['availability'], g.id, load.reload);

  return <Loaded load={load}>{d => {
    const plan = d.plans.find(p => p.id === planId) ?? d.plans[0];
    const options = plan ? d.options.filter(o => o.plan_id === plan.id) : [];
    const days = new Map(matchDays(d.slots, voters.map(m => m.user_id), tz).map(x => [x.day, x]));
    const maxTravelHours = Math.max(0, ...options.map(o => Number(o.travel_hours ?? 0)));
    const scored = options.map(o => {
      const interested = d.interest.filter(i => i.option_id === o.id);
      const named = (o.tags as string[]).filter(t => d.tags.tags[t]);
      const tagMatch = o.tags.length && named.length ? named.reduce((s, t) => s + d.tags.tags[t], 0) / (named.length * d.tags.responses) : null;
      return { o, mine: interested.some(i => i.user_id === me.user_id), count: interested.length, s: score({
        members: voters.length, available: o.option_date && days.has(o.option_date) ? days.get(o.option_date)!.available.length : null,
        affordable: d.affordable.get(o.id) ?? null, budgetResponses: d.budget.count, interested: interested.length, tagMatch,
        travelHours: o.travel_hours == null ? null : Number(o.travel_hours), maxTravelHours }, plan.weights as Weights) };
    }).sort((x, y) => (y.s.total ?? -1) - (x.s.total ?? -1));
    const act = (fn: () => PromiseLike<any>) => a.run(async () => { await q(fn()); await load.reload(); });

    return <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {d.plans.map(p => <button key={p.id} className={`chip !px-3 !py-1.5 ${p.id === plan.id ? '!bg-brand !text-white' : ''}`} onClick={() => setPlanId(p.id)}>{p.title}{p.status !== 'planning' && ' ✓'}</button>)}
        {can('suggest') && <Form submit="New plan" reset className="flex flex-wrap items-center gap-2" onSubmit={async v => { const p = await q<any>(db().from('plans').insert({ group_id: g.id, title: v.title }).select('id').single()); await load.reload(); setPlanId(p.id); }}>
          <input className="input max-w-56" name="title" required minLength={2} placeholder="e.g. Winter trip" aria-label="Plan title" /></Form>}
      </div>
      {a.note}
      {!plan ? <Empty>Create a plan, then add the options you want to compare.</Empty> : <>
        {!options.length && <Empty>No options yet. Add two or more below.</Empty>}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{scored.map(({ o, s, mine, count }) => <article key={o.id} className="card space-y-2">
          <div className="flex items-start justify-between gap-2"><h3 className="text-lg font-bold">{o.title}</h3>
            <div className="text-right"><span className="text-2xl font-extrabold text-brand">{s.total ?? '–'}</span><span className="text-xs text-muted">/100</span></div></div>
          {o.source === 'ai' && <span className="chip">AI suggestion, unverified</span>}
          <p className="text-sm text-muted">{o.description}</p>
          <p className="text-xs">{[o.option_date && niceDay(o.option_date), o.cost != null && money(o.cost, g.currency) + ' pp', o.distance_km != null && `${o.distance_km} km`].filter(Boolean).join(' · ')}</p>
          <div className="flex flex-wrap gap-1">{o.tags.map((t: string) => <span key={t} className="chip">{t}</span>)}</div>
          <ul className="space-y-1 text-xs">{s.parts.map(p => <li key={p.key}><div className="flex justify-between capitalize"><b>{p.key} ({plan.weights[p.key]})</b><span>{p.value == null ? 'no data' : `${Math.round(p.value * 100)}%`}</span></div><span className="text-muted">{p.why}</span></li>)}</ul>
          {s.coverage < 100 && <p className="text-xs text-amber-700">Based on {s.coverage}% of the weighted criteria.</p>}
          <div className="flex flex-wrap gap-2">
            {me.role !== 'viewer' && plan.status === 'planning' && <button className={`btn ${mine ? '' : 'btn-ghost'}`} onClick={() => act(() => mine ? db().from('option_interest').delete().eq('option_id', o.id).eq('user_id', me.user_id) : db().from('option_interest').insert({ option_id: o.id, group_id: g.id }))}>{mine ? '✓ Interested' : "I'm interested"} · {count}</button>}
            {plan.status === 'planning' && can('finalise') && <button className="btn" onClick={() => confirm(`Finalise "${o.title}"? This is shared with the whole group and can't be undone.`) && a.run(async () => { await q(db().rpc('finalise_decision', { o: o.id })); router.push('?tab=itinerary'); })}>Finalise</button>}
            {plan.status === 'planning' && (o.created_by === me.user_id || rank[me.role] >= 2) && <button className="text-xs text-rose-600" onClick={() => act(() => db().from('plan_options').delete().eq('id', o.id))}>Remove</button>}
          </div>
        </article>)}</div>
        <p className="text-xs text-muted">Scores are estimates from what members entered, not an objective verdict.</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {plan.status === 'planning' && can('suggest') && <section className="card"><h2 className="mb-3 font-semibold">Add an option</h2>
            <Form submit="Add option" reset onSubmit={async v => {
              await q(db().from('plan_options').insert({ plan_id: plan.id, group_id: g.id, title: v.title, description: v.description || null, option_date: v.date || null,
                cost: num(v.cost), travel_hours: num(v.hours), distance_km: num(v.km), tags: v.tags.split(',').map(t => t.trim().toLowerCase()).filter(Boolean) }));
              await load.reload();
            }}>
              <Input label="Name" name="title" required placeholder="Goa" /><Field label="Description"><textarea className="input" name="description" /></Field>
              <div className="grid gap-3 sm:grid-cols-2"><Input label="Date" name="date" type="date" /><Input label={`Cost per person (${g.currency})`} name="cost" type="number" min={0} />
                <Input label="Travel time (hours)" name="hours" type="number" min={0} step="0.5" /><Input label="Distance (km)" name="km" type="number" min={0} /></div>
              <Input label="Activities / keywords (comma separated)" name="tags" />
            </Form></section>}
          {(rank[me.role] >= 2 || plan.created_by === me.user_id) && <section className="card"><h2 className="mb-3 font-semibold">Scoring weights</h2>
            <Form key={plan.id} submit="Apply weights" success="Updated." onSubmit={async v => { await q(db().from('plans').update({ weights: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x)])) }).eq('id', plan.id)); await load.reload(); }}>
              {Object.entries(plan.weights as Weights).map(([k, v]) => <Input key={k} label={k[0].toUpperCase() + k.slice(1)} name={k} type="number" min={0} max={100} defaultValue={v} required />)}
            </Form></section>}
        </div>
      </>}
    </div>;
  }}</Loaded>;
}
