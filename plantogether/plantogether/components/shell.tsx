'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, Bell, CalendarDays, Compass, Home, LogOut, Plus, Settings, User, Users } from 'lucide-react';
import { db, q, uid } from '@/lib/supabase';
import { useEffect } from 'react';
import { useLoad } from './ui';

const nav = [
  ['/dashboard', 'Home', Home], ['/groups', 'My Groups', Users], ['/discover', 'Discover', Compass], ['/calendar', 'Calendar', CalendarDays],
  ['/notifications', 'Notifications', Bell], ['/activity', 'Activity', Activity], ['/profile', 'Profile', User], ['/settings', 'Settings', Settings],
] as const;

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const unread = useLoad(async () => (await db().from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)).count ?? 0, [path]);
  useEffect(() => {
    let channel: ReturnType<ReturnType<typeof db>['channel']> | undefined, gone = false;
    (async () => {
      await q(db().rpc('refresh_reminders')).catch(() => {});
      const me = await uid();
      if (gone) return;
      channel = db().channel('me').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${me}` }, payload => {
        unread.reload();
        const n = payload.new as { title: string };
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) new Notification('PlanTogether', { body: n.title });
      }).subscribe();
    })();
    return () => { gone = true; if (channel) db().removeChannel(channel); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const link = ([href, label, Icon]: (typeof nav)[number]) => (
    <Link key={href} href={href} aria-current={path.startsWith(href) ? 'page' : undefined}
      className={`flex shrink-0 items-center gap-1 rounded-xl p-2 md:gap-3 md:px-3 text-sm font-medium transition ${path.startsWith(href) ? 'bg-sky text-brand' : 'text-muted hover:bg-slate-100'}`}>
      <Icon size={18} /><span className="max-lg:sr-only">{label}</span>
      {href === '/notifications' && !!unread.data && <span className="rounded-full bg-coral px-1.5 text-xs text-white">{unread.data}</span>}
    </Link>
  );
  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 z-20 border-slate-200 bg-white max-md:border-b md:flex md:h-screen md:w-20 md:flex-col md:border-r md:p-3 lg:w-60">
        <div className="flex items-center justify-between p-3 md:p-2">
          <Link href="/dashboard" className="text-lg font-extrabold text-brand"><span className="md:max-lg:hidden">PlanTogether</span><span className="hidden md:max-lg:inline">PT</span></Link>
          <Link href="/groups/new" className="btn md:hidden"><Plus size={16} />New plan</Link>
        </div>
        <Link href="/groups/new" className="btn my-3 max-md:hidden" aria-label="Create new plan"><Plus size={16} /><span className="max-lg:sr-only">Create New Plan</span></Link>
        <nav className="flex justify-between overflow-x-auto px-2 pb-2 md:flex-col md:justify-start md:gap-1 md:px-0">{nav.map(link)}</nav>
        <button className="mt-auto flex items-center gap-3 px-3 py-2 text-sm text-muted max-md:hidden" onClick={async () => { await db().auth.signOut(); router.push('/'); router.refresh(); }}>
          <LogOut size={18} /><span className="max-lg:sr-only">Sign out</span>
        </button>
      </aside>
      <main className="mx-auto w-full max-w-6xl min-w-0 p-4 md:p-8">{children}</main>
    </div>
  );
}
