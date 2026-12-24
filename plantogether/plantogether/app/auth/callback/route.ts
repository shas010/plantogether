import { NextResponse } from 'next/server';
import { serverDb } from '@/lib/server';
import { safePath } from '@/lib/path';
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = safePath(url.searchParams.get('next'));
  if (code && !(await (await serverDb()).auth.exchangeCodeForSession(code)).error) return NextResponse.redirect(new URL(next, url));
  return NextResponse.redirect(new URL('/login?error=link', url));
}
