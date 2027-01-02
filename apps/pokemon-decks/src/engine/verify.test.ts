/** @vitest-environment node */
import { recommendDecks } from './recommend';
import { summarizeOwned } from './collection';
import { expect, it } from 'vitest';
import { testCatalog, realCard } from '../test/catalog';
import { buildPool } from './pool';
import { indexEvidence } from './verify';
import { parseList } from '../lib/parseList';

const catalog = testCatalog('standard');
const pool = buildPool(catalog, 'standard');
const line = (id: string, count = 1) => ({
  card: realCard(catalog, id),
  count,
  owned: 0,
  slot: 'line' as const,
});
const verify = (text: string) => indexEvidence(parseList(text, catalog).evidence, pool);

it('reserves exact copies first and never consumes them twice', () => {
  const check = verify('1 Gengar ex TEF 104');
  const result = check([line('sv05-193'), line('sv05-104')]);
  expect(result.map((r) => r.confirmed)).toEqual([0, 1]);
  expect(check([line('sv05-193')])[0]?.confirmed).toBe(1);
});
it('keeps unverified quantities out of confirmed and missing totals', () => {
  const rows = verify('1 Gengar ex TEF 104\n2 Gengar ex\n1 Gengar ex XXX 1')([line('sv05-104', 4)]);
  expect(rows[0]).toMatchObject({ confirmed: 1, review: 3, missing: 0 });
});
it('does not fill a slot with a different attack', () => {
  const rows = verify('1 Gastly TEF 102')([line('sv03.5-092')]);
  expect(rows[0]).toMatchObject({ confirmed: 0, review: 0, missing: 1 });
  expect(rows[0]?.comparisons.size).toBe(1);
});

it('compares whitespace in nested rules text without ignoring actual text changes', () => {
  const source = realCard(catalog, 'sv05-104');
  const ability = source.abilities![0]!;
  const copy = {
    ...source,
    abilities: [{ ...ability, effect: ability.effect.replaceAll(' ', ' \n ') }],
  };
  const check = indexEvidence([{ line: 1, card: copy, count: 1, resolution: 'exact' }], pool);
  expect(check([line('sv05-193')])[0]?.confirmed).toBe(1);
});

it('requires review for incomplete data even when both records lack it', () => {
  const source = { ...realCard(catalog, 'sv05-104'), weaknesses: undefined };
  const target = line('sv05-193');
  const check = indexEvidence([{ line: 1, card: source, count: 1, resolution: 'exact' }], pool);
  expect(check([{ ...target, card: { ...target.card, weaknesses: undefined } }])[0]).toMatchObject({
    confirmed: 0,
    review: 1,
  });
});

it('does not confirm a matching alternate outside the active format', () => {
  const restricted = {
    ...pool,
    catalog: { ...catalog, legality: { ...catalog.legality, isLegal: () => false } },
  };
  const check = indexEvidence(parseList('1 Gengar ex TEF 104', catalog).evidence, restricted);
  expect(check([line('sv05-193')])[0]).toMatchObject({ confirmed: 0, review: 1, missing: 0 });
});

it('accounts for all 60 slots in every result and starts fresh for each deck', () => {
  const parsed = parseList(
    '3 Gastly TEF 102\n2 Haunter\n2 Gengar ex TEF 104\n8 Basic Darkness Energy',
    catalog,
  );
  const check = indexEvidence(parsed.evidence, pool);
  const decks = recommendDecks(pool, summarizeOwned(parsed.entries, pool.energyTypes));
  expect(decks.length).toBeGreaterThan(0);
  for (const deck of decks) {
    const rows = check(deck.cards);
    expect(rows.reduce((n, r) => n + r.confirmed + r.review + r.missing, 0)).toBe(60);
    expect(rows.reduce((n, r) => n + r.confirmed + r.review, 0)).toBeLessThanOrEqual(parsed.total);
    expect(rows.map((r) => r.confirmed)).toEqual(check(deck.cards).map((r) => r.confirmed));
  }
});
