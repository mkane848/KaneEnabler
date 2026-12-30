/** @vitest-environment node */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  aggregateDecks,
  createCardNamer,
  formatSnapshot,
  MAX_EVENTS,
  pickTournaments,
  snapshotProblems,
} from './tournamentDecks.mjs';

const card = (name, count, set = 'TST', number = '1') => ({ name, count, set, number });
const byOwnName = (c) => c.name;

/** A made-up 60-card list: four of one Pokémon, the given Trainers, Energy to fill. */
function list(id, trainer, pokemon = [card('Testmon', 4)]) {
  const used = [...pokemon, ...trainer].reduce((n, c) => n + c.count, 0);
  const energy = [card('Fire Energy', 60 - used)];
  return { archetype: { id, name: `${id} deck` }, pokemon, trainer, energy };
}
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));

describe('pickTournaments', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const event = (id, daysAgo, players) => ({
    id,
    players,
    date: new Date(now - daysAgo * 86_400_000).toISOString(),
  });

  it('takes the largest events that have finished in the last 30 days', () => {
    const events = [
      event('running', 0.5, 500),
      event('small', 5, 8),
      event('mid', 5, 40),
      event('big', 29, 200),
      event('old', 31, 900),
    ];
    expect(pickTournaments(events, now).map((e) => e.id)).toEqual(['big', 'mid']);
  });

  it(`takes at most ${MAX_EVENTS}, so a run stays within its requests`, () => {
    const events = times(60, (i) => event(`e${i}`, 5, 100 + i));
    expect(pickTournaments(events, now)).toHaveLength(MAX_EVENTS);
  });

  it('leaves out an event whose date or size it cannot read', () => {
    const events = [
      { id: 'a', date: 'soon', players: 50 },
      { ...event('b', 5, 50), players: NaN },
    ];
    expect(pickTournaments(events, now)).toEqual([]);
  });
});

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const readJson = (...file) => JSON.parse(readFileSync(path.join(publicDir, ...file), 'utf8'));
const cards = readdirSync(path.join(publicDir, 'data', 'series')).flatMap((f) =>
  readJson('data', 'series', f),
);

describe('createCardNamer', () => {
  const nameOf = createCardNamer(readJson('data', 'index.json').sets, cards);

  it('gives both prints of a card the same name', () => {
    expect(nameOf(card('Legendary Pyroduct', 1, 'DLR', '94'))).toBe('Legendary Pyroduct');
    expect(nameOf(card('Legendary Pyroduct', 1, 'DLR', '95'))).toBe('Legendary Pyroduct');
  });

  it('ignores case and the kind of apostrophe', () => {
    expect(nameOf(card('boss’s orders', 1))).toBe("Boss's Orders");
  });

  it('falls back to the set code and number, with or without leading zeros', () => {
    expect(nameOf(card('Another Spelling', 1, 'dlr', '94'))).toBe('Legendary Pyroduct');
    expect(nameOf(card('Another Spelling', 1, 'DLR', '094'))).toBe('Legendary Pyroduct');
    expect(nameOf(card('Another Spelling', 1, 'NOPE', '94'))).toBeUndefined();
  });

  it('does not guess when two sets share a code and number', () => {
    const sets = [
      { id: 'one', code: 'DUP' },
      { id: 'two', code: 'DUP' },
    ];
    const name = createCardNamer(sets, [
      { name: 'First', setId: 'one', localId: '1' },
      { name: 'Second', setId: 'two', localId: '1' },
    ]);
    expect(name(card('Neither', 1, 'DUP', '1'))).toBeUndefined();
  });
});

