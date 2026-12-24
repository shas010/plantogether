'use client';
import { db, q } from '@/lib/supabase';
import { Check, Empty, Field, Form, Input, Loaded, money, num, useLoad } from '@/components/ui';
import { useGroup } from './context';

const fields: Record<string, string[]> = {
  trip: ['Preferred destination', 'Travel dates', 'Travel style', 'Accommodation preference', 'Activities', 'Transport preference'],
  hangout: ['Preferred locations', 'Food preferences', 'Preferred timings', 'Activity choices'],
  celebration: ['Venue preferences', 'Food preferences', 'Theme', 'Date preferences'],
  work: ['Availability notes', 'Meeting duration', 'Preferred format', 'Agenda priorities'],
};
fields.family = fields.celebration; fields.college = fields.custom = fields.hangout;

export function Preferences() {
  const { g, me, name } = useGroup();
  const load = useLoad(() => q<any[]>(db().from('preferences').select().eq('group_id', g.id)), [g.id]);
  return <Loaded load={load}>{rows => {
    const mine = rows.find(r => r.user_id === me.user_id);
    const others = rows.filter(r => r.user_id !== me.user_id);
    return <div className="grid gap-4 lg:grid-cols-2">
      <section className="card"><h2 className="mb-3 font-semibold">Your preferences</h2>
        <Form submit="Save preferences" success="Saved." onSubmit={async (v) => {
          const { tags, shared, ...data } = v;
          await q(db().from('preferences').upsert({ group_id: g.id, user_id: me.user_id, data, shared: shared === 'on', updated_at: new Date().toISOString(),
            tags: [...new Set((tags ?? '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean))].slice(0, 15) }));
          await load.reload();
        }}>
          {(fields[g.category] ?? fields.custom).map(f => <Input key={f} label={f} name={f} defaultValue={mine?.data[f] ?? ''} maxLength={300} />)}
          <Field label="Keywords for matching (comma separated, e.g. beach, vegetarian, hiking)"><input className="input" name="tags" defaultValue={mine?.tags.join(', ') ?? ''} /></Field>
          <Check label="Share my answers with the group" name="shared" defaultChecked={mine?.shared} />
          <p className="text-xs text-muted">If unchecked, nobody else can read your answers. Keywords named by two or more people are counted without names.</p>
        </Form></section>
      <section className="card"><h2 className="mb-3 font-semibold">Shared by others</h2>{others.length ? others.map(r => <div key={r.user_id} className="mb-3 text-sm"><b>{name(r.user_id)}</b>
        {Object.entries(r.data as Record<string, string>).filter(([, v]) => v).map(([k, v]) => <p key={k}><span className="text-muted">{k}:</span> {v}</p>)}
        <div className="mt-1 flex flex-wrap gap-1">{r.tags.map((t: string) => <span key={t} className="chip">{t}</span>)}</div></div>) : <Empty>Nobody else has shared preferences yet.</Empty>}</section>
    </div>;
  }}</Loaded>;
}

export function Budget() {
  const { g, me, voters } = useGroup();
  const load = useLoad(async () => {
    const [mine, options] = await Promise.all([
      q<any>(db().from('budgets').select().eq('group_id', g.id).eq('user_id', me.user_id).maybeSingle()),
      q<any[]>(db().from('plan_options').select('id,title,cost').eq('group_id', g.id).not('cost', 'is', null).order('cost').limit(30)),
    ]);
    const sum = await q<any>(db().rpc('budget_summary', { g: g.id, costs: options.map(o => o.cost) }));
    return { mine, options, sum };
  }, [g.id]);
  const m = (n: number) => money(n, g.currency);
  return <Loaded load={load}>{({ mine, options, sum }) => <div className="grid gap-4 lg:grid-cols-2">
    <section className="card"><h2 className="font-semibold">Your budget per person ({g.currency})</h2><p className="mb-3 text-xs text-muted">Private. Others only ever see group totals, without names.</p>
      <Form submit="Save budget" success="Saved." onSubmit={async v => {
        const [min_amount, preferred, max_amount] = [num(v.min)!, num(v.preferred)!, num(v.max)!];
        if (!(min_amount <= preferred && preferred <= max_amount)) throw new Error('Use minimum ≤ preferred ≤ maximum.');
        await q(db().from('budgets').upsert({ group_id: g.id, user_id: me.user_id, min_amount, preferred, max_amount }));
        await load.reload();
      }}>
        <Input label="Minimum" name="min" type="number" min={0} required defaultValue={mine?.min_amount} />
        <Input label="Comfortable spend" name="preferred" type="number" min={0} required defaultValue={mine?.preferred} />
        <Input label="Absolute maximum" name="max" type="number" min={0} required defaultValue={mine?.max_amount} />
      </Form></section>
    <section className="card"><h2 className="mb-3 font-semibold">Group compatibility</h2>
      {!sum.ready ? <Empty>{sum.count} of {voters.length} have answered. Totals appear after 3, so nobody&apos;s budget can be singled out.</Empty> : <>
        <dl className="grid grid-cols-2 gap-3 text-sm">{[['Average comfortable spend', sum.average], ['Lowest maximum', sum.lowest_max], ['Highest maximum', sum.highest_max], ['Highest minimum', sum.highest_min]].map(([k, v]) =>
          <div key={k} className="rounded-xl bg-slate-50 p-3"><dt className="text-muted">{k}</dt><dd className="text-lg font-bold">{m(v)}</dd></div>)}</dl>
        <p className="mt-2 text-xs text-muted">The average is not everyone&apos;s limit. To include everybody, stay within {m(sum.lowest_max)}.</p>
        {sum.highest_min > sum.lowest_max && <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm">Budget mismatch: someone&apos;s minimum is above someone else&apos;s maximum. Consider options with a basic and an upgraded tier.</p>}
        <h3 className="mt-4 mb-2 text-sm font-semibold">Affordability of suggested options</h3>
        {options.length ? options.map((o, i) => { const n = sum.affordable[i]; return <div key={o.id} className="mb-2 text-sm">
          <div className="flex justify-between"><span>{o.title} · {m(o.cost)}</span><span>{n}/{sum.count} can afford</span></div>
          <div className="h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${n === sum.count ? 'bg-mint' : n * 2 > sum.count ? 'bg-sun' : 'bg-coral'}`} style={{ width: `${(n / sum.count) * 100}%` }} /></div></div>; })
          : <p className="text-sm text-muted">Add options with a cost under Compare plans.</p>}
        {options.length > 0 && sum.affordable.every((n: number) => n < sum.count) && <p className="mt-2 text-sm">No option fits everyone. Suggest one at {m(sum.lowest_max)} or less.</p>}
      </>}
    </section>
  </div>}</Loaded>;
}
