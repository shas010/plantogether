import Link from 'next/link';
export const Doc = ({ title, children }: { title: string; children: React.ReactNode }) =>
  <main className="mx-auto max-w-2xl space-y-3 p-6 text-sm leading-6"><Link className="font-bold text-brand" href="/">PlanTogether</Link><h1 className="text-2xl font-bold">{title}</h1>{children}</main>;
