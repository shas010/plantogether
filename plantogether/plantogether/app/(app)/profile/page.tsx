'use client';
import Link from 'next/link';
import { db, q, uid } from '@/lib/supabase';
import { Avatar, Loaded, Title, useLoad } from '@/components/ui';
export default function Profile() {
  const load = useLoad(async () => {
    const id = await uid();
    const [p, d, groups] = await Promise.all([
      q<any>(db().from('profiles').select().eq('id', id).single()),
      q<any>(db().from('profile_details').select().eq('user_id', id).single()),
      q<any[]>(db().from('groups').select('id,name,icon')),
    ]);
    return { p, d, groups };
  }, []);
  return <><Title action={<Link className="btn" href="/settings">Edit profile</Link>}>Profile</Title><Loaded load={load}>{({ p, d, groups }) => <div className="card max-w-xl space-y-3">
    <div className="flex items-center gap-3"><Avatar name={p.name} url={p.avatar_url} /><div><h2 className="font-bold">{p.name}</h2><p className="text-sm text-muted">{p.username ? '@' + p.username : 'No username yet'}</p></div></div>
    <p className="text-sm">{d.bio || 'No bio yet.'}</p>
    <div className="flex flex-wrap gap-1">{d.interests.map((i: string) => <span className="chip" key={i}>{i}</span>)}</div>
    <h3 className="font-semibold">Groups</h3><div className="flex flex-wrap gap-2">{groups.map(g => <Link key={g.id} className="chip" href={`/groups/${g.id}`}>{g.icon} {g.name}</Link>)}</div>
  </div>}</Loaded></>;
}
