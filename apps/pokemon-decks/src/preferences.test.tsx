/**
 * Likes and dislikes, signed in: the real app and engine, with @mtg/profile's
 * Supabase-backed hooks replaced by an in-memory store.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PtcgCardPreference } from '@mtg/profile';
import { APP_TEST, renderAt, serveSnapshotEachTest } from './test/renderApp';

const store = vi.hoisted(() => ({
  signedIn: true,
  listeners: new Set<() => void>(),
  prefs: [] as { cardName: string; sentiment: 'like' | 'dislike' }[],
  set: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@mtg/profile', async (importOriginal) => {
  const { useSyncExternalStore } = await import('react');
  const subscribe = (notify: () => void) => {
    store.listeners.add(notify);
    return () => {
      store.listeners.delete(notify);
    };
  };
  const actual = await importOriginal<typeof import('@mtg/profile')>();
  return {
    ...actual,
    useAuth: () => ({
      ...actual.useAuth(),
      user: store.signedIn ? { id: 'user-1', email: 'player@example.com' } : null,
    }),
    usePtcgCardPreferences: function useMockPreferences() {
      return { data: useSyncExternalStore(subscribe, () => store.prefs) as PtcgCardPreference[] };
    },
    useSetPtcgCardPreference: () => ({ mutate: store.set }),
    useRemovePtcgCardPreference: () => ({ mutate: store.remove }),
  };
});

serveSnapshotEachTest();
beforeEach(() => {
  store.signedIn = true;
  store.prefs = [];
  store.set.mockReset();
  store.remove.mockReset();
});

async function findDecks(list: string) {
  await renderAt('/?format=standard');
  fireEvent.change(await screen.findByLabelText('Your cards'), { target: { value: list } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Find decks' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Find decks' }));
  return screen.findAllByRole('article');
}

const GENGAR_LIST = '3 Gastly POR 48\n2 Haunter\n2 Gengar ex TEF 104';
const titles = () =>
  screen
    .queryAllByRole('article')
    .map((a) => within(a).getByRole('heading', { level: 3 }).textContent);

describe('liking and disliking a deck’s attacker', APP_TEST, () => {
  it('likes by card name, and a second tap clears it', async () => {
    const [first] = await findDecks(GENGAR_LIST);
    fireEvent.click(within(first!).getByRole('button', { name: 'Like Gengar ex' })); // findAll is non-empty
    expect(store.set).toHaveBeenCalledWith({
      userId: 'user-1',
      input: { cardName: 'Gengar ex', sentiment: 'like' },
    });

    // Simulate the profile query publishing the update independently of typing.
    act(() => {
      store.prefs = [{ cardName: 'Gengar ex', sentiment: 'like' }];
      store.listeners.forEach((notify) => notify());
    });
    const liked = await screen.findAllByRole('button', { name: 'Remove like from Gengar ex' });
    expect(liked[0]).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(liked[0]!); // findAll is non-empty
    expect(store.remove).toHaveBeenCalledWith({ userId: 'user-1', cardName: 'Gengar ex' });
  });

  it('hides decks whose attacker you disliked, behind a Show toggle', async () => {
    store.prefs = [{ cardName: 'Gengar ex', sentiment: 'dislike' }];
    await findDecks(GENGAR_LIST);
    expect(titles()).not.toContain('Gengar ex');
    expect(screen.getByText(/1 with an attacker you disliked/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(titles()).toContain('Gengar ex');
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(titles()).not.toContain('Gengar ex');
  });

  it('shows no buttons signed out', async () => {
    store.signedIn = false;
    const [first] = await findDecks(GENGAR_LIST);
    expect(within(first!).queryByRole('button', { name: /Like/ })).toBeNull(); // findAll is non-empty
  });
});
