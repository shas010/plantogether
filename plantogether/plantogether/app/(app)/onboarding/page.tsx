'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProfileForm } from '@/components/profile-form';
import { Title } from '@/components/ui';
export default function Onboarding() {
  const router = useRouter();
  return <div className="mx-auto max-w-xl"><Title sub="Only your name is needed. Everything else can wait." action={<Link className="btn btn-ghost" href="/dashboard">Skip for now</Link>}>Set up your profile</Title>
    <div className="card"><ProfileForm submit="Finish setup" onDone={() => router.push('/dashboard')} /></div></div>;
}
