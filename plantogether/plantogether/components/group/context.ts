'use client';
import { createContext, useContext, useEffect, useRef } from 'react';
import { db } from '@/lib/supabase';

export type Member = { user_id: string; role: 'owner' | 'admin' | 'member' | 'viewer'; profiles: { name: string; username: string | null; avatar_url: string | null } };
export type Ctx = { g: any; members: Member[]; voters: Member[]; me: Member; tz: string; reload: () => void; can: (action: string) => boolean; name: (id?: string | null) => string };
export const GroupCtx = createContext<Ctx>(null!);
export const useGroup = () => useContext(GroupCtx);
export const rank = { viewer: 0, member: 1, admin: 2, owner: 3 } as const;

/** Re-run `onChange` whenever rows for this group change. */
export function useLive(tables: string[], groupId: string, onChange: () => void) {
  const fn = useRef(onChange);
  fn.current = onChange;
  useEffect(() => {
    const channel = db().channel(`g:${groupId}:${tables.join()}:${Math.random()}`);
    for (const table of tables) channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `group_id=eq.${groupId}` }, () => fn.current());
    channel.subscribe();
    return () => { db().removeChannel(channel); };
  }, [groupId, tables.join()]); // eslint-disable-line react-hooks/exhaustive-deps
}