describe('aggregateDecks', () => {
  it('counts the lists that run each card and the copies most of them run', () => {
    const decks = [
      ...times(7, () => list('fire', [card('Search', 4), card('Draw', 3)])),
      ...times(3, () => list('fire', [card('Search', 2)])),
    ];
    const { archetypes } = aggregateDecks(decks, byOwnName);
    expect(archetypes).toEqual([
      {
        id: 'fire',
        name: 'fire deck',
        lists: 10,
        pokemon: [{ name: 'Testmon', lists: 10, copies: 4 }],
        trainers: [
          { name: 'Search', lists: 10, copies: 4 },
          { name: 'Draw', lists: 7, copies: 3 },
        ],
      },
    ]);
  });

  it('adds up two prints of a card in one list', () => {
    const decks = times(10, () => list('fire', [card('Pyro', 1), card('Pyro', 2, 'TST', '2')]));
    expect(aggregateDecks(decks, byOwnName).archetypes[0].trainers).toEqual([
      { name: 'Pyro', lists: 10, copies: 3 },
    ]);
  });

  it('leaves out rare archetypes, personal picks and incomplete lists', () => {
    const incomplete = { ...list('fire', [card('Search', 4)]), energy: [] };
    const decks = [
      ...times(20, (i) => list('fire', [card('Search', 4), ...(i ? [] : [card('Odd', 1)])])),
      ...times(9, () => list('rare', [card('Search', 4)])),
      incomplete,
    ];
    const { lists, archetypes } = aggregateDecks(decks, byOwnName);
    expect(lists).toBe(29);
    expect(archetypes.map((a) => [a.id, a.lists])).toEqual([['fire', 20]]);
    expect(archetypes[0].trainers.map((t) => t.name)).toEqual(['Search']);
  });

  it('reports the cards it could not match', () => {
    const decks = times(10, () => list('fire', [card('New', 4, 'NEW', '7')]));
    const result = aggregateDecks(decks, (c) => (c.name === 'New' ? undefined : c.name));
    expect(result.unmatched).toEqual(['New (NEW 7)']);
    expect(result.matchedShare).toBe(0.5);
  });
});

describe('snapshotProblems and formatSnapshot', () => {
  const decks = ['a', 'b', 'c', 'd', 'e'].flatMap((id) =>
    times(40, () => list(id, [card('Search', 4)])),
  );
  const { lists, archetypes } = aggregateDecks(decks, byOwnName);
  const source = { name: 'Test', url: 'https://example.com', attribution: 'Test data' };
  const dates = { from: '2026-12-01', to: '2026-12-28' };
  const good = { source, format: 'standard', ...dates, events: 5, lists, archetypes };
  const names = new Set(['Testmon', 'Search']);

  it('passes a sound snapshot and survives being written and read', () => {
    expect(snapshotProblems(good, names)).toEqual([]);
    expect(JSON.parse(formatSnapshot(good))).toEqual(good);
  });

  it('names what is wrong with a thin or broken one', () => {
    expect(snapshotProblems({ ...good, lists: 12, archetypes: [] }, names)).toEqual([
      'only 12 complete lists',
      'only 0 archetypes',
    ]);
    expect(snapshotProblems(good, new Set(['Testmon']))).toContain('a: unknown card Search');
  });
});

// The first refresh adds the file; until then there is nothing to check.
describe.skipIf(!existsSync(path.join(publicDir, 'tournaments', 'standard.json')))(
  'the committed tournament data',
  () => {
    it('is sound, names only cards we have, and credits Limitless', () => {
      const snapshot = readJson('tournaments', 'standard.json');
      expect(snapshotProblems(snapshot, new Set(cards.map((c) => c.name)))).toEqual([]);
      expect(snapshot.source.attribution).toBe('Tournament data from Limitless');
    });

    it('holds only archetypes, card names and counts', () => {
      const { archetypes } = readJson('tournaments', 'standard.json');
      const keys = new Set(archetypes.flatMap((a) => Object.keys(a)));
      const cardKeys = new Set(
        archetypes.flatMap((a) => [...a.pokemon, ...a.trainers].flatMap((c) => Object.keys(c))),
      );
      expect([...keys].sort()).toEqual(['id', 'lists', 'name', 'pokemon', 'trainers']);
      expect([...cardKeys].sort()).toEqual(['copies', 'lists', 'name']);
    });
  },
);
