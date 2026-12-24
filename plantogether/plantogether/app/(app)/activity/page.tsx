'use client';
import Link from 'next/link';
import { db, q } from '@/lib/supabase';
import { Empty, Loaded, Title, useLoad } from '@/components/ui';
export default function Activity() {
  const load = useLoad(() => q<any[]>(db().from('activity_logs').select('*, groups(name,icon), profiles(name)').order('created_at', { ascending: false }).limit(60)), []);
  return <><Title sub="Recent changes across your groups. Open a group to chat.">Activity</Title>
    <Loaded load={load}>{list => list.length ? <ul className="card divide-y divide-slate-100">{list.map(a => <li key={a.id} className="py-2 text-sm"><Link href={`/groups/${a.group_id}`}><b>{a.profiles?.name ?? 'Former member'}</b> {a.text}<span className="block text-xs text-muted">{a.groups.icon} {a.groups.name} · {new Date(a.created_at).toLocaleString()}</span></Link></li>)}</ul> : <Empty>Nothing has happened yet.</Empty>}</Loaded></>;
}
