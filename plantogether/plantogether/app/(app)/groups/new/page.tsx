'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { categories, currencies } from '@/lib/constants';
import { db, q } from '@/lib/supabase';
import { Field, Form, Input, Select, Title, num } from '@/components/ui';
export default function NewGroup() {
  const router = useRouter();
  const [category, setCategory] = useState('custom');
  useEffect(() => { const c = new URLSearchParams(location.search).get('category'); if (categories.some(x => x[0] === c)) setCategory(c!); }, []);
  return <div className="mx-auto max-w-xl"><Title sub="You can invite people right after.">Create a group</Title><div className="card">
    <Form submit="Create group" onSubmit={async v => {
      const id = await q<string>(db().rpc('create_group', { p: { ...v, max_members: num(v.max_members) } }));
      router.push(`/groups/${id}?tab=members`);
    }}>
      <Input label="Group name" name="name" required minLength={2} maxLength={80} />
      <Field label="Description"><textarea className="input" name="description" maxLength={500} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Select label="Icon" name="icon" options={['✨', '🧳', '🏖️', '⛰️', '🎉', '🎂', '🍜', '🎓', '🏡', '💼', '⚽', '🎬']} />
        <Select label="Category" name="category" options={categories} value={category} onChange={e => setCategory(e.target.value)} />
        <Select label="Visibility" name="visibility" options={[['private', 'Private'], ['invite_only', 'Invite-only']]} />
        <Select label="Budget currency" name="currency" options={currencies} />
        <Input label="Max members (optional)" name="max_members" type="number" min={2} max={500} />
        <Input label="Location (optional)" name="location" />
      </div>
    </Form>
  </div></div>;
}
