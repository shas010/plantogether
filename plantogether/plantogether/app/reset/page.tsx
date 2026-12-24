'use client';
import { useRouter } from 'next/navigation';
import { Form, Input } from '@/components/ui';
import { db, q } from '@/lib/supabase';
export default function Reset() {
  const router = useRouter();
  return <main className="grid min-h-screen place-items-center p-4"><div className="card w-full max-w-sm"><h1 className="mb-3 text-xl font-bold">Choose a new password</h1>
    <Form submit="Save password" onSubmit={async v => { await q(db().auth.updateUser({ password: v.password })); router.push('/dashboard'); }}>
      <Input label="New password" name="password" type="password" minLength={8} required autoComplete="new-password" />
    </Form></div></main>;
}
