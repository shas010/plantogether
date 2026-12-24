'use client';
import { useState } from 'react';
import { motion } from 'framer-motion';

/** Illustrative demo with made-up people, clearly labelled. */
const stages = [
  ['The group', <p key="a">🧳 <b>Goa or Coorg?</b><br />Asha, Ben, Chitra and Dev are planning a long weekend.</p>],
  ['Availability', <div key="b">{[['Saturday', 4], ['Sunday', 3], ['Monday', 1]].map(([d, n]) => <div key={d} className="mb-2"><div className="flex justify-between text-sm"><span>{d}</span><b>{n}/4</b></div><div className="h-3 rounded-full bg-slate-100"><div className="h-3 rounded-full bg-mint" style={{ width: `${(n as number) * 25}%` }} /></div></div>)}</div>],
  ['Votes', <div key="c">{[['Coorg', 75], ['Goa', 25]].map(([d, n]) => <div key={d} className="mb-2"><div className="flex justify-between text-sm"><span>{d}</span><b>{n}%</b></div><div className="h-3 rounded-full bg-slate-100"><div className="h-3 rounded-full bg-violet" style={{ width: `${n}%` }} /></div></div>)}</div>],
  ['Final plan', <p key="d">✅ <b>Coorg, Saturday</b><br />7:00 Leave · 13:00 Lunch · 15:00 Check in</p>],
] as const;

export function Hero() {
  const [i, setI] = useState(0);
  return <div className="card !p-6 shadow-xl">
    <div className="mb-4 flex flex-wrap gap-2">{stages.map(([label], n) => <button key={label} onClick={() => setI(n)} aria-pressed={i === n} className={`chip !px-3 !py-1.5 ${i === n ? '!bg-brand !text-white' : ''}`}>{label}</button>)}</div>
    <motion.div key={i} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="min-h-32">{stages[i][1]}</motion.div>
    <p className="mt-3 text-xs text-muted">Demo with made-up data</p>
  </div>;
}
