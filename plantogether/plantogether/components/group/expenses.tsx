'use client';
import { useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db, q } from '@/lib/supabase';
import { Empty, Form, Input, Loaded, Select, money, num, useAction, useLoad } from '@/components/ui';
import { useGroup } from './context';

const cats = ['travel', 'accommodation', 'food', 'activities', 'shopping', 'misc'];

export function Expenses() {
  const { g, me, voters, name, reload } = useGroup();
  const a = useAction();
  const [editing, setEditing] = useState<any>(null);
  const load = useLoad(() => q<any[]>(db().from('expenses').select().eq('group_id', g.id).order('created_at', { ascending: false })), [g.id]);
  const m = (n: number) => money(n, g.currency);
  const ro = me.role === 'viewer' || g.archived;
  return <Loaded load={load}>{rows => {
    const spent = rows.reduce((s, r) => s + Number(r.actual ?? 0), 0);
    const estimated = rows.reduce((s, r) => s + Number(r.estimated), 0);
    const chart = cats.map(c => ({ c, Estimated: rows.filter(r => r.category === c).reduce((s, r) => s + Number(r.estimated), 0), Actual: rows.filter(r => r.category === c).reduce((s, r) => s + Number(r.actual ?? 0), 0) }));
    return <div className="space-y-4">
      <p className="text-sm text-muted">For planning and tracking only. PlanTogether never moves money or asks for payment details.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{[['Total budget', g.total_budget == null ? 'Not set' : m(g.total_budget)], ['Estimated', m(estimated)], ['Spent', m(spent)], ['Remaining', g.total_budget == null ? '–' : m(g.total_budget - spent)]].map(([k, v]) => <div key={k} className="card !p-3"><p className="text-xs text-muted">{k}</p><p className="text-lg font-bold">{v}</p></div>)}</div>
      {me.role !== 'viewer' && (me.role === 'owner' || me.role === 'admin') && !g.archived && <Form submit="Set total budget" className="flex flex-wrap items-center gap-2" onSubmit={async v => { await q(db().from('groups').update({ total_budget: num(v.total) }).eq('id', g.id)); reload(); }}>
        <input className="input max-w-48" name="total" type="number" min={0} defaultValue={g.total_budget ?? ''} aria-label="Total budget" /></Form>}
      <section className="card h-72"><ResponsiveContainer><BarChart data={chart}><XAxis dataKey="c" fontSize={11} /><YAxis fontSize={11} width={50} /><Tooltip formatter={(v: any) => m(Number(v))} /><Bar dataKey="Estimated" fill="#c4b5fd" radius={4} /><Bar dataKey="Actual" fill="#5446e8" radius={4} /></BarChart></ResponsiveContainer></section>
      <div className="grid gap-4 lg:grid-cols-2">
        {!ro && <section className="card"><h2 className="mb-3 font-semibold">{editing ? 'Edit expense' : 'Add expense'}</h2>
          <Form key={editing?.id ?? 'new'} submit={editing ? 'Save expense' : 'Add expense'} reset={!editing} onSubmit={async v => {
            const row = { group_id: g.id, title: v.title, category: v.category, estimated: num(v.estimated) ?? 0, actual: num(v.actual), member_id: v.member || null };
            await q(editing ? db().from('expenses').update(row).eq('id', editing.id) : db().from('expenses').insert(row));
            setEditing(null); await load.reload();
          }}>
            <Input label="What" name="title" required defaultValue={editing?.title} />
            <Select label="Category" name="category" options={cats} defaultValue={editing?.category} />
            <div className="grid grid-cols-2 gap-3"><Input label="Estimated" name="estimated" type="number" min={0} step="0.01" defaultValue={editing?.estimated} /><Input label="Actual" name="actual" type="number" min={0} step="0.01" defaultValue={editing?.actual ?? ''} /></div>
            <Select label="Paid by / assigned to" name="member" defaultValue={editing?.member_id ?? ''} options={[['', 'Unassigned'], ...voters.map(x => [x.user_id, x.profiles.name] as [string, string])]} />
          </Form>{editing && <button className="mt-2 text-sm text-brand" onClick={() => setEditing(null)}>Cancel</button>}</section>}
        <section className="card"><h2 className="mb-2 font-semibold">Expenses</h2>{a.note}{rows.length ? rows.map(r => <div key={r.id} className="flex items-center gap-2 border-b border-slate-100 py-2 text-sm">
          <div className="mr-auto">{r.title}<span className="block text-xs text-muted">{r.category} · {r.member_id ? name(r.member_id) : 'unassigned'}</span></div>
          <div className="text-right">{m(r.actual ?? r.estimated)}<span className="block text-xs text-muted">{r.actual == null ? 'estimate' : 'actual'}</span></div>
          {!ro && <><button className="text-xs text-brand" onClick={() => setEditing(r)}>Edit</button><button className="text-xs text-rose-600" onClick={() => confirm('Delete this expense?') && a.run(async () => { await q(db().from('expenses').delete().eq('id', r.id)); await load.reload(); })}>Delete</button></>}
        </div>) : <Empty>No expenses yet.</Empty>}
          {!!rows.length && <><h3 className="mt-3 text-sm font-semibold">Individual contributions (actual)</h3>{voters.map(x => <p key={x.user_id} className="flex justify-between text-sm"><span>{x.profiles.name}</span><span>{m(rows.filter(r => r.member_id === x.user_id).reduce((s, r) => s + Number(r.actual ?? 0), 0))}</span></p>)}</>}
        </section>
      </div>
    </div>;
  }}</Loaded>;
}
