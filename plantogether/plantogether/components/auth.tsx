'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { db, q } from '@/lib/supabase';
import { safePath } from '@/lib/path';
import { Form, Input } from './ui';

export function Auth({ mode }: { mode: 'login' | 'signup' | 'forgot' }) {
  const [next, setNext] = useState('/dashboard');
  const [linkError, setLinkError] = useState(false);
  useEffect(() => { const s = new URLSearchParams(location.search); setNext(safePath(s.get('next'))); setLinkError(s.has('error')); }, []);
  const callback = (to: string) => `${location.origin}/auth/callback?next=${encodeURIComponent(to)}`;
  const title = { login: 'Welcome back', signup: 'Create your account', forgot: 'Reset your password' }[mode];
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card w-full max-w-sm space-y-4">
        <Link href="/" className="font-extrabold text-brand">PlanTogether</Link>
        <h1 className="text-xl font-bold">{title}</h1>
        {linkError && <p className="text-sm text-rose-700">That link is invalid or has expired. Please try again.</p>}
        <Form key={mode} submit={{ login: 'Log in', signup: 'Sign up', forgot: 'Send reset link' }[mode]}
          success={mode === 'signup' ? 'Check your email to verify your account.' : mode === 'forgot' ? 'If that address has an account, a reset link is on its way.' : undefined}
          onSubmit={async v => {
            const auth = db().auth;
            if (mode === 'forgot') return void await q(auth.resetPasswordForEmail(v.email, { redirectTo: callback('/reset') }));
            if (mode === 'signup') {
              const d = await q(auth.signUp({ email: v.email, password: v.password, options: { data: { name: v.name }, emailRedirectTo: callback(next === '/dashboard' ? '/onboarding' : next) } }));
              if (d.session) location.assign(next === '/dashboard' ? '/onboarding' : next);
              return;
            }
            await q(auth.signInWithPassword({ email: v.email, password: v.password }));
            location.assign(next);
          }}>
          {mode === 'signup' && <Input label="Name" name="name" required maxLength={80} autoComplete="name" />}
          <Input label="Email" name="email" type="email" required autoComplete="email" />
          {mode !== 'forgot' && <Input label="Password" name="password" type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
        </Form>
        {mode !== 'forgot' && process.env.NEXT_PUBLIC_GOOGLE_AUTH && (
          <button className="btn btn-ghost w-full" onClick={() => db().auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callback(next) } })}>Continue with Google</button>
        )}
        <div className="flex justify-between text-sm text-brand">
          {mode === 'login' ? <><Link href={`/signup?next=${encodeURIComponent(next)}`}>Create account</Link><Link href="/forgot">Forgot password?</Link></> : <Link href={`/login?next=${encodeURIComponent(next)}`}>Back to log in</Link>}
        </div>
      </div>
    </main>
  );
}
