/**
 * Pure pieces of the Archidekt baseline report: how the owner's own
 * vocabulary (Archidekt card categories and deck tags) lines up with what
 * the engine infers, and where each deck's real commander lands in the
 * recommender's ranking. `run-report.ts` does the database work and writes
 * REPORT.md; everything here is testable without a seeded database.
 */
import {
  hasActiveRole,
  signalKey,
  type SignalKey,
  type SignalMatch,
} from '../../src/services/signals';
import { FUNCTION_BY_KEY, type FunctionKey } from '../../src/services/cardFunctions';

/**
 * The owner's labels mapped onto engine archetype keys. An entry is an
 * archetype (`"counters"`) or a qualified signal key (`"counters:+1/+1"`,
 * `"kindred:Goblin"`). An empty list means "a real role with no engine
 * counterpart yet" — Ramp, Removal — which is itself a finding. `ignore`
 * holds labels that organise a list rather than describe a plan
 * (Land, Maybeboard, card-type groupings). `broader` marks labels whose keys
 * cover only part of what the owner means — "card draw is a subset of card
 * advantage" — so a tagged card outside those keys is uncovered, not missed.
 */
export interface CategoryMap {
  ignore: string[];
  labels: Record<string, string[]>;
  broader?: string[];
}

export type LabelMapping =
  | { kind: 'ignored' }
  | { kind: 'unmapped' }
  | { kind: 'noCounterpart' }
  | { kind: 'mapped'; keys: string[]; broader: boolean };

/** Case- and apostrophe-insensitive, so "Card Advantage" and "card advantage" are one label. */
export function normalizeLabel(label: string): string {
  return label.trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
}

export function lookupLabel(map: CategoryMap, label: string): LabelMapping {
  const key = normalizeLabel(label);
  if (map.ignore.some((l) => normalizeLabel(l) === key)) return { kind: 'ignored' };
  const entry = Object.entries(map.labels).find(([l]) => normalizeLabel(l) === key);
  if (!entry) return { kind: 'unmapped' };
  if (entry[1].length === 0) return { kind: 'noCounterpart' };
  const broader = (map.broader ?? []).some((l) => normalizeLabel(l) === key);
  return { kind: 'mapped', keys: entry[1], broader };
}

/** `"counters"` matches every counters signal; `"counters:+1/+1"` only that qualifier. */
export function matchesKey(entry: string, signal: SignalKey): boolean {
  return entry === signal.archetype || entry === signalKey(signal);
}

/**
 * `"fn:removal"` matches a card doing that job; `"fn:ramp"` any job in that
 * group — see cardFunctions.ts. These name what a card *does*, not a theme.
 */
export function matchesFunction(entry: string, fn: FunctionKey): boolean {
  if (!entry.startsWith('fn:')) return false;
  const want = entry.slice(3);
  return want === fn || want === FUNCTION_BY_KEY.get(fn)?.group;
}

/**
 * Does the engine attribute this card to any of these keys — an archetype in
 * an active role, or (for `fn:` entries) a job the card does?
 */
export function engineAttributes(
  signals: SignalMatch[] | undefined,
  keys: string[],
  functions: FunctionKey[] = [],
): boolean {
  return (
    (signals ?? []).some(
      (s) => hasActiveRole(s.roles) && keys.some((entry) => matchesKey(entry, s)),
    ) || functions.some((fn) => keys.some((entry) => matchesFunction(entry, fn)))
  );
}

export interface ReportCard {
  name: string;
  oracleId: string;
  categories: string[];
}

export interface CategoryComparison {
  category: string;
  keys: string[];
  tagged: number;
  /** The label means more than its keys (`CategoryMap.broader`): `ownerOnly` is coverage, not a miss. */
  broader: boolean;
  /** Owner-tagged cards the engine also attributes to these keys. */
  agreed: string[];
  /** Owner-tagged, engine silent — a miss, or for a broader label merely outside its keys. */
  ownerOnly: string[];
  /** Engine-attributed, but tagged with no category of the owner's that maps to an overlapping key. */
  engineOnly: string[];
}

/**
 * Compares every mapped category in one deck. A card the engine reads as
 * card draw but the owner filed under "Card Advantage" rather than "Draw" is
 * not an engine-only extra for "Draw" — both labels map to `cardDraw`, so
 * either one counts as the owner having claimed it.
 */
