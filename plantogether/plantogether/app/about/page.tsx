import { Doc } from '@/components/doc';
export default function Page() { return <Doc title="About"><p>PlanTogether helps groups get from “we should” to a date, a choice and a plan.</p>
<h2 id="contact" className="font-semibold">Contact</h2><p>{process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? 'The operator has not added a contact address yet.'}</p></Doc>; }
