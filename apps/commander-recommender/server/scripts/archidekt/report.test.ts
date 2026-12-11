import { describe, expect, it } from 'vitest';
import type { SignalMatch } from '../../src/services/signals';
import {
  commanderRank,
  compareCategories,
  describeLoop,
  lookupLabel,
  matchesFunction,
  matchesKey,
  recallSummary,
  tagStatus,
  unclaimedThemes,
  type CategoryMap,
} from './report';

const map: CategoryMap = {
  ignore: ['Land', 'Maybeboard'],
  broader: ['Card Advantage'],
  labels: {
    Draw: ['cardDraw'],
    'Card Advantage': ['cardDraw'],
    Ramp: [],
    '+1/+1 Counters': ['counters:+1/+1'],
    Goblins: ['kindred:Goblin'],
  },
};

function signal(archetype: string, roles: SignalMatch['roles'], qualifier?: string): SignalMatch {
  return { archetype, label: archetype, description: '', weight: 1, roles, qualifier };
}

describe('lookupLabel', () => {
  it('distinguishes mapped, no-counterpart, ignored and unmapped, case-insensitively', () => {
    expect(lookupLabel(map, 'draw')).toEqual({
      kind: 'mapped',
      keys: ['cardDraw'],
      broader: false,
    });
    expect(lookupLabel(map, 'RAMP')).toEqual({ kind: 'noCounterpart' });
    expect(lookupLabel(map, ' land ')).toEqual({ kind: 'ignored' });
    expect(lookupLabel(map, 'Blink')).toEqual({ kind: 'unmapped' });
  });
});

describe('matchesKey', () => {
  it('matches a bare archetype against any qualifier, a qualified key only exactly', () => {
    expect(matchesKey('counters', { archetype: 'counters', qualifier: '+1/+1' })).toBe(true);
    expect(matchesKey('counters:+1/+1', { archetype: 'counters', qualifier: '+1/+1' })).toBe(true);
    expect(matchesKey('counters:+1/+1', { archetype: 'counters', qualifier: '-1/-1' })).toBe(false);
  });
});

describe('fn: entries (card functions)', () => {
  it('match a job by its own key or by its group', () => {
    expect(matchesFunction('fn:removal', 'removal')).toBe(true);
    expect(matchesFunction('fn:targetedDisruption', 'counterspell')).toBe(true);
    expect(matchesFunction('fn:ramp', 'removal')).toBe(false);
    expect(matchesFunction('removal', 'removal')).toBe(false);
  });

  it('count toward agreement alongside archetype signals', () => {
    const fnMap: CategoryMap = { ignore: [], labels: { Ramp: ['fn:ramp'] } };
    const cards = [
      { name: 'Arcane Signet', oracleId: 'a', categories: ['Ramp'] },
      { name: 'Grizzly Bears', oracleId: 'b', categories: ['Ramp'] },
      { name: 'Sol Ring', oracleId: 'c', categories: [] },
    ];
    const functions = new Map([
      ['a', ['manaRock' as const]],
      ['c', ['manaRock' as const]],
    ]);
    const [ramp] = compareCategories(cards, new Map(), fnMap, functions);
    expect(ramp).toMatchObject({
      agreed: ['Arcane Signet'],
      ownerOnly: ['Grizzly Bears'],
      engineOnly: ['Sol Ring'],
    });
  });
});

describe('compareCategories', () => {
  const cards = [
    { name: 'Rhystic Study', oracleId: 'a', categories: ['Draw'] },
    { name: 'Harmonize', oracleId: 'b', categories: ['Draw'] },
    { name: 'Phyrexian Arena', oracleId: 'c', categories: ['Card Advantage'] },
    { name: 'Mulldrifter', oracleId: 'd', categories: [] },
    { name: 'Forest', oracleId: 'e', categories: ['Land'] },
  ];
  const signals = new Map<string, SignalMatch[]>([
    ['a', [signal('cardDraw', ['produces'])]],
    ['c', [signal('cardDraw', ['produces'])]],
    ['d', [signal('cardDraw', ['produces'])]],
    // A passive role alone is not an attribution.
    ['b', [signal('cardDraw', ['is'])]],
  ]);

  it('counts agreement and misses per category', () => {
    const draw = compareCategories(cards, signals, map).find((c) => c.category === 'Draw');
    expect(draw).toMatchObject({
      tagged: 2,
      agreed: ['Rhystic Study'],
      ownerOnly: ['Harmonize'],
    });
  });

  it('flags a broader label so its uncovered cards read as outside the keys, not missed', () => {
    const comparisons = compareCategories(cards, signals, map);
    expect(lookupLabel(map, 'card advantage')).toMatchObject({ kind: 'mapped', broader: true });
    expect(comparisons.find((c) => c.category === 'Card Advantage')).toMatchObject({
      broader: true,
      agreed: ['Phyrexian Arena'],
    });
    expect(comparisons.find((c) => c.category === 'Draw')?.broader).toBe(false);
  });

  it('does not call a card engine-only when a sibling label with the same key claims it', () => {
    const draw = compareCategories(cards, signals, map).find((c) => c.category === 'Draw');
    expect(draw?.engineOnly).toEqual(['Mulldrifter']);
  });
});

describe('tags and themes', () => {
  const themes = [
    { archetype: 'kindred', qualifier: 'Goblin', label: 'Goblin Kindred' },
    { archetype: 'aristocrats', label: 'Aristocrats' },
  ];

  it('reports each tag as detected, missed, or outside the engine', () => {
    expect(tagStatus(map, 'Goblins', themes)).toBe('detected');
    expect(tagStatus(map, '+1/+1 Counters', themes)).toBe('missed');
    expect(tagStatus(map, 'Ramp', themes)).toBe('noCounterpart');
    expect(tagStatus(map, 'Stax', themes)).toBe('unmapped');
  });

  it('flags themes no owner label claims', () => {
    expect(unclaimedThemes(map, ['Goblins', 'Draw'], themes)).toEqual(['Aristocrats']);
  });
});

describe('commander recall', () => {
  const ranked = [
    { cards: [{ oracle_id: 'x' }] },
    { cards: [{ oracle_id: 'rose' }, { oracle_id: 'doctor' }] },
    { cards: [{ oracle_id: 'y' }] },
  ];

  it('finds a partner pair regardless of order, 1-based', () => {
    expect(commanderRank(ranked, ['doctor', 'rose'])).toBe(2);
    expect(commanderRank(ranked, ['rose'])).toBeNull();
  });

  it('summarises recall@k and a median that treats unranked as last', () => {
    expect(recallSummary([1, 3, 30, null], [1, 5])).toEqual({
      decks: 4,
      atK: [
        { k: 1, hits: 1 },
        { k: 5, hits: 2 },
      ],
      median: 16.5,
    });
    expect(recallSummary([1, null, null]).median).toBeNull();
    expect(recallSummary([]).median).toBeNull();
  });
});

describe('describeLoop', () => {
  const slot = (label: string, filled: boolean, optional = false) => ({ label, filled, optional });

  it('states an assembled loop with its redundancy', () => {
    expect(
      describeLoop({
        label: 'Death Loop',
        complete: true,
        redundancy: 2,
        slots: [slot('Returner', true), slot('Free outlet', true)],
      }),
    ).toBe('Death Loop (assembled, 2 deep)');
  });

  it('names the missing required jobs, never an optional one', () => {
    expect(
      describeLoop({
        label: 'Copy Chain',
        complete: false,
        slots: [slot('Copiers', true), slot('Limit-breaker', false), slot('Finisher', false, true)],
      }),
    ).toBe('Copy Chain (missing Limit-breaker)');
  });
});
