import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { loadSupabase, supabaseConfigured } from './client';

const NOT_CONFIGURED = 'Profiles are not configured for this deployment.';
const CANT_LOAD = "Couldn't load sign-in. Check your connection and try again.";

export interface AuthResult {
  error: string | null;
}

export interface AuthState {
  user: User | null;
  /** True only while the initial session check is in flight, on mount. */
  loading: boolean;
  /** False when VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY aren't set. */
  configured: boolean;
  signUp: (email: string, password: string) => Promise<AuthResult>;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
}

const NOT_CONFIGURED_STATE: AuthState = {
  user: null,
  loading: false,
  configured: false,
  signUp: async () => ({ error: NOT_CONFIGURED }),
  signIn: async () => ({ error: NOT_CONFIGURED }),
  signOut: async () => {},
};

const AuthContext = createContext<AuthState>(NOT_CONFIGURED_STATE);

/** Runs `action` with the client, turning "not configured" or a chunk that
 * won't load into the form's own error message rather than a throw. */
async function withClient(
  action: (supabase: SupabaseClient) => Promise<AuthResult>,
): Promise<AuthResult> {
  if (!supabaseConfigured) return { error: NOT_CONFIGURED };
  let supabase: SupabaseClient;
  try {
    supabase = await loadSupabase();
  } catch {
    return { error: CANT_LOAD };
  }
  return action(supabase);
}

/**
 * One `getSession` + one `onAuthStateChange` subscription for the whole app,
 * regardless of how many components read it. `useAuth` pulls from this
 * context rather than each caller running its own Supabase session — a
 * virtualized results grid renders one button per row, and N independent
 * subscriptions all agreeing with each other is pure waste.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  // An auth event is authoritative for the current session. If one lands
  // before the initial getSession resolves, the stale result must not
  // overwrite it (docs/state-machine-audit.md §3.2).
  const authEventSeen = useRef(false);

  useEffect(() => {
    if (!supabaseConfigured) return;
    let cancelled = false;
    let unsubscribe = () => {};

    loadSupabase()
      .then((supabase) => {
        if (cancelled) return;
        const session = supabase.auth.getSession();
        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, nextSession) => {
          authEventSeen.current = true;
          setUser(nextSession?.user ?? null);
          setLoading(false);
        });
        unsubscribe = () => subscription.unsubscribe();
        return session;
      })
      .then((result) => {
        if (!result || cancelled || authEventSeen.current) return;
        setUser(result.data.session?.user ?? null);
        setLoading(false);
      })
      .catch(() => {
        // getSession() normally resolves rather than rejects, but the
        // supabase-js chunk itself can fail to load, or the underlying fetch
        // can throw (network failure, CSP block). Without this, loading would
        // stay true forever — every consumer (AccountMenu, the /profile
        // route) gates its render on it — so this degrades to "no session"
        // instead of an eternal spinner.
        if (cancelled || authEventSeen.current) return;
        setLoading(false);
      });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  async function signUp(email: string, password: string): Promise<AuthResult> {
    return withClient(async (supabase) => {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      return { error: error?.message ?? null };
    });
  }

  async function signIn(email: string, password: string): Promise<AuthResult> {
    return withClient(async (supabase) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return { error: error?.message ?? null };
    });
  }

  async function signOut(): Promise<void> {
    if (!supabaseConfigured) return;
    const supabase = await loadSupabase();
    await supabase.auth.signOut();
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, configured: supabaseConfigured, signUp, signIn, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

/**
 * Reads the shared auth state. When used outside an `AuthProvider` it
 * degrades to the not-configured sentinel (no thrown error), so individual
 * tests and any future consumer don't require the provider to be mounted.
 */
export function useAuth(): AuthState {
  return useContext(AuthContext);
}
