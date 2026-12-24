'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { Loaded, useAction, useLoad } from '@/components/ui';
export default function Invite() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const load = useLoad(() => q<any>(db().rpc('invite_preview', { t: token })), [token]);
  const a = useAction();
  const [requested, setRequested] = useState(false);
  return <main className="grid min-h-screen place-items-center p-4"><div className="w-full max-w-sm"><Loaded load={load}>{g => (
    <div className="card space-y-3 text-center">
      <div className="text-5xl">{g.icon}</div><h1 className="text-xl font-bold">Join {g.name}</h1>
      <p className="text-sm text-muted">{g.description}</p><p className="chip">{g.members} already in · you&apos;d join as {g.role}</p>
      {a.note}
      {requested ? <p className="text-sm">Request sent. You&apos;ll be notified once an admin approves it.</p> : <div className="flex justify-center gap-2">
        <button className="btn" disabled={a.busy} onClick={() => a.run(async () => {
          const r = await q<string>(db().rpc('accept_invite', { t: token }));
          if (r === 'joined') router.push(`/groups/${g.group_id}`); else setRequested(true);
        })}>{g.requires_approval ? 'Ask to join' : 'Accept'}</button>
        <button className="btn btn-ghost" disabled={a.busy} onClick={() => a.run(async () => { await q(db().rpc('reject_invite', { t: token })); router.push('/dashboard'); })}>Decline</button>
      </div>}
    </div>)}</Loaded><p className="mt-3 text-center text-sm"><Link className="text-brand" href="/dashboard">Go to dashboard</Link></p></div></main>;
}
