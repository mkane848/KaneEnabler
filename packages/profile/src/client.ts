import type { SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const NOT_CONFIGURED = 'Profiles are not configured for this deployment.';

/**
 * Profile features are additive — the rest of the app works with zero
 * Supabase setup — so a missing/unfilled .env means profiles are off rather
 * than an import-time throw. Callers check this (see `useAuth`) before
 * offering anything that needs an account.
 */
export const supabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

let client: Promise<SupabaseClient> | null = null;

/**
 * The one Supabase client, loaded on first call. supabase-js is ~55 kB
 * gzipped and used to sit in every app's main bundle, holding back first
 * paint by ~350 ms on a slow phone (docs/performance.md). As its own chunk
 * it downloads alongside the first render instead of before it. Rejects
 * when profiles aren't configured, or when the chunk can't be fetched — in
 * which case the next call tries again rather than failing forever.
 */
export function loadSupabase(): Promise<SupabaseClient> {
  if (!SUPABASE_URL || !SUPABASE_KEY) return Promise.reject(new Error(NOT_CONFIGURED));
  client ??= import('@supabase/supabase-js')
    .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY))
    .catch((error: unknown) => {
      client = null;
      throw error;
    });
  return client;
}

/**
 * Whether this browser holds a saved Supabase session (supabase-js's default
 * storage key, `sb-<project>-auth-token`), read without loading the client.
 * A page can then lay itself out for a signed-in visitor while the session
 * check is still running. Same test as vitePlugin.ts's preload script.
 */
export function hasSavedSession(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      if (/^sb-.+-auth-token$/.test(localStorage.key(i) ?? '')) return true;
    }
  } catch {
    // Storage can be blocked (privacy settings); then there's nothing saved to go by.
  }
  return false;
}

// Start the download as soon as an app starts, not when the first component
// asks: the session check then runs about when it did with a static import,
// and an email sign-in link's token in the URL is read straight away.
if (supabaseConfigured) loadSupabase().catch(() => {});
