import { afterEach, describe, expect, it, vi } from 'vitest';

// `supabaseConfigured` is computed once, at module evaluation time, from
// import.meta.env, and importing a configured module starts loading the
// client — so each case re-imports the module fresh under its own env.
afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock('@supabase/supabase-js');
  vi.resetModules();
});

function configure(url: string, key: string) {
  vi.stubEnv('VITE_SUPABASE_URL', url);
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', key);
}

describe('supabase client', () => {
  it('is off when VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY are unset', async () => {
    configure('', '');
    const { supabaseConfigured, loadSupabase } = await import('./client');
    expect(supabaseConfigured).toBe(false);
    await expect(loadSupabase()).rejects.toThrow('Profiles are not configured');
  });

  it('is off when only one of the two vars is set', async () => {
    configure('https://example.supabase.co', '');
    const { supabaseConfigured } = await import('./client');
    expect(supabaseConfigured).toBe(false);
  });

  it('loads one real client when both vars are set', async () => {
    configure('https://example.supabase.co', 'sb_publishable_test');
    const { supabaseConfigured, loadSupabase } = await import('./client');
    expect(supabaseConfigured).toBe(true);
    const client = await loadSupabase();
    expect(client.from).toBeInstanceOf(Function);
    await expect(loadSupabase()).resolves.toBe(client);
  });

  it('tries again after a failed load instead of failing for good', async () => {
    configure('https://example.supabase.co', 'sb_publishable_test');
    const createClient = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new TypeError('Failed to fetch dynamically imported module');
      })
      .mockReturnValue({ from: () => {} });
    vi.doMock('@supabase/supabase-js', () => ({ createClient }));
    const { loadSupabase } = await import('./client');
    // The module's own start-up load took the failure.
    await vi.waitFor(() => expect(createClient).toHaveBeenCalledTimes(1));
    await expect(loadSupabase()).resolves.toEqual({ from: expect.any(Function) });
    expect(createClient).toHaveBeenCalledTimes(2);
  });
});

describe('hasSavedSession', () => {
  afterEach(() => localStorage.clear());

  it('is true only when a supabase-js session key is stored', async () => {
    configure('', '');
    const { hasSavedSession } = await import('./client');
    localStorage.setItem('theme', 'dark');
    expect(hasSavedSession()).toBe(false);
    localStorage.setItem('sb-abcdefgh-auth-token', '{}');
    expect(hasSavedSession()).toBe(true);
  });
});
