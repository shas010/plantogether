'use client';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { motion } from 'framer-motion';
import { db, q, uid } from '@/lib/supabase';
import { Loaded, Title, useLoad } from '@/components/ui';
import { GroupCtx, rank, type Member } from '@/components/group/context';
import { Overview } from '@/components/group/overview';
import { Members, GroupSettings } from '@/components/group/members';
import { Availability } from '@/components/group/availability';
import { Preferences, Budget } from '@/components/group/preferences';
import { Polls } from '@/components/group/polls';
import { Compare } from '@/components/group/compare';
import { Assistant } from '@/components/group/assistant';
import { Itinerary } from '@/components/group/itinerary';
import { Expenses } from '@/components/group/expenses';
import { Chat } from '@/components/group/chat';

// [key, label, component, minimum role]
const tabs = [['overview', 'Overview', Overview, 0], ['members', 'Members', Members, 0], ['availability', 'Availability', Availability, 1], ['preferences', 'Preferences', Preferences, 1],
  ['budget', 'Budget match', Budget, 1], ['polls', 'Polls', Polls, 1], ['compare', 'Compare plans', Compare, 1], ['ai', 'Ask AI', Assistant, 1], ['itinerary', 'Itinerary', Itinerary, 0],
  ['expenses', 'Expenses', Expenses, 1], ['chat', 'Discussion', Chat, 1], ['settings', 'Permissions', GroupSettings, 1]] as const;

function Group() {
  const { id } = useParams<{ id: string }>();
  const wanted = useSearchParams().get('tab') ?? 'overview';
  const load = useLoad(async () => {
    const me = await uid();
    const [g, members, s] = await Promise.all([
      q<any>(db().from('groups').select().eq('id', id).maybeSingle()),
      q<Member[]>(db().from('group_members').select('user_id,role,profiles(name,username,avatar_url)').eq('group_id', id).order('joined_at')),
      q<any>(db().from('user_settings').select('time_zone,onboarded').eq('user_id', me).single()),
    ]);
    if (!g) throw new Error('This group does not exist or you do not have access.');
    return { g, members, me: members.find(m => m.user_id === me)!, tz: s.onboarded ? s.time_zone : Intl.DateTimeFormat().resolvedOptions().timeZone };
  }, [id]);
  return <Loaded load={load}>{d => {
    const mine = rank[d.me.role];
    const allowed = tabs.filter(t => mine >= t[3]);
    const [key, , View] = allowed.find(t => t[0] === wanted) ?? allowed[0];
    const can = (action: string) => (action === 'view_results' || !d.g.archived) && mine >= Math.max(1, rank[(d.g.permissions[action] ?? 'member') as keyof typeof rank]);
    return <GroupCtx.Provider value={{ ...d, voters: d.members.filter(m => m.role !== 'viewer'), can, reload: load.reload, name: u => d.members.find(m => m.user_id === u)?.profiles.name ?? 'Former member' }}>
      <Title sub={d.g.description}>{d.g.icon} {d.g.name} {d.g.archived && <span className="chip">Archived, read only</span>}</Title>
      <nav className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
        {allowed.map(([k, label]) => <Link key={k} href={`?tab=${k}`} aria-current={k === key ? 'page' : undefined} ref={k === key ? el => el?.scrollIntoView({ inline: 'center', block: 'nearest' }) : undefined} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${k === key ? 'bg-brand text-white' : 'bg-white text-muted hover:bg-sky'}`}>{label}</Link>)}
      </nav>
      <motion.div key={key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}><View /></motion.div>
    </GroupCtx.Provider>;
  }}</Loaded>;
}
export default function Page() { return <Suspense><Group /></Suspense>; }
