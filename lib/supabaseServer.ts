import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Creates a Supabase client authenticated as the given user.
 * The access token is set in the Authorization header so RLS policies
 * (auth.uid() = user_id) work correctly.
 *
 * Returns null if required env vars are missing.
 */
export function createAuthClient(accessToken: string): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    console.error(
      "[supabaseServer] Missing env: NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY"
    );
    return null;
  }

  return createClient(url, anonKey, {
    global: {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
