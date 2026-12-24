'use client';
import { useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import { useState } from 'react';
import { categories } from '@/lib/constants';
import { db, q, uid } from '@/lib/supabase';
import { Avatar, Check, Empty, Field, Form, Input, Loaded, Select, num, useAction, useLoad } from '@/components/ui';
import { rank, useGroup } from './context';

const link = (token: string) => `${location.origin}/invite/${token}`;

export function Members() {
  const { g, members, me, can, reload, name } = useGroup();
  const router = useRouter();
  const a = useAction();
  const [qr, setQr] = useState<{ id: string; src: string }>();
  const load = useLoad(async () => ({
    invites: can('invite') ? await q<any[]>(db().from('group_invitations').select().eq('group_id', g.id).eq('revoked', false).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })) : [],
    requests: rank[me.role] >= 2 ? await q<any[]>(db().from('join_requests').select('user_id,profiles(name)').eq('group_id', g.id)) : [],
  }), [g.id]);
  const act = (fn: () => PromiseLike<any>, ok = '') => a.run(async () => { await q(fn()); reload(); await load.reload(); }, ok);
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="card"><h2 className="mb-3 font-semibold">{members.length} member{members.length > 1 ? 's' : ''}</h2>{a.note}
      <ul className="divide-y divide-slate-100">{members.map(m => <li key={m.user_id} className="flex flex-wrap items-center gap-2 py-2">
        <Avatar name={m.profiles.name} url={m.profiles.avatar_url} /><span className="mr-auto text-sm font-medium">{m.profiles.name}{m.profiles.username && <span className="text-muted"> @{m.profiles.username}</span>}</span>
        {me.role === 'owner' && m.user_id !== me.user_id ? <>
          <select aria-label={`Role of ${m.profiles.name}`} className="input !w-auto" value={m.role} onChange={e => act(() => db().rpc('set_role', { g: g.id, u: m.user_id, r: e.target.value }))}>{['admin', 'member', 'viewer'].map(r => <option key={r}>{r}</option>)}</select>
          <button className="text-xs text-brand" onClick={() => confirm(`Make ${m.profiles.name} the owner? You become an admin.`) && act(() => db().rpc('transfer_ownership', { g: g.id, u: m.user_id }))}>Make owner</button>
        </> : <span className="chip">{m.role}</span>}
        {m.user_id !== me.user_id && rank[me.role] >= 2 && rank[me.role] > rank[m.role] && <button className="text-xs text-rose-600" onClick={() => confirm(`Remove ${m.profiles.name}?`) && act(() => db().rpc('remove_member', { g: g.id, u: m.user_id }))}>Remove</button>}
      </li>)}</ul>
      {me.role !== 'owner' && <button className="btn btn-danger mt-3" onClick={async () => confirm('Leave this group?') && await a.run(async () => { await q(db().rpc('remove_member', { g: g.id, u: await uid() })); router.push('/groups'); })}>Leave group</button>}
    </section>
    <div className="space-y-4">
      {!!load.data?.requests.length && <section className="card"><h2 className="mb-2 font-semibold">Join requests</h2>{load.data.requests.map(r => <div key={r.user_id} className="flex items-center gap-2 py-1 text-sm">
        <span className="mr-auto">{r.profiles?.name ?? name(r.user_id)}</span>
        <button className="btn" onClick={() => act(() => db().rpc('answer_join_request', { g: g.id, u: r.user_id, approve: true }))}>Approve</button>
        <button className="btn btn-ghost" onClick={() => act(() => db().rpc('answer_join_request', { g: g.id, u: r.user_id, approve: false }))}>Decline</button></div>)}</section>}
      {can('invite') ? <section className="card"><h2 className="mb-3 font-semibold">Invite people</h2>
        <Form submit="Create invitation" reset onSubmit={async v => {
          const row = await q<any>(db().from('group_invitations').insert({ group_id: g.id, email: v.email.trim().toLowerCase() || null, role: v.role,
            requires_approval: v.approval === 'on', expires_at: new Date(Date.now() + Number(v.days) * 864e5 - 60000).toISOString() }).select().single());
          await load.reload();
          if (row.email) {
            const r = await fetch('/api/invite-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: row.id }) });
            if (!r.ok) throw new Error((await r.json()).error + ' The invitation was created; copy its link below.');
          }
        }} success="Invitation ready.">
          <Input label="Email (leave empty for a shareable link)" name="email" type="email" />
          <div className="grid grid-cols-2 gap-3"><Select label="Joins as" name="role" options={me.role === 'owner' ? ['member', 'viewer', 'admin'] : ['member', 'viewer']} /><Select label="Expires in" name="days" options={[['7', '7 days'], ['1', '1 day'], ['30', '30 days']]} /></div>
          <Check label="Require approval before joining" name="approval" />
        </Form>
        <ul className="mt-4 space-y-2">{load.data?.invites.map(i => <li key={i.id} className="rounded-xl bg-slate-50 p-3 text-sm">
          <b>{i.email ?? 'Shareable link'}</b> · {i.role} · expires {new Date(i.expires_at).toLocaleDateString()}
          <div className="mt-2 flex flex-wrap gap-2">
            <button className="btn btn-ghost" onClick={() => a.run(() => navigator.clipboard.writeText(link(i.token)), 'Link copied.')}>Copy link</button>
            <button className="btn btn-ghost" onClick={async () => setQr(qr?.id === i.id ? undefined : { id: i.id, src: await QRCode.toDataURL(link(i.token), { width: 220 }) })}>QR code</button>
            <button className="btn btn-danger" onClick={() => act(() => db().from('group_invitations').update({ revoked: true }).eq('id', i.id))}>Revoke</button>
          </div>
          {qr?.id === i.id && <img className="mt-2" src={qr!.src} alt="QR code for this invitation link" />}
        </li>)}</ul>
      </section> : <Empty>Only admins can invite people to this group.</Empty>}
    </div>
  </div>;
}

