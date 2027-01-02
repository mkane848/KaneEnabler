/** @vitest-environment node */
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
