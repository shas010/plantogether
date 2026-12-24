'use client';
export default function Err({ reset }: { reset: () => void }) {
  return <div className="p-10 text-center"><p className="mb-4">Something went wrong.</p><button className="btn" onClick={reset}>Try again</button></div>;
}