export function GroupSettings() {
  const { g, me, reload } = useGroup();
  const router = useRouter();
  const a = useAction();
  if (rank[me.role] < 2) return <Empty>Only admins and the owner can manage this group.</Empty>;
  const roles: [string, string][] = [['member', 'All members'], ['admin', 'Admins and owner'], ['owner', 'Owner only']];
  const update = (patch: object) => q(db().from('groups').update(patch).eq('id', g.id)).then(reload);
  const perms = [['invite', 'Who can invite'], ['create_poll', 'Who can create polls'], ['edit_itinerary', 'Who can edit itineraries'], ['view_results', 'Who can see voting results'], ['finalise', 'Who can finalise decisions'], ['suggest', 'Who can suggest plans and options']];
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="card"><h2 className="mb-3 font-semibold">Group details</h2>
      <Form submit="Save details" success="Saved." onSubmit={v => update({ ...v, max_members: num(v.max_members), description: v.description || null, location: v.location || null })}>
        <Input label="Name" name="name" defaultValue={g.name} required />
        <Field label="Description"><textarea className="input" name="description" defaultValue={g.description ?? ''} /></Field>
        <Select label="Category" name="category" options={categories} defaultValue={g.category} />
        <Select label="Visibility" name="visibility" options={[['private', 'Private'], ['invite_only', 'Invite-only']]} defaultValue={g.visibility} />
        <Input label="Icon" name="icon" defaultValue={g.icon} maxLength={4} />
        <Input label="Location" name="location" defaultValue={g.location ?? ''} />
        <Input label="Max members" name="max_members" type="number" min={2} defaultValue={g.max_members ?? ''} />
      </Form></section>
    {me.role === 'owner' && <div className="space-y-4">
      <section className="card"><h2 className="mb-3 font-semibold">Permissions</h2>
        <Form submit="Save permissions" success="Saved." onSubmit={v => update({ permissions: { ...Object.fromEntries(perms.map(([k]) => [k, v[k]])), anonymous_allowed: v.anonymous === 'on' } })}>
          {perms.map(([k, label]) => <Select key={k} label={label} name={k} options={roles} defaultValue={g.permissions[k]} />)}
          <Check label="Allow anonymous polls" name="anonymous" defaultChecked={g.permissions.anonymous_allowed} />
        </Form></section>
      <section className="card space-y-2"><h2 className="font-semibold">Danger zone</h2>{a.note}
        <button className="btn btn-ghost mr-2" onClick={() => a.run(() => update({ archived: !g.archived }))}>{g.archived ? 'Restore group' : 'Archive group'}</button>
        <button className="btn btn-danger" onClick={() => prompt(`Type "${g.name}" to delete this group for everyone.`) === g.name && a.run(async () => { await q(db().from('groups').delete().eq('id', g.id)); router.push('/groups'); })}>Delete group</button>
      </section>
    </div>}
  </div>;
}
