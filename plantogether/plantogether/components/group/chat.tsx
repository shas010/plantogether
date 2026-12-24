'use client';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { Empty, Form, Loaded, useAction, useLoad } from '@/components/ui';
import { rank, useGroup, useLive } from './context';

const linkify = (text: string) => text.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
  i % 2 ? <a key={i} className="text-brand underline" href={part} target="_blank" rel="noopener noreferrer nofollow">{part}</a> : part);

export function Chat() {
  const { g, me, name } = useGroup();
  const [replyTo, setReplyTo] = useState<any>(null);
  const a = useAction();
  const load = useLoad(async () => {
    const [messages, reactions, polls, plans] = await Promise.all([
      q<any[]>(db().from('messages').select().eq('group_id', g.id).order('created_at', { ascending: false }).limit(100)),
      q<any[]>(db().from('reactions').select().eq('group_id', g.id)),
      q<any[]>(db().from('polls').select('id,question').eq('group_id', g.id)),
      q<any[]>(db().from('plans').select('id,title').eq('group_id', g.id)),
    ]);
    return { messages: messages.reverse(), reactions, polls, plans };
  }, [g.id]);
  useLive(['messages', 'reactions'], g.id, load.reload);
  const act = (fn: () => PromiseLike<any>) => a.run(async () => { await q(fn()); await load.reload(); });
  return <Loaded load={load}>{d => <div className="card mx-auto max-w-2xl">
    {!d.messages.length && <Empty>Start the discussion. Mention people with @username.</Empty>}
    <ul className="max-h-[60vh] space-y-3 overflow-y-auto">{d.messages.map(x => {
      const parent = d.messages.find(p => p.id === x.reply_to);
      const poll = d.polls.find(p => p.id === x.poll_id), plan = d.plans.find(p => p.id === x.plan_id);
      return <li key={x.id} className="text-sm">
        <p><b>{name(x.user_id)}</b> <span className="text-xs text-muted">{new Date(x.created_at).toLocaleString()}</span></p>
        {parent && <p className="border-l-2 border-violet pl-2 text-xs text-muted">{name(parent.user_id)}: {parent.body.slice(0, 80)}</p>}
        <p className="whitespace-pre-wrap break-words">{linkify(x.body)}</p>
        {poll && <a className="chip" href="?tab=polls">🗳️ {poll.question}</a>}{plan && <a className="chip" href="?tab=compare">📍 {plan.title}</a>}
        <div className="mt-1 flex flex-wrap gap-1 text-xs">{['👍', '❤️', '😂', '🎉'].map(e => {
          const who = d.reactions.filter(r => r.message_id === x.id && r.emoji === e), mine = who.some(r => r.user_id === me.user_id);
          return <button key={e} disabled={me.role === 'viewer'} aria-pressed={mine} className={`rounded-full px-2 ${mine ? 'bg-sky' : 'bg-slate-50'}`} onClick={() => act(() => mine ? db().from('reactions').delete().match({ message_id: x.id, user_id: me.user_id, emoji: e }) : db().from('reactions').insert({ message_id: x.id, group_id: g.id, emoji: e }))}>{e}{who.length || ''}</button>;
        })}
          <button className="text-brand" onClick={() => setReplyTo(x)}>Reply</button>
          {(x.user_id === me.user_id || rank[me.role] >= 2) && <button className="text-rose-600" onClick={() => confirm('Delete this message?') && act(() => db().from('messages').delete().eq('id', x.id))}>Delete</button>}
        </div>
      </li>;
    })}</ul>{a.note}
    {!g.archived && <div className="mt-4 border-t border-slate-100 pt-3">
      {replyTo && <p className="mb-1 text-xs">Replying to {name(replyTo.user_id)} <button className="text-brand" onClick={() => setReplyTo(null)}>cancel</button></p>}
      <Form submit="Send" reset onSubmit={async v => {
        const [type, id] = v.share.split(':');
        await q(db().from('messages').insert({ group_id: g.id, body: v.body.trim(), reply_to: replyTo?.id ?? null, poll_id: type === 'poll' ? id : null, plan_id: type === 'plan' ? id : null }));
        setReplyTo(null); await load.reload();
      }}>
        <textarea className="input" name="body" required maxLength={2000} aria-label="Message" placeholder="Message the group" />
        <select name="share" className="input" aria-label="Attach a poll or plan"><option value="">Attach nothing</option>{d.polls.map(p => <option key={p.id} value={`poll:${p.id}`}>Poll: {p.question}</option>)}{d.plans.map(p => <option key={p.id} value={`plan:${p.id}`}>Plan: {p.title}</option>)}</select>
      </Form></div>}
  </div>}</Loaded>;
}
