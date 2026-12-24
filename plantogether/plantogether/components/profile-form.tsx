'use client';
import { db, q, uid } from '@/lib/supabase';
import { currencies, interests } from '@/lib/constants';
import { Check, Field, Form, Input, Loaded, Select, useLoad } from './ui';

export function ProfileForm({ onDone, submit = 'Save' }: { onDone?: () => void; submit?: string }) {
  const load = useLoad(async () => {
    const id = await uid();
    const [p, d, s] = await Promise.all([q(db().from('profiles').select().eq('id', id).single()), q(db().from('profile_details').select().eq('user_id', id).single()), q(db().from('user_settings').select().eq('user_id', id).single())]);
    return { id, p, d, s };
  }, []);
  return <Loaded load={load}>{({ id, p, d, s }) => (
    <Form submit={submit} success="Saved." onSubmit={async (v, fd) => {
      let avatar_url = p.avatar_url;
      const file = fd.get('avatar') as File;
      if (file?.size) {
        if (file.size > 2 * 1024 * 1024) throw new Error('Picture must be under 2 MB');
        const path = `${id}/${Date.now()}.${file.type.split('/')[1]}`;
        await q(db().storage.from('avatars').upload(path, file));
        avatar_url = db().storage.from('avatars').getPublicUrl(path).data.publicUrl;
      }
      new Intl.DateTimeFormat('en', { timeZone: v.time_zone }); // throws on an unknown zone
      await q(db().from('profiles').update({ name: v.name.trim(), username: v.username?.trim().toLowerCase() || null, avatar_url,
        profile_visibility: v.profile_visibility }).eq('id', id));
      await q(db().from('profile_details').update({ bio: v.bio || null, interests: fd.getAll('interests') }).eq('user_id', id));
      await q(db().from('user_settings').update({ location: v.location || null, time_zone: v.time_zone, currency: v.currency, planning_style: v.planning_style || null, onboarded: true }).eq('user_id', id));
      onDone?.();
    }}>
      <Input label="Name" name="name" defaultValue={p.name} required maxLength={80} />
      <Input label="Username (lets others @mention you)" name="username" defaultValue={p.username ?? ''} pattern="[a-zA-Z0-9_]{3,24}" />
      <Field label="Profile picture (optional)"><input className="input" type="file" name="avatar" accept="image/png,image/jpeg,image/webp" /></Field>
      <Field label="Short bio (optional)"><textarea className="input" name="bio" maxLength={300} defaultValue={d.bio ?? ''} /></Field>
      <Input label="Location (optional)" name="location" defaultValue={s.location ?? ''} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Time zone" name="time_zone" required defaultValue={s.onboarded ? s.time_zone : Intl.DateTimeFormat().resolvedOptions().timeZone} />
        <Select label="Preferred currency" name="currency" options={currencies} defaultValue={s.currency} />
      </div>
      <Field label="Interests"><div className="flex flex-wrap gap-3 font-normal">{interests.map(i => <Check key={i} label={i} name="interests" value={i} defaultChecked={d.interests.includes(i)} />)}</div></Field>
      <Select label="How do you like to plan?" name="planning_style" defaultValue={s.planning_style ?? ''} options={[['', 'No preference'], ['early', 'Well in advance'], ['flexible', 'Keep it flexible'], ['spontaneous', 'Last minute']]} />
      <Select label="Who can see your profile?" name="profile_visibility" defaultValue={p.profile_visibility} options={[['groups', 'People in my groups'], ['private', 'Keep my bio and interests to myself']]} />
    </Form>
  )}</Loaded>;
}
