import { isBasicEnergy, isPokemon, type PtcgCard } from '@ptcg/rules';
import type { Evidence } from '../lib/parseList';
import { basicEnergyType, type Pool } from './pool';
import type { DeckLine } from './build';

function complete(c: PtcgCard) {
  if (!isPokemon(c)) return !!c.effect && !!(c.trainerType || c.energyType);
  return (
    c.hp != null &&
    c.stage &&
    c.types?.length &&
    c.retreat != null &&
    c.weaknesses &&
    c.resistances &&
    (c.attacks?.length || c.abilities?.length)
  );
}

const fields = [
  'category',
  'stage',
  'suffix',
  'hp',
  'types',
  'evolveFrom',
  'abilities',
  'attacks',
  'retreat',
  'weaknesses',
  'resistances',
  'effect',
  'trainerType',
  'energyType',
] as const;

function compare(a: PtcgCard, b: PtcgCard) {
  let uncertain = !complete(a) || !complete(b);
  for (const field of fields) {
    if (JSON.stringify(a[field]) === JSON.stringify(b[field])) continue;
    if (a[field] == null || b[field] == null) uncertain = true;
    else return 'different';
  }
  return uncertain ? 'review' : 'equivalent';
}

type Match = 'exact' | 'equivalent' | 'review' | 'different';

export function indexEvidence(entries: Evidence[], pool: Pool) {
  const key = (card: PtcgCard) =>
    isBasicEnergy(card) ? (basicEnergyType(card, pool.energyTypes) ?? card.name) : card.name;
  const groups = new Map<string, Evidence[]>();
  for (const entry of entries) {
    const name = key(entry.card);
    const group = groups.get(name) ?? [];
    group.push(entry);
    groups.set(name, group);
  }

  function match(card: PtcgCard, e: Evidence): Match {
    if (isBasicEnergy(card) && isBasicEnergy(e.card)) return 'equivalent';
    if (e.resolution !== 'exact') return 'review';
    if (e.card.id === card.id) return 'exact';
    const relation = compare(card, e.card);
    if (relation === 'equivalent' && !pool.catalog.legality.isLegal(e.card, pool.format))
      return 'review';
    return relation;
  }

  return (lines: DeckLine[]) => {
    const remaining = new Map<Evidence, number>();
    const rows = lines.map((line) => ({
      line,
      confirmed: 0,
      review: 0,
      missing: line.count,
      comparisons: new Set<PtcgCard>(),
      candidates: (groups.get(key(line.card)) ?? []).map((entry) => ({
        entry,
        status: match(line.card, entry),
      })),
    }));
    // Reserve exact copies across the whole deck before another row can consume them.
    for (const pass of ['exact', 'equivalent', 'review'] as const) {
      for (const row of rows) {
        for (const { entry, status } of row.candidates) {
          if (!row.missing) break;
          if (status !== pass) continue;
          const available = remaining.get(entry) ?? entry.count;
          const used = Math.min(available, row.missing);
          remaining.set(entry, available - used);
          row.missing -= used;
          if (pass === 'review') {
            row.review += used;
            if (used && entry.resolution === 'exact') row.comparisons.add(entry.card);
          } else row.confirmed += used;
        }
      }
    }
    for (const row of rows) {
      if (row.missing)
        for (const { entry, status } of row.candidates) {
          if (status === 'different') row.comparisons.add(entry.card);
        }
    }
    return rows;
  };
}
export type Verify = ReturnType<typeof indexEvidence>;
