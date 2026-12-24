'use client';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { Loaded, Select, useAction, useLoad } from '@/components/ui';
import { useGroup } from './context';

const prompts = ['Which date works best for everyone?', "Which option fits most people's budgets?", 'What are the most popular activities?', 'What is our biggest disagreement?', 'Can you suggest a compromise?'];
const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);

export function Assistant() {
  const { g, can } = useGroup();
  const [question, setQuestion] = useState('');
  const [planId, setPlanId] = useState('');
  const [reply, setReply] = useState<any>();
  const [added, setAdded] = useState<number[]>([]);
  const a = useAction();
  const load = useLoad(async () => {
    const [plans, trips, decisions] = await Promise.all([
      q<any[]>(db().from('plans').select('id,title,status').eq('group_id', g.id)),
      q<any[]>(db().from('itineraries').select().eq('group_id', g.id)),
      q<any[]>(db().from('decisions').select('plan_id,plan_options(option_date)').eq('group_id', g.id)),
    ]);
    return { plans, trips, decisions };
  }, [g.id]);

  const ask = (mode: string, text = question) => a.run(async () => {
    setReply(undefined); setAdded([]);
    const plan = planId || load.data?.plans[0]?.id;
    const r = await fetch('/api/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ groupId: g.id, mode, question: text, planId: plan }) });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error);
    setReply({ ...data, planId: plan });
  });

  return <Loaded load={load}>{d => <div className="mx-auto max-w-2xl space-y-4">
    <section className="card space-y-3"><h2 className="font-semibold">PlanTogether AI</h2>
      <p className="text-xs text-muted">Sends group totals, options, visible poll results and preferences members chose to share to OpenAI. No names, private answers or chat messages.</p>
      {d.plans.length > 0 && <Select label="Plan" value={planId || d.plans[0].id} onChange={e => setPlanId(e.target.value)} options={d.plans.map(p => [p.id, p.title] as [string, string])} />}
      <div className="flex flex-wrap gap-2">{prompts.map(p => <button key={p} className="chip" disabled={a.busy} onClick={() => { setQuestion(p); ask('ask', p); }}>{p}</button>)}</div>
      <textarea className="input" value={question} onChange={e => setQuestion(e.target.value)} maxLength={600} aria-label="Question for the assistant" placeholder="Ask about your group's plan" />
      <div className="flex flex-wrap gap-2"><button className="btn" disabled={a.busy || !question.trim()} onClick={() => ask('ask')}>Ask</button>
        <button className="btn btn-ghost" disabled={a.busy} onClick={() => ask('summary', '')}>Summarise decision</button>
        <button className="btn btn-ghost" disabled={a.busy} onClick={() => ask('ideas')}>Suggest options</button>
        <button className="btn btn-ghost" disabled={a.busy || !d.decisions.some(x => x.plan_id === (planId || d.plans[0]?.id))} onClick={() => ask('itinerary')}>Draft itinerary</button></div>
      {a.busy && <p role="status" className="text-sm text-muted">Thinking…</p>}{a.note}
    </section>
    {reply && <section className="card space-y-3"><span className="chip">AI suggestion, verify before relying on it</span><p className="whitespace-pre-wrap text-sm">{reply.answer}</p>
      {reply.ideas?.map((idea: any, i: number) => <div key={i} className="rounded-xl border border-slate-200 p-3 text-sm"><b>{idea.title}</b><p>{idea.description}</p>
        {can('suggest') && d.plans.find(p => p.id === reply.planId)?.status === 'planning' && <button className="btn btn-ghost mt-2" disabled={added.includes(i)} onClick={() => a.run(async () => {
          await q(db().from('plan_options').insert({ plan_id: reply.planId, group_id: g.id, title: idea.title, description: idea.description, tags: idea.tags.map((t: string) => t.toLowerCase()), source: 'ai' })); setAdded(x => [...x, i]);
        })}>{added.includes(i) ? 'Added' : 'Add to comparison'}</button>}</div>)}
      {reply.items && <><ul className="text-sm">{reply.items.map((x: any, i: number) => <li key={i}>Day {x.day_number} · {x.time ?? 'any time'} · {x.title}</li>)}</ul>
        {can('edit_itinerary') && <button className="btn" disabled={added.length > 0} onClick={() => a.run(async () => {
          const trip = d.trips.find(t => t.plan_id === reply.planId);
          const start = d.decisions.find(x => x.plan_id === reply.planId)?.plan_options?.option_date;
          await q(db().from('itinerary_items').insert(reply.items.map((x: any) => ({ itinerary_id: trip.id, group_id: g.id, title: x.title, location: x.location, description: x.description, at_time: x.time, day: start ? addDays(start, x.day_number - 1) : null, ai_suggested: true }))));
          setAdded([0]);
        }, 'Added. Check the details in the Itinerary tab.')}>{added.length ? 'Added to itinerary' : 'Add all to itinerary'}</button>}</>}
    </section>}
  </div>}</Loaded>;
}
