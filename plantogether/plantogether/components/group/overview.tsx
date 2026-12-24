'use client';
import Link from 'next/link';
import { db, q } from '@/lib/supabase';
import { Loaded, useLoad } from '@/components/ui';
import { useGroup, useLive } from './context';

export function Overview() {
  const { g, members, me, name } = useGroup();
  const viewer = me.role === 'viewer';
  const load = useLoad(async () => {
    const count = async (t: string) => (await db().from(t).select('*', { count: 'exact', head: true }).eq('group_id', g.id)).count ?? 0;
    const [feed, decisions, availability, polls, options] = await Promise.all([
      q<any[]>(db().from('activity_logs').select().eq('group_id', g.id).order('created_at', { ascending: false }).limit(20)),
      q<any[]>(db().from('decisions').select('id,note,plan_options(title,option_date)').eq('group_id', g.id)),
      count('availability'), count('polls'), count('plan_options'),
    ]);
    return { feed, decisions, availability, polls, options };
  }, [g.id]);
  useLive(['activity_logs'], g.id, load.reload);
  return <Loaded load={load}>{d => {
    const steps: [boolean, string, string][] = [[members.length > 1, 'Invite your people', 'members'], [d.availability > 0, 'Mark availability', 'availability'],
      [d.options > 1, 'Suggest options to compare', 'compare'], [d.polls > 0, 'Vote', 'polls'], [d.decisions.length > 0, 'Decide', 'compare']];
    return <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        {!viewer && <section className="card"><h2 className="mb-3 font-semibold">From idea to plan</h2><ol className="space-y-2">{steps.map(([done, label, tab], i) =>
          <li key={label}><Link href={`?tab=${tab}`} className="flex items-center gap-3 text-sm"><span className={`grid size-6 place-items-center rounded-full text-xs font-bold ${done ? 'bg-mint text-white' : 'bg-slate-100'}`}>{done ? '✓' : i + 1}</span>{label}</Link></li>)}</ol></section>}
        <section className="card"><h2 className="mb-2 font-semibold">Approved plans</h2>{d.decisions.length ? d.decisions.map(x => <Link key={x.id} href="?tab=itinerary" className="block py-1 text-sm">✅ {x.plan_options?.title} <span className="text-muted">{x.plan_options?.option_date}</span></Link>) : <p className="text-sm text-muted">Nothing decided yet.</p>}</section>
      </div>
      {!viewer && <section className="card"><h2 className="mb-3 font-semibold">Activity</h2>{d.feed.length ? <ul className="space-y-2 text-sm">{d.feed.map(a =>
        <li key={a.id}><b>{name(a.user_id)}</b> {a.text}<span className="block text-xs text-muted">{new Date(a.created_at).toLocaleString()}</span></li>)}</ul> : <p className="text-sm text-muted">Quiet so far.</p>}</section>}
    </div>;
  }}</Loaded>;
}
