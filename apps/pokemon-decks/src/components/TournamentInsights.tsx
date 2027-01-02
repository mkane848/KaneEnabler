import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { loadTournamentData } from '../data/catalog';
import { matchingDecks, parseSample, topTrainers } from '../data/tournaments';
import type { BuiltDeck } from '../engine/build';
import { normalizeName } from '../lib/parseList';
import { CardReference } from './CardReference';

export function TournamentInsights({ deck }: { deck: Pick<BuiltDeck, 'attacker' | 'cards'> }) {
  const [id, select] = useState('');
  const query = useQuery({
    queryKey: ['ptcg-tournaments', 'standard'],
    queryFn: async () => parseSample(await loadTournamentData()),
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    retryOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  if (query.isError)
    return (
      <p>
        Couldn’t load tournament data.{' '}
        <button className="mtg-btn mtg-btn-sm" type="button" onClick={() => void query.refetch()}>
          Retry
        </button>
      </p>
    );
  if (!query.data) return <p role="status">Loading tournament sample…</p>;
  const sample = query.data;
  const matches = matchingDecks(sample, deck.attacker.name);
  const selected = matches.find((a) => a.id === id) ?? matches[0];
  return (
    <>
      <p>
        Limitless · {sample.from} to {sample.to} · {sample.events} events · {sample.lists} Standard
        lists
      </p>
      {!selected ? (
        <p>No matching tournament lists in this sample.</p>
      ) : (
        <>
          <label>
            Archetype
            <select
              className="mtg-input"
              value={selected.id}
              onChange={(e) => select(e.target.value)}
            >
              {matches.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            {selected.appearances} of {selected.lists} {selected.name} lists included{' '}
            {deck.attacker.name} by name. Trainer figures cover the entire archetype.
          </p>
          <ul>
            {topTrainers(selected).map((t) => {
              const rows = deck.cards.filter(
                (l) => normalizeName(l.card.name) === normalizeName(t.name),
              );
              const count = rows.reduce((n, l) => n + l.count, 0);
              return (
                <li key={t.name}>
                  {rows[0] ? <CardReference card={rows[0].card} /> : t.name} · {t.lists}/
                  {selected.lists} lists · typically {t.copies} · your deck {count}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
