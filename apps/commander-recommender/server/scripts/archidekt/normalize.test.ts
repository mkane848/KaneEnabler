import { describe, expect, it } from 'vitest';
import type { ListedDeck } from './client';
import { inDeckSize, normalizeDeck, planFetch, serializeSnapshot } from './normalize';

// Shaped after a real `GET /api/decks/<id>/` response (field names verbatim,
// observed 2026-11-30), trimmed to what normalizeDeck reads plus a little of
// what it must ignore.
function rawDeck() {
  return {
    id: 7377626,
    name: 'Infinite Necrons',
    updatedAt: '2026-10-01T12:00:00.000000Z',
    edhBracket: 3,
    deckTags: [
      { id: 2, tag: 39, deck: 7377626, name: 'Necrons', position: 'M-510000' },
      { id: 1, tag: 25, deck: 7377626, name: 'Graveyard', position: 'M-500000' },
    ],
    categories: [
      { id: 1, name: 'Ramp', isPremier: false, includedInDeck: true, includedInPrice: true },
      { id: 2, name: 'Commander', isPremier: true, includedInDeck: true, includedInPrice: true },
      {
        id: 3,
        name: 'Maybeboard',
        isPremier: false,
        includedInDeck: false,
        includedInPrice: false,
      },
    ],
    cards: [
      {
        quantity: 1,
        categories: ['Ramp'],
        deletedAt: null,
        card: {
          uid: 'print-sol-ring',
          oracleCard: { name: 'Sol Ring', uid: 'oracle-sol-ring', text: 'never stored' },
        },
      },
      {
        quantity: 1,
        categories: ['Commander'],
        deletedAt: null,
        card: {
          uid: 'print-trazyn',
          oracleCard: { name: 'Trazyn the Infinite', uid: 'oracle-trazyn' },
        },
      },
      {
        quantity: 1,
        categories: ['Ramp', 'Maybeboard'],
        deletedAt: null,
        card: { uid: 'print-signet', oracleCard: { name: 'Arcane Signet', uid: 'oracle-signet' } },
      },
      {
        quantity: 30,
        categories: [],
        deletedAt: null,
        card: { uid: 'print-swamp', oracleCard: { name: 'Swamp', uid: 'oracle-swamp' } },
      },
      {
        quantity: 1,
        categories: ['Ramp'],
        deletedAt: '2026-09-01T00:00:00Z',
        card: { uid: 'print-gone', oracleCard: { name: 'Deleted Card', uid: 'oracle-gone' } },
      },
    ],
  };
}

describe('normalizeDeck', () => {
  it('keeps names and ids only, sorted, with tags in the owner’s order', () => {
    const snap = normalizeDeck(rawDeck());
    expect(snap.url).toBe('https://archidekt.com/decks/7377626');
    expect(snap.deckTags).toEqual(['Graveyard', 'Necrons']);
    expect(snap.categories.map((c) => c.name)).toEqual(['Commander', 'Maybeboard', 'Ramp']);
    expect(snap.cards.map((c) => c.name)).toEqual([
      'Arcane Signet',
      'Sol Ring',
      'Swamp',
      'Trazyn the Infinite',
    ]);
    expect(JSON.stringify(snap)).not.toContain('never stored');
  });

  it('drops deleted entries and keeps a Maybeboard card out of the deck', () => {
    const snap = normalizeDeck(rawDeck());
    expect(snap.cards.find((c) => c.name === 'Deleted Card')).toBeUndefined();
    expect(snap.cards.find((c) => c.name === 'Arcane Signet')?.inDeck).toBe(false);
    expect(snap.cards.find((c) => c.name === 'Swamp')?.inDeck).toBe(true);
    expect(inDeckSize(snap)).toBe(32);
  });

  it('reads the commander from the Commander category, falling back to a premier one', () => {
    expect(normalizeDeck(rawDeck()).commanders).toEqual([
      { name: 'Trazyn the Infinite', oracleId: 'oracle-trazyn' },
    ]);

    const renamed = rawDeck();
    renamed.categories[1]!.name = 'Leader'; // index 1 is the Commander category above
    renamed.cards[1]!.categories = ['Leader']; // index 1 is Trazyn above
    expect(normalizeDeck(renamed).commanders.map((c) => c.name)).toEqual(['Trazyn the Infinite']);
  });

  it('serializes identically for identical input, so an unchanged refresh has no diff', () => {
    expect(serializeSnapshot(normalizeDeck(rawDeck()))).toBe(
      serializeSnapshot(normalizeDeck(rawDeck())),
    );
  });

  it('rejects a response missing its identity', () => {
    expect(() => normalizeDeck({ name: 'x' })).toThrow(/missing/);
  });
});

describe('planFetch', () => {
  const listed = (id: number, updatedAt: string, extra: Partial<ListedDeck> = {}): ListedDeck => ({
    id,
    name: `Deck ${id}`,
    updatedAt,
    deckFormat: 3,
    private: false,
    owner: { username: 'KeMiX' },
    ...extra,
  });

  it('fetches only new or changed decks and marks vanished ones stale', () => {
    const existing = new Map([
      [1, 't1'],
      [2, 't2'],
      [9, 't9'],
    ]);
    const plan = planFetch(
      [listed(1, 't1'), listed(2, 't2-new'), listed(3, 't3')],
      'kemix',
      existing,
    );
    expect(plan.toFetch.map((d) => d.id)).toEqual([2, 3]);
    expect(plan.stale).toEqual([9]);
  });

  it('skips private decks, other formats and other owners — and a private deck goes stale', () => {
    const plan = planFetch(
      [
        listed(1, 't1', { private: true }),
        listed(2, 't2', { deckFormat: 1 }),
        listed(3, 't3', { owner: { username: 'someoneElse' } }),
        listed(4, 't4'),
      ],
      'KeMiX',
      new Map([[1, 't1']]),
    );
    expect(plan.skippedPrivate.map((d) => d.id)).toEqual([1]);
    expect(plan.eligible.map((d) => d.id)).toEqual([4]);
    expect(plan.stale).toEqual([1]);
  });

  it('re-fetches everything under --force', () => {
    const plan = planFetch([listed(1, 't1')], 'KeMiX', new Map([[1, 't1']]), true);
    expect(plan.toFetch.map((d) => d.id)).toEqual([1]);
  });
});
