'use client';
import Link from 'next/link';
import { db, q, uid } from '@/lib/supabase';
import { Empty, Loaded, Title, niceDay, today, useLoad } from '@/components/ui';

const actions = [['Create a group', 'custom', '👥'], ['Plan a trip', 'trip', '🧳'], ['Organise an outing', 'hangout', '🌇'], ['Create an event', 'college', '🎟️'], ['Start a group poll', 'poll', '🗳️'], ['Make a custom decision', 'decide', '🤔']];

export default function Dashboard() {
  const load = useLoad(async () => {
    const id = await uid();
    const [me, groups, invites, polls, mine, decisions, plans, notes, recent] = await Promise.all([
      q(db().from('profiles').select('name').eq('id', id).single()),
      q<any[]>(db().from('groups').select('id,name,icon').eq('archived', false)),
      q<any[]>(db().rpc('my_invitations')),
      q<any[]>(db().from('polls').select('id,question,group_id,deadline,groups(name,group_members(user_id,role))').is('closed_at', null)),
      q<any[]>(db().from('votes').select('poll_id')),
      q<any[]>(db().from('decisions').select('id,group_id,plan_options(title,option_date),plans(status)')),
      q<any[]>(db().from('plans').select('id,title,status,group_id').order('created_at', { ascending: false })),
      q<any[]>(db().from('notifications').select().is('read_at', null).order('created_at', { ascending: false }).limit(5)),
      q<any[]>(db().from('activity_logs').select('group_id').order('created_at', { ascending: false }).limit(50)),
    ]);
    const voted = new Set(mine.map(v => v.poll_id));
    const waiting = polls.filter(p => !voted.has(p.id) && (!p.deadline || Date.parse(p.deadline) > Date.now())
      && p.groups.group_members.some((m: any) => m.user_id === id && m.role !== 'viewer'));
    const active = [...new Set(recent.map(r => r.group_id))].map(g => groups.find(x => x.id === g)).filter(Boolean).slice(0, 4);
    const dated = decisions.filter(d => d.plan_options?.option_date);
    return { me, groups, invites, waiting, notes, active, plans,
      events: dated.filter(d => d.plan_options.option_date >= today()).sort((a, b) => a.plan_options.option_date.localeCompare(b.plan_options.option_date)),
      done: dated.filter(d => d.plan_options.option_date < today()) };
  }, []);

  const Box = ({ title, items, empty }: { title: string; items: [string, string, string?][]; empty: string }) => (
    <section className="card"><h2 className="mb-3 font-semibold">{title} <span className="chip">{items.length}</span></h2>
      {items.length ? <ul className="space-y-1">{items.slice(0, 5).map(([href, text, sub], i) => <li key={i}><Link href={href} className="block rounded-lg px-2 py-1.5 text-sm hover:bg-sky">{text}{sub && <span className="block text-xs text-muted">{sub}</span>}</Link></li>)}</ul> : <p className="text-sm text-muted">{empty}</p>}
    </section>
  );
  return <Loaded load={load}>{d => <>
    <Title>Hey {d.me.name.split(' ')[0]}! What are we planning today?</Title>
    <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
      {actions.map(([label, key, icon]) => <Link key={key} href={key === 'poll' || key === 'decide' ? (d.groups[0] ? '/groups?pick=polls' : '/groups/new') : `/groups/new?category=${key}`} className="card !p-3 text-center text-sm font-medium transition hover:-translate-y-0.5 hover:border-brand"><span className="mb-1 block text-2xl">{icon}</span>{label}</Link>)}
    </div>
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <Box title="Waiting for your vote" empty="You're all caught up." items={d.waiting.map(p => [`/groups/${p.group_id}?tab=polls`, p.question, p.groups.name])} />
      <Box title="Pending invitations" empty="No invitations right now." items={d.invites.map(i => [`/invite/${i.token}`, `${i.icon} ${i.name}`, `as ${i.role}`])} />
      <Box title="Upcoming events" empty="Nothing confirmed yet." items={d.events.map(e => [`/groups/${e.group_id}?tab=itinerary`, e.plan_options.title, niceDay(e.plan_options.option_date)])} />
      <Box title="Plans in progress" empty="Start a plan from any group." items={d.plans.filter(p => p.status === 'planning').map(p => [`/groups/${p.group_id}?tab=compare`, p.title])} />
      <Box title="Your groups" empty="Create your first group." items={d.groups.map(g => [`/groups/${g.id}`, `${g.icon} ${g.name}`])} />
      <Box title="Recently completed" empty="Past plans will show here." items={d.done.map(e => [`/groups/${e.group_id}?tab=itinerary`, e.plan_options.title, niceDay(e.plan_options.option_date)])} />
      <Box title="Notifications" empty="Nothing new." items={d.notes.map(n => [n.link, n.title])} />
      <Box title="Recently active groups" empty="Activity appears here." items={d.active.map((g: any) => [`/groups/${g.id}`, `${g.icon} ${g.name}`])} />
      <section className="card"><h2 className="mb-3 font-semibold">Next 14 days</h2>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">{Array.from({ length: 14 }, (_, i) => {
          const day = new Intl.DateTimeFormat('en-CA').format(Date.now() + i * 864e5);
          const busy = d.events.some(e => e.plan_options.option_date === day);
          return <Link href="/calendar" key={day} className={`rounded-lg py-2 ${busy ? 'bg-coral font-bold text-white' : 'bg-slate-50'}`} aria-label={`${niceDay(day)}${busy ? ', has an event' : ''}`}>{Number(day.slice(8))}</Link>;
        })}</div>
      </section>
    </div>
    {!d.groups.length && <div className="mt-6"><Empty>Start by creating a group, then share its invite link.</Empty></div>}
  </>}</Loaded>;
}
