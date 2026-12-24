import Link from 'next/link';
export default function NotFound() { return <div className="p-10 text-center"><p className="mb-4">That page doesn&apos;t exist.</p><Link className="btn" href="/dashboard">Go home</Link></div>; }
