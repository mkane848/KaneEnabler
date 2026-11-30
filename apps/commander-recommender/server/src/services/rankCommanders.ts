import { findSignalsByOracleIds, getBackgroundCards, getCommanderCandidates } from '../db';
import { buildCommanderUnits, type CommanderUnit } from './partners';
import type { SignalMatch } from './signals';
import {
  buildCollectionProfile,
  scoreCommanders,
  selectSuggestions,
  type CollectionProfile,
  type CommanderSuggestion,
  type OwnedCard,
} from './synergy';

/** Every legal commander unit, with each candidate card's own signals. */
export interface CommanderPool {
  units: CommanderUnit[];
  candidateSignals: Map<string, SignalMatch[]>;
}

/**
 * Independent of the submitted list, so a caller ranking many lists (the
 * Archidekt baseline report) builds it once rather than per list.
 */
export function loadCommanderPool(): CommanderPool {
  const units = buildCommanderUnits(getCommanderCandidates(), getBackgroundCards());
  // Candidates' own signals come from the same precomputed relationship
  // layer as the deck analysis, not recomputed against the submitted list's
  // vocabulary — a commander that cares about a type earns that signal
  // whether or not the list happens to own a card of it. This also means a
  // card in several Partner pairs is looked up once, not reprocessed per
  // pairing (see docs/rules-audit.md item 9).
  const candidateOracleIds = new Set(units.flatMap((u) => u.cards.map((c) => c.oracle_id)));
  return { units, candidateSignals: findSignalsByOracleIds([...candidateOracleIds]) };
}

export interface CommanderRanking extends CommanderPool {
  profile: CollectionProfile;
  /** Every unit with an identity fit and a real signal, best first. */
  scored: CommanderSuggestion[];
  selected: CommanderSuggestion[];
  weakMatchesOnly: boolean;
}

/**
 * The recommender's ranking, shared by `POST /api/recommend` and the
 * Archidekt baseline report so the report always measures what users get.
 *
 * Two bars, not one. scoreCommanders drops anything with no identity fit or
 * no real signal; selectSuggestions then drops the long tail whose whole
 * case is a single bare-minimum signal, which is what made result counts run
 * into four figures. Still no cap beyond that — the client owns pagination
 * over whatever survives, since it needs the full set for the filter bar's
 * counts and options anyway.
 */
export function rankCommanders(
  owned: OwnedCard[],
  pool: CommanderPool = loadCommanderPool(),
): CommanderRanking {
  const profile = buildCollectionProfile(owned);
  const scored = scoreCommanders(pool.units, profile, owned, pool.candidateSignals);
  const { suggestions: selected, weakMatchesOnly } = selectSuggestions(scored);
  return { ...pool, profile, scored, selected, weakMatchesOnly };
}
