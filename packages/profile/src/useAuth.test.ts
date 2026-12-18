import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement, type ReactNode } from 'react';

const getSession = vi.fn();
const onAuthStateChange = vi.fn();
const signUp = vi.fn();
const signInWithPassword = vi.fn();
const signOut = vi.fn();
const unsubscribe = vi.fn();

// Pointed at a fake per test with setFakeSupabase — see beforeEach. useAuth
// reads the client module's exports at call time (not module-load time), so
// swapping them between tests works the same way a real deployment toggling
// VITE_SUPABASE_URL on/off would.
vi.mock('./client', () => ({ supabaseConfigured: false, loadSupabase: null }));

import * as clientModule from './client';
import { setFakeSupabase } from './test/fakeClient';
import { AuthProvider, useAuth } from './useAuth';

const FAKE_SUPABASE = {
  auth: { getSession, onAuthStateChange, signUp, signInWithPassword, signOut },
};

beforeEach(() => {
  getSession.mockReset().mockResolvedValue({ data: { session: null } });
  onAuthStateChange.mockReset().mockReturnValue({ data: { subscription: { unsubscribe } } });
  signUp.mockReset();
  signInWithPassword.mockReset();
  signOut.mockReset();
  unsubscribe.mockReset();
});

describe('useAuth — not configured', () => {
  it('reports configured: false and never calls Supabase', () => {
    setFakeSupabase(clientModule, null);
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    expect(result.current.configured).toBe(false);
    expect(result.current.loading).toBe(false);
    expect(result.current.user).toBeNull();
    expect(getSession).not.toHaveBeenCalled();
  });

  it('signIn/signUp resolve with a "not configured" error instead of throwing', async () => {
    setFakeSupabase(clientModule, null);
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await expect(result.current.signIn('a@b.com', 'pw')).resolves.toEqual({
      error: 'Profiles are not configured for this deployment.',
    });
    await expect(result.current.signUp('a@b.com', 'pw')).resolves.toEqual({
      error: 'Profiles are not configured for this deployment.',
    });
    expect(signInWithPassword).not.toHaveBeenCalled();
    expect(signUp).not.toHaveBeenCalled();
  });

  it('signOut is a silent no-op', async () => {
    setFakeSupabase(clientModule, null);
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await expect(result.current.signOut()).resolves.toBeUndefined();
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe('useAuth — configured', () => {
  const USER = { id: 'user-1', email: 'a@b.com' };

  beforeEach(() => {
    setFakeSupabase(clientModule, FAKE_SUPABASE);
  });

  it('starts loading, then resolves the initial session', async () => {
    getSession.mockResolvedValue({ data: { session: { user: USER } } });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });

    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(USER);
    expect(result.current.configured).toBe(true);
  });

  it('has no session initially when none exists', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('stops loading (rather than hanging forever) when the initial session check rejects', async () => {
    // getSession() normally resolves { data, error } rather than rejecting,
    // but a rejected fetch (network failure, CSP block) is possible — every
    // consumer gates its render on `loading`, so a missing .catch here would
    // hide the sign-in UI forever instead of degrading to signed-out.
    getSession.mockRejectedValue(new TypeError('Failed to fetch'));
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('updates the user when onAuthStateChange fires', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    let authCallback: (event: string, session: { user: typeof USER } | null) => void = () => {};
    onAuthStateChange.mockImplementation((cb) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe } } };
    });

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();

    act(() => {
      authCallback('SIGNED_IN', { user: USER });
    });
    expect(result.current.user).toEqual(USER);

    act(() => {
      authCallback('SIGNED_OUT', null);
    });
    expect(result.current.user).toBeNull();
  });

  it('unsubscribes on unmount', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    const { unmount, result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('signIn calls signInWithPassword and reports no error on success', async () => {
    signInWithPassword.mockResolvedValue({ error: null });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    const outcome = await result.current.signIn('a@b.com', 'hunter2');
    expect(signInWithPassword).toHaveBeenCalledWith({ email: 'a@b.com', password: 'hunter2' });
    expect(outcome).toEqual({ error: null });
  });

  it('signIn surfaces a Supabase error message', async () => {
    signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    const outcome = await result.current.signIn('a@b.com', 'wrong');
    expect(outcome).toEqual({ error: 'Invalid login credentials' });
  });

  it('signUp calls supabase.auth.signUp with the confirmation redirect', async () => {
    signUp.mockResolvedValue({ error: null });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    const outcome = await result.current.signUp('new@b.com', 'hunter2');
    expect(signUp).toHaveBeenCalledWith({
      email: 'new@b.com',
      password: 'hunter2',
      options: { emailRedirectTo: window.location.origin },
    });
    expect(outcome).toEqual({ error: null });
  });

  it('signOut calls supabase.auth.signOut', async () => {
    signOut.mockResolvedValue({ error: null });
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await result.current.signOut();
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('subscribes once, regardless of how many consumers read the context', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });

    function Probe({ children }: { children: ReactNode }) {
      useAuth();
      useAuth();
      useAuth();
      return createElement('div', null, children);
    }

    const { result } = renderHook(() => useAuth(), {
      wrapper: ({ children }) =>
        createElement(AuthProvider, null, createElement(Probe, null, children)),
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(getSession).toHaveBeenCalledTimes(1);
    expect(onAuthStateChange).toHaveBeenCalledTimes(1);
  });

  it('does not let a late getSession overwrite a newer onAuthStateChange user', async () => {
    const OTHER: typeof USER = { id: 'user-2', email: 'b@c.com' };
    let resolveSession!: (value: {
      data: { session: { user: typeof USER } | null };
    }) => void;
    getSession.mockReturnValue(
      new Promise<{ data: { session: { user: typeof USER } | null } }>((resolve) => {
        resolveSession = resolve;
      }),
    );
    let authCallback: (event: string, session: { user: typeof USER } | null) => void = () => {};
    onAuthStateChange.mockImplementation((cb) => {
      authCallback = cb;
      return { data: { subscription: { unsubscribe } } };
    });

    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    expect(result.current.loading).toBe(true);
    // The client loads asynchronously, so the subscription lands a tick later.
    await waitFor(() => expect(onAuthStateChange).toHaveBeenCalled());

    act(() => {
      authCallback('SIGNED_IN', { user: OTHER });
    });
    expect(result.current.user).toEqual(OTHER);
    expect(result.current.loading).toBe(false);

    await act(async () => {
      resolveSession({ data: { session: { user: USER } } });
      // Let the getSession .then callback run; the assertions below are that
      // it does NOT replace the newer user.
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(result.current.user).toEqual(OTHER);
  });
});

describe('useAuth — client fails to load', () => {
  beforeEach(() => {
    // What a dropped connection or a stale deploy's missing chunk looks like.
    Object.assign(clientModule, {
      supabaseConfigured: true,
      loadSupabase: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    });
  });

  it('stops loading and reads as signed out', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
    expect(result.current.configured).toBe(true);
  });

  it('signIn and signUp report it as a form error instead of throwing', async () => {
    const { result } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    const cantLoad = { error: "Couldn't load sign-in. Check your connection and try again." };
    await expect(result.current.signIn('a@b.com', 'pw')).resolves.toEqual(cantLoad);
    await expect(result.current.signUp('a@b.com', 'pw')).resolves.toEqual(cantLoad);
  });
});

describe('useAuth — unmounted before the client loads', () => {
  it('never subscribes', async () => {
    let finishLoading!: (client: unknown) => void;
    Object.assign(clientModule, {
      supabaseConfigured: true,
      loadSupabase: () =>
        new Promise((resolve) => {
          finishLoading = resolve;
        }),
    });
    const { unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    unmount();
    await act(async () => finishLoading(FAKE_SUPABASE));
    expect(getSession).not.toHaveBeenCalled();
    expect(onAuthStateChange).not.toHaveBeenCalled();
  });
});

describe('useAuth — outside a provider', () => {
  it('degrades to the not-configured sentinel, with usable no-op actions', async () => {
    // No AuthProvider in the tree (and supabase left whatever it was) — the
    // context fallback returns NOT_CONFIGURED_STATE, whose signIn/signUp/
    // signOut never touch Supabase.
    const { result } = renderHook(() => useAuth());

    expect(result.current.configured).toBe(false);
    expect(result.current.user).toBeNull();
    await expect(result.current.signIn('a@b.com', 'pw')).resolves.toEqual({
      error: 'Profiles are not configured for this deployment.',
    });
    await expect(result.current.signUp('a@b.com', 'pw')).resolves.toEqual({
      error: 'Profiles are not configured for this deployment.',
    });
    await expect(result.current.signOut()).resolves.toBeUndefined();
  });
});
