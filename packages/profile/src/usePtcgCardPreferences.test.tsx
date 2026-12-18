import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

const select = vi.fn();
const upsert = vi.fn();
const deleteEq1 = vi.fn();
const deleteEq2 = vi.fn();
const from = vi.fn();

vi.mock('./client', () => ({ supabaseConfigured: false, loadSupabase: null }));

import * as clientModule from './client';
import { setFakeSupabase } from './test/fakeClient';
import {
  usePtcgCardPreferences,
  useRemovePtcgCardPreference,
  useSetPtcgCardPreference,
} from './usePtcgCardPreferences';
import type { PtcgCardPreferenceRow } from './rows';
import type { PtcgCardPreference } from './types';

const FAKE_SUPABASE = { from };

let queryClient: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  for (const fn of [from, select, upsert, deleteEq1, deleteEq2]) fn.mockReset();
  setFakeSupabase(clientModule, FAKE_SUPABASE);
  from.mockImplementation(() => ({ select, upsert, delete: () => ({ eq: deleteEq1 }) }));
  deleteEq1.mockImplementation(() => ({ eq: deleteEq2 }));
});

const ROW: PtcgCardPreferenceRow = {
  id: 'row-1',
  user_id: 'user-1',
  card_name: 'Gengar ex',
  sentiment: 'like',
  tags: [],
  note: null,
  created_at: '2026-11-30T00:00:00Z',
};
const PREF: PtcgCardPreference = {
  id: 'row-1',
  userId: 'user-1',
  cardName: 'Gengar ex',
  sentiment: 'like',
  tags: [],
  note: null,
  createdAt: '2026-11-30T00:00:00Z',
};
const KEY = ['ptcg-card-preferences', 'user-1'];

describe('usePtcgCardPreferences', () => {
  it('does not query when signed out or unconfigured', () => {
    renderHook(() => usePtcgCardPreferences(null), { wrapper });
    setFakeSupabase(clientModule, null);
    renderHook(() => usePtcgCardPreferences('user-1'), { wrapper });
    expect(from).not.toHaveBeenCalled();
  });

  it('reads its own table and maps rows to camelCase', async () => {
    select.mockResolvedValue({ data: [ROW], error: null });
    const { result } = renderHook(() => usePtcgCardPreferences('user-1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(from).toHaveBeenCalledWith('ptcg_card_preferences');
    expect(result.current.data).toEqual([PREF]);
  });

  it('surfaces a Supabase error as a query error', async () => {
    select.mockResolvedValue({ data: null, error: { message: 'permission denied' } });
    const { result } = renderHook(() => usePtcgCardPreferences('user-1'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('permission denied');
  });
});

describe('useSetPtcgCardPreference', () => {
  it('upserts by user and card name, defaulting tags and note', async () => {
    upsert.mockResolvedValue({ error: null });
    const { result } = renderHook(() => useSetPtcgCardPreference(), { wrapper });
    result.current.mutate({
      userId: 'user-1',
      input: { cardName: 'Gengar ex', sentiment: 'dislike' },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(from).toHaveBeenCalledWith('ptcg_card_preferences');
    expect(upsert).toHaveBeenCalledWith(
      { user_id: 'user-1', card_name: 'Gengar ex', sentiment: 'dislike', tags: [], note: null },
      { onConflict: 'user_id,card_name' },
    );
  });

  it('flips an existing row in the cache before the request settles, keeping its id', async () => {
    queryClient.setQueryData(KEY, [PREF]);
    let settle: (value: { error: null }) => void = () => {};
    upsert.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    select.mockResolvedValue({ data: [{ ...ROW, sentiment: 'dislike' }], error: null });
    const { result } = renderHook(() => useSetPtcgCardPreference(), { wrapper });

    act(() =>
      result.current.mutate({
        userId: 'user-1',
        input: { cardName: 'Gengar ex', sentiment: 'dislike', note: 'too slow' },
      }),
    );
    await waitFor(() =>
      expect(queryClient.getQueryData<PtcgCardPreference[]>(KEY)).toEqual([
        { ...PREF, sentiment: 'dislike', note: 'too slow' },
      ]),
    );
    settle({ error: null });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it('adds a new card optimistically, then rolls back when the write fails', async () => {
    // The list is always loaded before a tap; rolling back to "no data" would be a
    // no-op in TanStack Query, so the test starts where the app does.
    queryClient.setQueryData(KEY, []);
    upsert.mockResolvedValue({ error: { message: 'violates row-level security' } });
    const { result } = renderHook(() => useSetPtcgCardPreference(), { wrapper });
    result.current.mutate({ userId: 'user-1', input: { cardName: 'Iono', sentiment: 'like' } });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('violates row-level security');
    expect(queryClient.getQueryData(KEY)).toEqual([]);
  });

  it('throws when Supabase is not configured', async () => {
    setFakeSupabase(clientModule, null);
    const { result } = renderHook(() => useSetPtcgCardPreference(), { wrapper });
    result.current.mutate({ userId: 'user-1', input: { cardName: 'Iono', sentiment: 'like' } });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error?.message).toBe('Profiles are not configured for this deployment.');
  });
});

describe('useRemovePtcgCardPreference', () => {
  it('deletes by user and card name, removing it from the cache first', async () => {
    queryClient.setQueryData(KEY, [PREF]);
    deleteEq2.mockResolvedValue({ error: null });
    select.mockResolvedValue({ data: [], error: null });
    const { result } = renderHook(() => useRemovePtcgCardPreference(), { wrapper });
    result.current.mutate({ userId: 'user-1', cardName: 'Gengar ex' });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(deleteEq1).toHaveBeenCalledWith('user_id', 'user-1');
    expect(deleteEq2).toHaveBeenCalledWith('card_name', 'Gengar ex');
    expect(queryClient.getQueryData(KEY)).toEqual([]);
  });

  it('rejects with the Supabase error, and when unconfigured', async () => {
    deleteEq2.mockResolvedValue({ error: { message: 'network down' } });
    const { result } = renderHook(() => useRemovePtcgCardPreference(), { wrapper });
    result.current.mutate({ userId: 'user-1', cardName: 'Gengar ex' });
    await waitFor(() => expect(result.current.error?.message).toBe('network down'));

    setFakeSupabase(clientModule, null);
    const second = renderHook(() => useRemovePtcgCardPreference(), { wrapper }).result;
    second.current.mutate({ userId: 'user-1', cardName: 'Gengar ex' });
    await waitFor(() =>
      expect(second.current.error?.message).toBe(
        'Profiles are not configured for this deployment.',
      ),
    );
  });
});
