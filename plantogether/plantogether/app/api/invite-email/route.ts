import { z } from 'zod';
import { serverDb } from '@/lib/server';
const fail = (error: string, status: number) => Response.json({ error }, { status });
export async function POST(req: Request) {
  const body = z.object({ id: z.uuid() }).safeParse(await req.json().catch(() => null));
  if (!body.success) return fail('Invalid request.', 400);
  const db = await serverDb();
  // RLS: only members allowed to invite can read the invitation
  const { data: i } = await db.from('group_invitations').select('email,token,created_by,groups(name)').eq('id', body.data.id).maybeSingle();
  const { data: { user } } = await db.auth.getUser();
  if (!i?.email || !user || i.created_by !== user.id) return fail('Not allowed.', 403);
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return fail('Email sending is not set up.', 503);
  const name = (i.groups as unknown as { name: string }).name;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: i.email, subject: `You're invited to plan with ${name}`,
      text: `You've been invited to join "${name}" on PlanTogether.\n\n${process.env.NEXT_PUBLIC_SITE_URL}/invite/${i.token}\n\nThe link expires. If you weren't expecting this, ignore it.` }),
  }).catch(() => null);
  return res?.ok ? Response.json({ ok: true }) : fail('The email could not be sent.', 502);
}
