import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, fireEvent } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { TournamentInsights } from './TournamentInsights';
import { CardList } from './CardList';

afterEach(() => vi.unstubAllGlobals());

it('loads on expansion, retries only on request and shares the sample across decks', async () => {
  const sample = {
    format: 'standard',
    events: 1,
    lists: 12,
    from: '2026-12-03',
    to: '2026-12-30',
    archetypes: [
      {
        id: 'a',
        name: 'Dragapult',
        lists: 12,
        pokemon: [{ name: 'Dragapult ex', lists: 11, copies: 3 }],
        trainers: [{ name: 'Iono', lists: 8, copies: 2 }],
      },
    ],
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json(sample));
  vi.stubGlobal('fetch', fetch);
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      {['Dragapult ex', 'Gastly'].map((name) => (
        <CardList key={name} title={name}>
          <TournamentInsights
            deck={{ attacker: { id: name, setId: 'test', localId: '1', name }, cards: [] }}
          />
        </CardList>
      ))}
    </QueryClientProvider>,
  );
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Dragapult ex'));
  fireEvent.click(await screen.findByText('Retry'));
  expect(await screen.findByText(/11 of 12/)).toBeVisible();
  expect(screen.getByText(/typically 2/)).toHaveTextContent('your deck 0');
  fireEvent.click(screen.getByText('Gastly'));
  expect(await screen.findByText(/No matching tournament lists/)).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch).toHaveBeenCalledWith('/tournaments/standard.json');
});
