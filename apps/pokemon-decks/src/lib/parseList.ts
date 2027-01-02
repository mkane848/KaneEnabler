/**
 * Reads a pasted card list — a Pokémon TCG Live export ("4 Iono PAL 185"
 * under "Pokémon: 12" / "Trainer: 36" / "Energy: 12" headers) or plain
 * "count name" / bare-name lines — into catalog cards.
 *
 * A line with a set code and number resolves to that exact print. A set code
 * isn't unique (`30th` and `30th-c` both print `30C`), so every set with the
 * code is tried. Anything that doesn't resolve that way falls back to the
 * name. Nothing is guessed: what doesn't resolve is reported, with why.
 */
import type { PtcgCard } from '@ptcg/rules';
import type { Catalog } from '../data/catalog';

export interface ParsedEntry {
  card: PtcgCard;
  count: number;
}

export interface UnmatchedLine {
  line: string;
  reason: string;
}

export interface Evidence extends ParsedEntry {
  line: number;
  resolution: 'exact' | 'nameOnly' | 'fallback' | 'ambiguous';
  alternatives?: PtcgCard[];
}

export interface ParsedList {
  evidence: Evidence[];
  entries: ParsedEntry[];
  unmatched: UnmatchedLine[];
  /** Cards across every resolved line. */
  total: number;
}

const HEADER = /^(?:pok[eé]mon|trainers?|energy|total cards)\s*:?\s*\d*\s*$/i;
const WITH_PRINT = /^(\d+)\s*x?\s+(.+?)\s+([A-Za-z0-9-]{2,6})\s+([A-Za-z]{0,4}\d+[a-z]?)$/;
const WITH_COUNT = /^(\d+)\s*x?\s+(.+)$/;

/** Straight and curly apostrophes, case and spacing — the differences a paste introduces. */
export function normalizeName(name: string): string {
  return name.replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/** "005" and "5" are the same collector number; "SV85" stays "SV85". */
function normalizeNumber(n: string): string {
  return n.toUpperCase().replace(/^([A-Z]*)0+(\d)/, '$1$2');
}

export function createResolver(catalog: Catalog) {
  const byPrint = new Map<string, PtcgCard>();
  const byName = new Map<string, PtcgCard>();
  for (const card of catalog.cards) {
    byPrint.set(`${card.setId}|${normalizeNumber(card.localId)}`, card);
    const key = normalizeName(card.name);
    byName.set(key, card);
  }

  const byCode = (code: string, number: string, name: string) => {
    const matches: PtcgCard[] = [];
    for (const set of catalog.setsByCode.get(code.toUpperCase()) ?? []) {
      const card = byPrint.get(`${set.id}|${normalizeNumber(number)}`);
      if (card && normalizeName(card.name) === normalizeName(name)) matches.push(card);
    }
    return matches;
  };

  const byNameOnly = (name: string): PtcgCard | undefined => {
    // The newest print stands in for the name; ownership counts by name anyway.
    return byName.get(normalizeName(name));
  };

  return { byCode, byNameOnly };
}

// Catalogs are immutable for the lifetime of a loaded format. Reuse the lookup tables across edits.
const resolvers = new WeakMap<Catalog, ReturnType<typeof createResolver>>();

export function parseList(text: string, catalog: Catalog): ParsedList {
  let resolve = resolvers.get(catalog);
  if (!resolve) {
    resolve = createResolver(catalog);
    resolvers.set(catalog, resolve);
  }
  const counts = new Map<string, ParsedEntry>();
  const unmatched: UnmatchedLine[] = [];

  const evidence: Evidence[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    let resolution: Evidence['resolution'] = 'nameOnly';
    let alternatives: PtcgCard[] | undefined;
    const line = raw.replace(/^[\s*•-]+/, '').trim();
    if (!line || HEADER.test(line)) continue;

    let count = 1;
    let card: PtcgCard | undefined;
    let name = line;
    const printed = WITH_PRINT.exec(line);
    if (printed) {
      count = Number(printed[1]);
      name = printed[2]!; // the regex's second group always matches
      // A print only counts if its name agrees with the line: a mistyped set
      // code otherwise lands silently on an unrelated card.
      const matches = resolve.byCode(printed[3]!, printed[4]!, name);
      resolution = matches.length === 1 ? 'exact' : matches.length ? 'ambiguous' : 'fallback';
      if (resolution === 'ambiguous') alternatives = matches;
      card = matches[0] ?? resolve.byNameOnly(name);
    } else {
      const counted = WITH_COUNT.exec(line);
      if (counted) {
        count = Number(counted[1]);
        name = counted[2]!; // always matches
      }
      card = resolve.byNameOnly(name);
    }

    if (!card) {
      unmatched.push({
        line: raw.trim(),
        reason: `No card named “${name}” in this format's card pool.`,
      });
      continue;
    }
    if (count <= 0) continue;
    evidence.push({ line: index + 1, card, count, resolution, alternatives });
    const prev = counts.get(card.id);
    counts.set(card.id, { card, count: (prev?.count ?? 0) + count });
  }

  const entries = [...counts.values()];
  return { evidence, entries, unmatched, total: entries.reduce((n, e) => n + e.count, 0) };
}
