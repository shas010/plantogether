'use client';
import { db, q, uid } from '@/lib/supabase';
import { download } from '@/components/group/itinerary';
import { ProfileForm } from '@/components/profile-form';
import { Check, Form, Input, Loaded, Title, useAction, useLoad } from '@/components/ui';

const kinds = [['invite', 'Invitations'], ['poll', 'New polls'], ['deadline', 'Voting deadlines'], ['mention', 'Mentions'], ['plan', 'Plan changes'], ['decision', 'Final decisions'], ['event', 'Upcoming events']];

export default function Settings() {
  const a = useAction();
  const load = useLoad(async () => ({
    s: await q<any>(db().from('user_settings').select('notify').eq('user_id', await uid()).single()),
    providers: ((await db().auth.getUser()).data.user?.identities ?? []).map(i => i.provider),
  }), []);
  return <><Title>Settings</Title><div className="grid gap-4 lg:grid-cols-2">
    <section className="card"><h2 className="mb-3 font-semibold">Edit profile and privacy</h2><ProfileForm /></section>
    <div className="space-y-4">
      <section className="card"><h2 className="mb-3 font-semibold">Notifications</h2><Loaded load={load}>{({ s }) => <Form submit="Save preferences" success="Saved." onSubmit={async v => {
        await q(db().from('user_settings').update({ notify: Object.fromEntries(kinds.map(([k]) => [k, v[k] === 'on'])) }).eq('user_id', await uid()));
      }}>{kinds.map(([k, label]) => <Check key={k} name={k} label={label} defaultChecked={s.notify[k] !== false} />)}</Form>}</Loaded>
        <button className="btn btn-ghost mt-3" onClick={() => a.run(async () => { if (typeof Notification === 'undefined' || await Notification.requestPermission() !== 'granted') throw new Error('Browser notifications are not allowed.'); }, 'Alerts will appear while PlanTogether is open in a background tab.')}>Enable browser alerts</button></section>
      <section className="card"><h2 className="mb-3 font-semibold">Password and security</h2>
        <Form submit="Change password" reset success="Password changed." onSubmit={async v => { await q(db().auth.updateUser({ password: v.password })); }}><Input label="New password" name="password" type="password" minLength={8} required autoComplete="new-password" /></Form>
        <p className="mt-3 text-sm text-muted">Signed in with: {load.data?.providers.join(', ')}</p>
        <button className="btn btn-ghost mt-2 mr-2" onClick={async () => { await db().auth.signOut({ scope: 'local' }); location.assign('/login'); }}>Sign out</button>
        <button className="btn btn-ghost mt-2" onClick={() => a.run(async () => { await q(db().auth.signOut({ scope: 'global' }).then(r => ({ data: null, ...r }))); location.assign('/login'); })}>Sign out on all devices</button></section>
      <section className="card space-y-2"><h2 className="font-semibold">Your data</h2>{a.note}
        <button className="btn btn-ghost mr-2" onClick={() => a.run(async () => download('plantogether-data.json', JSON.stringify(await q(db().rpc('export_my_data')), null, 2), 'application/json'))}>Download my data</button>
        <button className="btn btn-danger" onClick={() => prompt('This permanently deletes your account. Type DELETE to confirm.') === 'DELETE' && a.run(async () => { await q(db().rpc('delete_account')); await db().auth.signOut({ scope: 'local' }); location.assign('/'); })}>Delete account</button></section>
    </div>
  </div></>;
}
