'use client';
import { useState } from 'react';
import { db, q } from '@/lib/supabase';
import { countVotes, instantRunoff, type Ballot } from '@/lib/tally';
import { Check, Empty, Field, Form, Input, Loaded, Select, useAction, useLoad } from '@/components/ui';
import { rank, useGroup, useLive } from './context';

export function Polls() {
  const { g, can } = useGroup();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('single');
  const load = useLoad(() => q<any[]>(db().from('polls').select('*, poll_options(id,label,position)').eq('group_id', g.id).order('created_at', { ascending: false })), [g.id]);
  useLive(['polls'], g.id, load.reload);
  return <div className="space-y-4">
    {can('create_poll') && <button className="btn" onClick={() => setOpen(!open)}>{open ? 'Close form' : 'New poll'}</button>}
    {open && <div className="card max-w-xl"><Form submit="Create poll" onSubmit={async v => {
      await q(db().rpc('create_poll', { g: g.id, options: (v.options ?? '').split('\n'), p: {
        question: v.question, kind, deadline: v.deadline ? new Date(v.deadline).toISOString() : null, anonymous: v.anonymous === 'on', allow_change: v.allow_change === 'on',
        live_results: v.live_results === 'on', allow_add: v.allow_add === 'on', binding: v.binding === 'on' } }));
      setOpen(false); await load.reload();
    }}>
      <Input label="Question" name="question" required minLength={3} maxLength={200} placeholder="Where should we go?" />
      <Select label="Voting type" value={kind} onChange={e => setKind(e.target.value)} options={[['single', 'Single choice'], ['multiple', 'Multiple choice'], ['ranked', 'Ranked choice'], ['yesno', 'Yes / no']]} />
      {kind !== 'yesno' && <Field label="Options, one per line"><textarea className="input" name="options" rows={4} required /></Field>}
      <Input label="Deadline (optional, your local time)" name="deadline" type="datetime-local" />
      <Check label="Voters can change their vote" name="allow_change" defaultChecked />
      <Check label="Show results while voting is open" name="live_results" defaultChecked />
      {g.permissions.anonymous_allowed && <Check label="Anonymous" name="anonymous" />}
      {kind !== 'yesno' && <Check label="Members can add options" name="allow_add" />}
      <Check label="Binding (otherwise advisory)" name="binding" />
    </Form></div>}
    <Loaded load={load}>{polls => polls.length ? polls.map(p => <Poll key={p.id} poll={p} reload={load.reload} />) : <Empty>No polls yet.</Empty>}</Loaded>
  </div>;
}

