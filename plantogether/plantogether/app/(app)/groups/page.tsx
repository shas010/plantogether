'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { db, q } from '@/lib/supabase';
import { Empty, Loaded, Title, useLoad } from '@/components/ui';
export default function Groups() {
  const [pick, setPick] = useState('');
  useEffect(() => { setPick(new URLSearchParams(location.search).get('pick') ?? ''); }, []);
  const load = useLoad(() => q<any[]>(db().from('groups').select('*, group_members(count)').order('created_at', { ascending: false })), []);
  return <>
    <Title sub={pick ? 'Choose a group to continue.' : undefined} action={<Link className="btn" href="/groups/new">Create group</Link>}>My Groups</Title>
    <Loaded load={load}>{groups => groups.length ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{groups.map(g => (
      <Link key={g.id} href={`/groups/${g.id}${pick ? `?tab=${pick}` : ''}`} className="card transition hover:-translate-y-0.5 hover:border-brand">
        <span className="text-3xl">{g.icon}</span><h2 className="mt-2 font-semibold">{g.name}</h2><p className="line-clamp-2 text-sm text-muted">{g.description}</p>
        <span className="chip mt-3">{g.group_members[0].count} member{g.group_members[0].count === 1 ? '' : 's'}</span>{g.archived && <span className="chip mt-3 ml-1">Archived</span>}
      </Link>))}</div> : <Empty>No groups yet. Create one and invite your people.</Empty>}</Loaded>
  </>;
}
