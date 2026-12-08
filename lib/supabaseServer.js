// Server-only Supabase client. Uses the service_role key, so it must
// never be imported into a client component. The browser talks to our
// own API routes, not to Supabase directly, which keeps the key server-side.
import { createClient } from '@supabase/supabase-js';

export function serverClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }
  return createClient(url, key, { auth: { persistSession: false } });
}