function Poll({ poll, reload }: { poll: any; reload: () => Promise<void> }) {
  const { g, me, can } = useGroup();
  const a = useAction();
  const options = [...poll.poll_options].sort((x, y) => x.position - y.position);
  const label = (id: string) => options.find(o => o.id === id)?.label ?? '';
  const [picks, setPicks] = useState<string[]>();
  const load = useLoad(async () => {
    const [res, mine] = await Promise.all([q<any>(db().rpc('poll_results', { p: poll.id })), q<any>(db().from('votes').select('choices').eq('poll_id', poll.id).maybeSingle())]);
    return { res, mine };
  }, [poll.id, poll.closed_at]);
  const vote = (choices: string[]) => a.run(async () => { await q(db().rpc('cast_vote', { p: poll.id, picks: choices })); setPicks(undefined); await load.reload(); }, choices.length ? 'Vote saved.' : 'Recorded as abstaining.');
  const manage = poll.created_by === me.user_id || rank[me.role] >= 2;

  return <article className="card"><Loaded load={load}>{({ res, mine }) => {
    const chosen: string[] = picks ?? mine?.choices ?? [];
    const locked = !res.open || me.role === 'viewer' || g.archived || (!!mine && !poll.allow_change);
    const toggle = (id: string) => setPicks(poll.kind === 'ranked' || poll.kind === 'multiple' ? (chosen.includes(id) ? chosen.filter(x => x !== id) : [...chosen, id]) : [id]);
    const t = (poll.kind === 'ranked' ? instantRunoff : countVotes)(options.map(o => o.id), res.ballots as Ballot[]);
    return <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2"><h2 className="mr-auto font-semibold">{poll.question}</h2>
        {[poll.kind === 'yesno' ? 'yes/no' : poll.kind, poll.anonymous && 'anonymous', poll.binding ? 'binding' : 'advisory', res.open ? 'open' : 'closed'].filter(Boolean).map(x => <span key={x as string} className="chip">{x}</span>)}</div>
      {poll.deadline && res.open && <p className="text-xs text-muted">Closes {new Date(poll.deadline).toLocaleString()}</p>}
      {poll.kind === 'ranked' && !locked && <p className="text-xs text-muted">Tap options in order of preference.</p>}
      <div className="flex flex-wrap gap-2">{options.map(o => <button key={o.id} disabled={locked} aria-pressed={chosen.includes(o.id)} onClick={() => toggle(o.id)}
        className={`rounded-xl border px-3 py-2 text-sm ${chosen.includes(o.id) ? 'border-brand bg-sky font-semibold' : 'border-slate-200'}`}>{poll.kind === 'ranked' && chosen.includes(o.id) && `${chosen.indexOf(o.id) + 1}. `}{o.label}</button>)}</div>
      {!locked && <div className="flex flex-wrap gap-2"><button className="btn" disabled={!picks?.length || a.busy} onClick={() => vote(chosen)}>{mine ? 'Change vote' : 'Vote'}</button><button className="btn btn-ghost" disabled={a.busy} onClick={() => vote([])}>Abstain</button></div>}
      {poll.allow_add && res.open && me.role !== 'viewer' && <Form submit="Add option" reset className="flex flex-wrap items-end gap-2" onSubmit={async v => { await q(db().from('poll_options').insert({ poll_id: poll.id, group_id: g.id, label: v.label.trim(), position: options.length + 1 })); await reload(); }}><input className="input max-w-52" name="label" required aria-label="New option" placeholder="Another idea" /></Form>}
      {a.note}
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <p className="mb-2 flex justify-between"><span>Participation: {res.voted}/{res.eligible} ({res.eligible ? Math.round((res.voted / res.eligible) * 100) : 0}%)</span><button className="text-brand" onClick={load.reload}>Refresh</button></p>
        {!res.visible ? <p className="text-muted">{can('view_results') ? 'Results appear when voting closes.' : 'You do not have permission to see results.'}</p> : <>
          {t.rows.map(r => <div key={r.id} className="mb-2"><div className="flex justify-between"><span>{label(r.id)} {t.leaders.includes(r.id) && <span className="chip">{t.leaders.length > 1 ? 'Tied' : res.open ? 'Leading' : 'Winner'}</span>}</span><span>{r.votes} · {r.percent}%</span></div>
            <div className="h-2 rounded-full bg-white"><div className="h-2 rounded-full bg-violet transition-all" style={{ width: `${r.percent}%` }} /></div></div>)}
          <p className="text-xs text-muted">Abstained: {t.abstained}{t.rounds > 1 && ` · decided after ${t.rounds} runoff rounds`}</p>
          {!poll.anonymous && res.ballots.map((b: Ballot, i: number) => <p key={i} className="text-xs">{b.voter}: {b.choices.map(label).join(poll.kind === 'ranked' ? ' > ' : ', ') || 'abstained'}</p>)}
          {!res.open && t.leaders.length > 1 && <div className="mt-2"><p className="mb-1">It&apos;s a tie. Run a runoff, or decide together under Compare plans.</p>{can('create_poll') && <button className="btn" onClick={() => a.run(async () => {
            await q(db().rpc('create_poll', { g: g.id, options: t.leaders.map(label), p: { question: `Runoff: ${poll.question}`.slice(0, 200), kind: 'single', anonymous: poll.anonymous && g.permissions.anonymous_allowed, binding: poll.binding } })); await reload(); })}>Start runoff</button>}</div>}
        </>}
      </div>
      {manage && <div className="flex gap-3 text-xs">{res.open && <button className="text-brand" onClick={() => a.run(async () => { await q(db().from('polls').update({ closed_at: new Date().toISOString() }).eq('id', poll.id)); await reload(); await load.reload(); })}>Close voting now</button>}
        {rank[me.role] >= 2 && <button className="text-rose-600" onClick={() => confirm('Delete this poll?') && a.run(async () => { await q(db().from('polls').delete().eq('id', poll.id)); await reload(); })}>Delete</button>}</div>}
    </div>;
  }}</Loaded></article>;
}
