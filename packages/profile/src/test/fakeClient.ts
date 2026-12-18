import type * as Client from '../client';

/**
 * Points a test's mocked `./client` at `fake` (any object shaped enough like
 * a Supabase client for the test), or at nothing to mean "profiles aren't
 * configured", the way a deployment without VITE_SUPABASE_URL behaves.
 * Pair with `vi.mock('./client', () => ({ supabaseConfigured: false, loadSupabase: null }))`.
 */
export function setFakeSupabase(clientModule: typeof Client, fake: unknown): void {
  Object.assign(clientModule, {
    supabaseConfigured: fake != null,
    loadSupabase: () =>
      fake == null
        ? Promise.reject(new Error('Profiles are not configured for this deployment.'))
        : Promise.resolve(fake),
  });
}
