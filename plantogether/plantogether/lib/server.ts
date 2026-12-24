import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
/** Acts as the signed-in user, so Row Level Security applies on the server too. */
export async function serverDb() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: { getAll: () => store.getAll(), setAll: list => list.forEach(c => store.set(c.name, c.value, c.options)) },
  });
}
