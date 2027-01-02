import { expect, it } from 'vitest';
import { parseSample, matchingDecks, topTrainers } from './tournaments';

const pokemon = [{ name: 'Dragapult ex', lists: 10, copies: 3 }];
const trainers = ['Ultra Ball', 'Iono'].map((name) => ({ name, lists: 8, copies: 2 }));
const deck = { name: 'Dragapult', id: 'b', lists: 12, pokemon, trainers };
const sample = {
  format: 'standard',
  events: 2,
  lists: 24,
  from: '2026-12-03',
  to: '2026-12-30',
  archetypes: [deck, { ...deck, id: 'a' }],
};

it('matches normalized names exactly and breaks ties deterministically', () => {
  const s = parseSample(sample);
  expect(matchingDecks(s, 'Dragapult')).toEqual([]);
  expect(matchingDecks(s, ' DRAGAPULT ex ').map((d) => d.id)).toEqual(['a', 'b']);
  expect(topTrainers(deck).map((t) => t.name)).toEqual(['Iono', 'Ultra Ball']);
});

it('rejects invalid formats, dates and samples below the privacy threshold', () => {
  for (const change of [
    { format: 'expanded' },
    { to: '2020-01-01' },
    { archetypes: [{ ...deck, lists: 9 }] },
    { lists: 2 },
  ]) {
    expect(() => parseSample({ ...sample, ...change })).toThrow();
  }
});