export function compareCategories(
  cards: ReportCard[],
  signalsByCard: Map<string, SignalMatch[]>,
  map: CategoryMap,
  functionsByCard: Map<string, FunctionKey[]> = new Map(),
): CategoryComparison[] {
  const mapped = new Map<string, string[]>();
  const broader = new Set<string>();
  for (const card of cards) {
    for (const category of card.categories) {
      const m = lookupLabel(map, category);
      if (m.kind !== 'mapped') continue;
      mapped.set(category, m.keys);
      if (m.broader) broader.add(category);
    }
  }

  const byName = (a: string, b: string) => a.localeCompare(b, 'en');
  return [...mapped.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([category, keys]) => {
      const overlapping = new Set(
        [...mapped.entries()]
          .filter(([, other]) => other.some((k) => keys.includes(k)))
          .map(([name]) => name),
      );
      const tagged = cards.filter((c) => c.categories.includes(category));
      const attributed = (c: ReportCard) =>
        engineAttributes(signalsByCard.get(c.oracleId), keys, functionsByCard.get(c.oracleId));
      return {
        category,
        keys,
        broader: broader.has(category),
        tagged: tagged.length,
        agreed: tagged
          .filter(attributed)
          .map((c) => c.name)
          .sort(byName),
        ownerOnly: tagged
          .filter((c) => !attributed(c))
          .map((c) => c.name)
          .sort(byName),
        engineOnly: cards
          .filter((c) => attributed(c) && !c.categories.some((cat) => overlapping.has(cat)))
          .map((c) => c.name)
          .sort(byName),
      };
    });
}

export interface ThemeRef {
  archetype: string;
  qualifier?: string;
  label: string;
}

export type TagStatus = 'detected' | 'missed' | 'noCounterpart' | 'unmapped' | 'ignored';

export function tagStatus(map: CategoryMap, tag: string, themes: ThemeRef[]): TagStatus {
  const m = lookupLabel(map, tag);
  if (m.kind !== 'mapped') return m.kind;
  return themes.some((t) => m.keys.some((entry) => matchesKey(entry, t))) ? 'detected' : 'missed';
}

/**
 * Themes the engine reports that none of the deck's own tags or categories
 * claim — a possible phantom theme (corpus README's Trazyn note), or a real
 * axis the owner never labelled. Either is worth a look.
 */
export function unclaimedThemes(map: CategoryMap, labels: string[], themes: ThemeRef[]): string[] {
  const keys = labels.flatMap((l) => {
    const m = lookupLabel(map, l);
    return m.kind === 'mapped' ? m.keys : [];
  });
  return themes.filter((t) => !keys.some((entry) => matchesKey(entry, t))).map((t) => t.label);
}

/** 1-based rank of the unit whose cards are exactly these oracle ids, or null if it wasn't scored. */
export function commanderRank(
  ranked: { cards: { oracle_id: string }[] }[],
  commanderOracleIds: string[],
): number | null {
  const want = [...commanderOracleIds].sort().join('+');
  const index = ranked.findIndex(
    (s) =>
      s.cards
        .map((c) => c.oracle_id)
        .sort()
        .join('+') === want,
  );
  return index === -1 ? null : index + 1;
}

export interface RecallSummary {
  decks: number;
  atK: { k: number; hits: number }[];
  /** Median rank across all decks, an unranked deck counting as last; null when that lands on one. */
  median: number | null;
}

export function recallSummary(ranks: (number | null)[], ks: number[] = [1, 5, 20]): RecallSummary {
  const sorted = ranks.map((r) => r ?? Infinity).sort((a, b) => a - b);
  let median: number | null = null;
  if (sorted.length > 0) {
    const mid = Math.floor(sorted.length / 2);
    // Indices are in range: mid and mid-1 both lie inside a non-empty array
    // whenever they are read (mid-1 only for an even, hence >= 2, length).
    const value = sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
    median = Number.isFinite(value) ? value : null;
  }
  return {
    decks: ranks.length,
    atK: ks.map((k) => ({ k, hits: ranks.filter((r) => r !== null && r <= k).length })),
    median,
  };
}

/** The parts of a deck-analysis loop theme the report reads. */
export interface LoopRef {
  label: string;
  complete: boolean;
  redundancy?: number;
  slots: { label: string; filled: boolean; optional: boolean }[];
}

/** One loop as the report states it: assembled with its redundancy, or
 * which required jobs it still lacks. */
export function describeLoop(loop: LoopRef): string {
  if (loop.complete) return `${loop.label} (assembled, ${loop.redundancy ?? 1} deep)`;
  const missing = loop.slots.filter((s) => !s.optional && !s.filled).map((s) => s.label);
  return `${loop.label} (missing ${missing.join(', ')})`;
}
