import { isBasicEnergy, isPokemon, type PtcgCard } from '@ptcg/rules';
import type { Evidence } from '../lib/parseList';
import { basicEnergyType, type Pool } from './pool';
import type { DeckLine } from './build';

function complete(c: PtcgCard) {
  if (!isPokemon(c)) return !!c.effect?.trim() && !!(c.trainerType || c.energyType);
  return (
    c.hp != null &&
    c.stage &&
    (!['Stage1', 'Stage2'].includes(c.stage) || c.evolveFrom) &&
    !c.abilities?.some((a) => !a.name.trim() || !a.effect.trim()) &&
    !c.attacks?.some((a) => !a.name.trim()) &&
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

export type PrintField = (typeof fields)[number];

function normalized(value: unknown) {
  return JSON.stringify(value, (_, v: unknown) =>
    typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v,
  );
}

export function comparePrints(a: PtcgCard, b: PtcgCard) {
  const differences = fields.filter((field) => normalized(a[field]) !== normalized(b[field]));
  const conflict = differences.some((field) => a[field] != null && b[field] != null);
  const uncertain = differences.length > 0 || !complete(a) || !complete(b);
  const status: Match = conflict ? 'different' : uncertain ? 'review' : 'equivalent';
  return { differences, status };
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
    const relation = comparePrints(card, e.card).status;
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
