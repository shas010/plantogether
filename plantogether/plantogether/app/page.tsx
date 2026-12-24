import Link from 'next/link';
import { Hero } from '@/components/hero';

const problems = ['“Anyone free Saturday?” asked for the fourth time', 'A budget nobody wants to say out loud', 'Great ideas buried under 200 messages'];
const steps = [['Gather', 'Create a group and share a link.'], ['Align', 'Everyone adds dates, preferences and a private budget.'], ['Decide', 'Compare options, vote and finalise.'], ['Plan', 'Turn the decision into a shared itinerary.']];
const features = [['📅', 'Availability matching', 'See who can make each date, across time zones.'], ['💰', 'Private budget matching', 'Find what the group can afford without naming anyone.'], ['🗳️', 'Flexible polls', 'Single, multiple, ranked, yes/no and anonymous.'], ['⚖️', 'Plan comparison', 'A 0–100 estimate with the reasons shown.'], ['🗺️', 'Itineraries', 'A shared timeline with owners, costs and history.'], ['💬', 'Discussion', 'Replies and reactions that stay about the plan.']];
const faq = [['Do my friends need an account?', 'Yes. It takes a minute, and it keeps votes and private budgets secure.'], ['Who can see my budget?', 'Only you. The group sees totals once at least three people have answered.'], ['Does PlanTogether move money?', 'No. It only tracks planned and actual spending.'], ['Will the AI decide for us?', 'No. It summarises and suggests. A person in your group finalises.']];

export default function Landing() {
  return <main>
    <nav className="mx-auto flex max-w-6xl items-center justify-between p-4"><b className="text-lg text-brand">PlanTogether</b><div className="flex gap-2"><Link className="btn btn-ghost" href="/login">Log in</Link><Link className="btn" href="/signup">Get Started</Link></div></nav>
    <section className="mx-auto grid max-w-6xl items-center gap-10 p-4 py-12 lg:grid-cols-2">
      <div><h1 className="text-4xl font-extrabold tracking-tight md:text-6xl">Making plans should be easier than making excuses.</h1>
        <p className="mt-4 text-lg text-muted">Bring everyone together, find the best options, make group decisions and turn your ideas into plans that actually happen.</p>
        <div className="mt-6 flex gap-3"><Link className="btn !px-6 !py-3" href="/signup">Get Started</Link><a className="btn btn-ghost !px-6 !py-3" href="#how">See How It Works</a></div></div>
      <Hero />
    </section>
    <section className="bg-ink py-12 text-white"><div className="mx-auto max-w-6xl p-4"><h2 className="mb-6 text-2xl font-bold">Group chats are bad at deciding</h2><div className="grid gap-4 md:grid-cols-3">{problems.map(p => <p key={p} className="rounded-2xl bg-white/10 p-5">{p}</p>)}</div></div></section>
    <section id="how" className="mx-auto max-w-6xl p-4 py-12"><h2 className="mb-6 text-2xl font-bold">How it works</h2><ol className="grid gap-4 md:grid-cols-4">{steps.map(([t, x], i) => <li key={t} className="card"><span className="text-3xl font-extrabold text-coral">{i + 1}</span><h3 className="font-semibold">{t}</h3><p className="text-sm text-muted">{x}</p></li>)}</ol></section>
    <section className="mx-auto max-w-6xl p-4 py-8"><h2 className="mb-6 text-2xl font-bold">What you get</h2><div className="grid gap-4 md:grid-cols-3">{features.map(([i, t, x]) => <div key={t} className="card"><span className="text-3xl">{i}</span><h3 className="font-semibold">{t}</h3><p className="text-sm text-muted">{x}</p></div>)}</div></section>
    <section className="mx-auto max-w-6xl p-4 py-8"><div className="card !bg-sky"><h2 className="text-2xl font-bold">AI that helps you decide</h2><p className="mt-2 max-w-2xl">Ask which date works, where you disagree, or what a fair compromise looks like. It works from group totals and what people chose to share, and labels its suggestions as suggestions.</p></div></section>
    <section className="mx-auto max-w-6xl p-4 py-8"><h2 className="mb-4 text-2xl font-bold">Made for</h2><div className="flex flex-wrap gap-2">{['Trips with friends', 'College events', 'Family celebrations', 'Project meetings', 'Weekend outings'].map(x => <span key={x} className="chip !px-4 !py-2 !text-sm">{x}</span>)}</div></section>
    <section className="mx-auto max-w-3xl p-4 py-8"><h2 className="mb-4 text-2xl font-bold">Questions</h2>{faq.map(([a, b]) => <details key={a} className="card mb-2"><summary className="cursor-pointer font-semibold">{a}</summary><p className="mt-2 text-sm text-muted">{b}</p></details>)}</section>
    <section className="p-4 py-12 text-center"><h2 className="mb-4 text-3xl font-bold">Stop discussing. Start going.</h2><Link className="btn !px-6 !py-3" href="/signup">Get Started</Link></section>
    <footer className="flex justify-center gap-4 border-t border-slate-200 p-6 text-sm text-muted"><Link href="/about">About</Link><Link href="/about#contact">Contact</Link><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms</Link></footer>
  </main>;
}
