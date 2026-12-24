'use client';
import { useRouter } from 'next/navigation';
import { db, q } from '@/lib/supabase';
import { Empty, Loaded, Title, useLoad } from '@/components/ui';
export default function Notifications() {
  const router = useRouter();
  const load = useLoad(() => q<any[]>(db().from('notifications').select().order('created_at', { ascending: false }).limit(100)), []);
  const read = async (id?: string) => {
    const u = db().from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    await q(id ? u.eq('id', id) : u);
    await load.reload();
  };
  return <><Title action={<button className="btn btn-ghost" onClick={() => read()}>Mark all read</button>}>Notifications</Title>
    <Loaded load={load}>{list => list.length ? <ul className="space-y-2">{list.map(n => <li key={n.id}><button onClick={async () => { await read(n.id); router.push(n.link); }} className={`card w-full !p-4 text-left text-sm ${n.read_at ? 'opacity-60' : 'border-brand/40'}`}>{n.title}<span className="block text-xs text-muted">{new Date(n.created_at).toLocaleString()}</span></button></li>)}</ul> : <Empty>No notifications yet.</Empty>}</Loaded></>;
}
