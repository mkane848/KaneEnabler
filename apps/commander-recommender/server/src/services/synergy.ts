/**
 * Scoring: which commander best fits a submitted card list, and why.
 *
 * The "what counts as a synergy" question lives in `signals.ts` — this file
 * is about turning the signals a commander and a list share into a ranking.
 * The split matters: adding an archetype should mean editing a catalog, not
 * touching the scorer.
 */
import { isWithinColorIdentity } from '@mtg/rules';
import { parseJsonArray, type CardRow } from '../types';
import { LOOP_ARCHETYPES, lifecycleFor } from './lifecycle';
import type { CommanderUnit } from './partners';
import {
  buildCardFacts,
  buildVocabulary,
  definingRequirement,
  detectSignals,
  hasActiveRole,
  manaLoopCloses,
  signalKey,
  type CardFacts,
  type Role,
  type SignalMatch,
  type Vocabulary,
} from './signals';

export interface OwnedCard {
  row: CardRow;
  quantity: number;
}

export interface CollectionProfile {
  colorCounts: Record<string, number>;
  /** Creature types and keywords actually present in the list. Signal
   * detection is scoped to these — a type nobody owns can't support
   * anything, and scoping keeps the per-candidate work small. */
  creatureTypes: string[];
  keywords: string[];
  /** Lookup tables built once from the two lists above, so signal detection
   * costs one map lookup per word rather than a regex per type in Magic. */
  vocabulary: Vocabulary;
  /** Cards participating in each archetype, in any role. Indexed by archetype
   * rather than by full signal key so a qualified commander signal can filter
   * a small bucket instead of rescanning the list. */
  archetypeCards: Record<string, OwnedCard[]>;
  /** Per-card facts, kept for qualifier checks during scoring. */
  factsByCard: Map<string, CardFacts>;
  /** Every signal each owned card produces on its own — the full list, not
   * deduped by archetype like `archetypeCards`. Kept so scoring can check
   * whether a citing card actually plays the archetype's defining role,
   * without re-running detection per commander per card. */
  signalsByCard: Map<string, SignalMatch[]>;
  totalCards: number;
}

/** One of the user's cards, as cited in a suggestion's explanation. */
export interface SupportingCard {
  name: string;
  quantity: number;
  typeLine: string | null;
  isGameChanger: boolean;
  manaValue: number | null;
  /** Printed cost, e.g. "{2}{B}{B}". Null for lands and anything without
   * one. Carried alongside manaValue because the two answer different
   * questions: manaValue sorts, manaCost is what a player reads. */
  manaCost: string | null;
  imageUri: string | null;
  backImageUri: string | null;
  backName: string | null;
  scryfallUri: string | null;
}

/** An archetype the commander shares with the list. */
export interface ThemeSupport {
  key: string;
  label: string;
  description: string;
  cards: SupportingCard[];
  /** The archetype's catalog key ('goWide') and, when this match is
   * restricted to one creature type/keyword/etc., the qualifier itself — see
   * `signals.ts`'s `ArchetypeDef.qualifiable`. `archetypeLabel` is the
   * stable unqualified display name ("Go-Wide Combat") even when `label`
   * itself is qualified ("Go-Wide Combat (Dinosaur)") — the client groups
   * same-archetype, different-qualifier entries under it rather than
   * showing one flat chip per qualifier. */
  archetype: string;
  qualifier?: string;
  archetypeLabel: string;
  points: number;
}

/** A creature type the commander cares about and the list can field. */
export interface KindredSupport {
  type: string;
  cards: SupportingCard[];
  points: number;
}

/** A keyword the commander actively cares about — grants it, or triggers off
 * it. Merely sharing a keyword is not a signal; see `signals.ts`. */
export interface KeywordSupport {
  keyword: string;
  cards: SupportingCard[];
  points: number;
}

export interface CommanderSuggestion {
  cards: CardRow[];
  score: number;
  matchedThemes: string[];
  matchedCreatureTypes: string[];
  matchedKeywords: string[];
  includedCardCount: number;
  /** The denominator every signal's density was measured against: *distinct*
   * identity-fitting cards. Deliberately not `includedCardCount`, which sums
   * quantity and is display-only — see the comment on the two counts in
   * `scoreCommanders`. Sent on the wire so the score badge can state the
   * proportion the scoring actually used rather than one that merely looks
   * like it. */
  poolSize: number;
  themeSupport: ThemeSupport[];
  kindredSupport: KindredSupport[];
  keywordSupport: KeywordSupport[];
  gameChangerCards: SupportingCard[];
  /** oracle_ids of every card cited as a signal supporter, i.e. cards this
   * commander actually *wants* — distinct from `includedCardCount`, which is
   * mere colour-identity fit (every card in a five-colour commander's
   * identity counts toward that whether or not it supports anything). The
   * coverage pass (`services/coverage.ts`) keys off this, not fit. Internal
   * only — never put on the wire; `SupportingCard` carries no `oracle_id`
   * today, and adding one there would grow every citation in the response
   * (see `docs/response-size.md`). */
  citedOracleIds: string[];
}

export function toSupportingCard({ row, quantity }: OwnedCard): SupportingCard {
  return {
    name: row.name,
    quantity,
    typeLine: row.type_line,
    isGameChanger: !!row.game_changer,
    manaValue: row.cmc,
    manaCost: row.mana_cost,
    imageUri: row.image_uri,
    backImageUri: row.back_image_uri ?? null,
    backName: row.back_name ?? null,
    scryfallUri: row.scryfall_uri,
  };
}

/**
 * The per-request half of the signal engine: re-deriving signals for the
 * submitted collection on every call. It's deterministic for a given list
 * (same cards, same order, same quantities → same profile), and users
 * re-paste a list with one card changed constantly. A small in-memory LRU
 * keyed on the ordered (oracle_id, quantity) sequence removes the expensive
 * repeat work without any infrastructure — single process, bounded memory.
 *
 * The cache returns the *same* `CollectionProfile` instance on a hit, so
 * nothing downstream may mutate it. That invariant already holds: the
 * scorers (`scoreCommanders`, `analyzeDeck`, `buildCoverage`) read it, and
 * the only mutation happens here, during construction.
 */
const PROFILE_CACHE_MAX = 100;
const profileCache = new Map<string, CollectionProfile>();

function buildCollectionProfileUncached(owned: OwnedCard[]): CollectionProfile {
  const colorCounts: Record<string, number> = {};
  const creatureTypeSet = new Set<string>();
  const keywordSet = new Set<string>();
  let totalCards = 0;

  // First pass: what vocabulary does this list even contain? Signal detection
  // needs to know which creature types and keywords are worth looking for
  // before it can look for them.
  for (const { row, quantity } of owned) {
    totalCards += quantity;
    for (const color of parseJsonArray(row.color_identity)) {
      colorCounts[color] = (colorCounts[color] ?? 0) + quantity;
    }
    for (const type of parseJsonArray(row.creature_types)) creatureTypeSet.add(type);
    for (const keyword of parseJsonArray(row.keywords)) keywordSet.add(keyword);
  }

  const creatureTypes = [...creatureTypeSet];
  const keywords = [...keywordSet];

  // Second pass: what does each card actually do?
  const archetypeCards: Record<string, OwnedCard[]> = {};
  const factsByCard = new Map<string, CardFacts>();
  const signalsByCard = new Map<string, SignalMatch[]>();

  const vocabulary = buildVocabulary(creatureTypes, keywords);

  for (const entry of owned) {
    const facts = buildCardFacts(entry.row, vocabulary);
    factsByCard.set(entry.row.oracle_id, facts);
    const signals = detectSignals(facts, vocabulary);
    signalsByCard.set(entry.row.oracle_id, signals);
    const seen = new Set<string>();
    for (const signal of signals) {
      // One bucket entry per archetype, even if a card matches it at several
      // qualifiers — the bucket is a candidate set, not a count.
      if (seen.has(signal.archetype)) continue;
      seen.add(signal.archetype);
      (archetypeCards[signal.archetype] ??= []).push(entry);
    }
    // Every creature is a candidate for Creature Variety; which ones count
    // is decided per commander by typeDisjointCreatures.
    if (facts.cardTypes.includes('Creature') && !seen.has('creatureVariety')) {
      (archetypeCards.creatureVariety ??= []).push(entry);
    }
  }

  return {
    colorCounts,
    creatureTypes,
    keywords,
    vocabulary,
    archetypeCards,
    factsByCard,
    signalsByCard,
    totalCards,
  };
}

export function buildCollectionProfile(owned: OwnedCard[]): CollectionProfile {
  // Key on the full row content, not just oracle_id: the profile reads the
  // row's colors, text, types and keywords, and two lists sharing oracle_ids
  // but differing in any of those must not collide. In production the row is
  // resolved from SQLite by oracle_id (so oracle_id does determine the row),
  // but keying on the whole row also keeps the cache honest under test
  // fixtures that reuse a bare id with different bodies.
  const key = JSON.stringify(owned.map((entry) => ({ row: entry.row, quantity: entry.quantity })));
  const cached = profileCache.get(key);
  if (cached) {
    // Refresh LRU ordering so the cache keeps the most-recently-used entries.
    profileCache.delete(key);
    profileCache.set(key, cached);
    return cached;
  }

  const profile = buildCollectionProfileUncached(owned);
  profileCache.set(key, profile);
  if (profileCache.size > PROFILE_CACHE_MAX) {
    // Drop the least-recently-used entry. Map iteration order is insertion
    // order, so the first key is the oldest.
    const oldest = profileCache.keys().next().value as string | undefined;
    if (oldest !== undefined) profileCache.delete(oldest);
  }
  return profile;
}

// A commander unit is jointly "the commander" (702.124e), so signals are
// unioned across both cards rather than checked per-card: a Partner pair
// matches anything either half of it would match solo.
function unitColorIdentity(unit: CommanderUnit): Set<string> {
  const set = new Set<string>();
  for (const card of unit.cards) {
    for (const c of parseJsonArray(card.color_identity)) set.add(c);
  }
  return set;
}

/**
 * Every signal the unit shows, with roles unioned across its cards.
 *
 * Reads the relationship layer precomputed at import time (`card_signals` —
 * see `db.ts`'s `findSignalsByOracleIds`) rather than recomputing from the
 * collection's own vocabulary. That vocabulary is scoped to types/keywords
 * *present in the submitted list* (see `CollectionProfile.creatureTypes`),
 * which is correct for a supporting card — it has to be in the list to
 * support anything — but was also being used for the *candidate*, whose own
 * relationships don't depend on what anyone happened to paste: a commander
 * that cares about Vampires cares about them whether or not the list has
 * any. Recomputing per request also meant a card appearing in k Partner
 * pairs was processed k+1 times per request instead of looked up once.
 */
function unitSignals(
  unit: CommanderUnit,
  signalsByOracleId: Map<string, SignalMatch[]>,
): SignalMatch[] {
  const merged = new Map<string, SignalMatch>();
  for (const card of unit.cards) {
    for (const signal of signalsByOracleId.get(card.oracle_id) ?? []) {
      const key = signalKey(signal);
      const existing = merged.get(key);
      if (existing) {
        existing.roles = [...new Set<Role>([...existing.roles, ...signal.roles])];
      } else {
        merged.set(key, { ...signal, roles: [...signal.roles] });
      }
    }
  }
  return [...merged.values()];
}

/**
 * Whether a card's own detected signals contain `archetype`, either
 * unqualified or under the same qualifier — the containment relation Phase B
 * calls "unqualified supports qualified, never the reverse"
 * (docs/signals-rework.md). Wilhelt's generic reanimation spells never name
 * Zombies, but they back "Reanimator (Zombie)" all the same, because a card
 * that names no restriction of its own supports every restricted variant; a
 * card restricted to a *different* qualifier (a Dwarf lord backstopping an
 * Elf kindred signal) does not. Shared by `supporterMatches` (which cards can
 * be cited at all) and `playsDefiningRole` (which of those cards care about
 * it) — the same relation, used twice.
 *
 * `qualifier === '*'` is kindred's own wildcard (Herald's Horn, Vanquisher's
 * Banner — docs/signals-rework.md Phase E): a card reading "choose a
 * creature type" supports every kindred qualifier the same way an
 * unqualified signal does, so it's accepted here too. No other archetype
 * ever produces a `'*'` qualifier, so this is safe to check unconditionally
 * rather than gating it on `archetype === 'kindred'`.
 *
 * A Changeling card (CR 702.73a — Realmwalker, Chomping Changeling; Phase E)
 * takes the plain `s.qualifier === undefined` branch above rather than a
 * dedicated case: `detectKindred` pushes it as a genuinely unqualified
 * kindred signal (`is` only), since "this card is every creature type" is
 * the same unconditional relation Wilhelt's unqualified reanimation spell
 * already uses — unlike the wildcard, it needs no gate in `groupByTheme` or
 * here, because crediting it to a specific type is not a guess about a
 * future player choice.
 */
export function ownSignalContains(
  ownSignals: SignalMatch[],
  archetype: string,
  qualifier: string | undefined,
): SignalMatch | undefined {
  return ownSignals.find(
    (s) =>
      s.archetype === archetype &&
      (s.qualifier === undefined || s.qualifier === '*' || s.qualifier === qualifier),
  );
}

/**
 * Whether a card from the list can be cited in support of a commander's
 * signal.
 *
 * An unqualified signal accepts any card that participates in the archetype.
 * A *qualified* one additionally accepts a card whose own signal for the same
 * archetype is unqualified and carries a role beyond bare `produces`
 * (`ownSignalContains`, plus the roles check below) — Wilhelt's own generic
 * reanimation spells support "Reanimator (Zombie)" this way, since a
 * `rewards`-role effect ("return target creature card from your graveyard")
 * operates on a flexible, at-the-table choice that genuinely could be a
 * Zombie. A card whose own signal is `produces`-only doesn't get this pass:
 * `produces` makes something *fixed* by the card's own text — Young
 * Pyromancer always makes an Elemental, never a God — so no amount of it
 * being a good generic Aristocrats card makes it relevant to a God-specific
 * one. Failing both, a card that's simply *of* that subtype itself still
 * counts: Sliver Gravemother's reanimation only pays off Slivers, so an
 * ordinary Sliver creature supports "Reanimator (Sliver)" just by existing,
 * with no reanimator signal of its own at all. A card with none of these
 * supports nothing.
 *
 * The "merely unqualified own signal still counts" fallback (both its
 * text-derived form above and its now-narrower produces exclusion) is
 * deliberately *not* extended to a signal whose qualifier was borrowed from
 * the commander's own kindred signal rather than stated in the archetype's
 * own text (`signal.qualifierSource === 'kindred'` — see `detectSignals`).
 * Ajani, Nacatl Pariah's Go-Wide Combat (Cat) is weaker, inferred evidence
 * than Wilhelt's own text actually restricting Reanimator to Zombies, so an
 * unrelated card merely sharing the unqualified archetype must not count —
 * it needs to be a Cat, produce one, or carry its own Cat-qualified signal.
 */
export function supporterMatches(
  signal: SignalMatch,
  facts: CardFacts | undefined,
  ownSignals: SignalMatch[],
): boolean {
  if (!signal.qualifier) return true;
  const hasOwnSupport =
    signal.qualifierSource === 'kindred'
      ? ownSignals.some((s) => s.archetype === signal.archetype && s.qualifier === signal.qualifier)
      : (() => {
          const own = ownSignalContains(ownSignals, signal.archetype, signal.qualifier);
          if (!own) return false;
          // An exact qualifier match ("Cat" backing "Cat") or the kindred
          // wildcard ('*') is already proven relevant regardless of role —
          // only the *unqualified* fallback (own.qualifier undefined) needs
          // the produces exclusion, since that's the case where nothing on
          // the card itself ties it to this specific qualifier at all.
          if (own.qualifier !== undefined) return true;
          return own.roles.some((r) => r !== 'produces');
        })();
  if (hasOwnSupport) return true;
  if (!facts) return false;
  if (signal.qualifierKind === 'creatureType') {
    return (
      facts.creatureTypes.includes(signal.qualifier) ||
      facts.producedTokenTypes.includes(signal.qualifier)
    );
  }
  if (signal.qualifierKind === 'keyword') {
    return facts.keywords.includes(signal.qualifier);
  }
  if (signal.qualifierKind === 'cardType') {
    return facts.cardTypes.includes(signal.qualifier);
  }
  if (signal.qualifierKind === 'permanentSubtype') {
    return facts.permanentSubtypes.includes(signal.qualifier);
  }
  if (signal.qualifierKind === 'counterType') {
    return facts.counterKinds.includes(signal.qualifier);
  }
  if (signal.qualifierKind === 'gameState') {
    return facts.gameStates.includes(signal.qualifier);
  }
  return true;
}

/**
 * Whether a citing card actually plays an archetype's defining role, rather
 * than merely belonging to it — the "cares, not shares" rule applied to how
 * many *supporting* cards a signal can point to, not just whether it can
 * point to any.
 */
function playsDefiningRole(
  entry: OwnedCard,
  signal: SignalMatch,
  definingRole: Role,
  signalsByCard: Map<string, SignalMatch[]>,
): boolean {
  const own = signalsByCard.get(entry.row.oracle_id) ?? [];
  return (
    ownSignalContains(own, signal.archetype, signal.qualifier)?.roles.includes(definingRole) ??
    false
  );
}

/**
 * Whether a loop's jobs are all done between the commander and the list.
 *
 * A loop is not "enough cards that care" — it is one card per job (see the
 * loop specs in lifecycle.ts), and the commander is usually one of those
 * cards: Kalamax is the per-lap payoff, Isilu the returner, Trazyn the host
 * that turns a self-untapping rock into an engine. So each required slot is
 * filled by the commander's own roles or by supporters', and an Untap Mana
 * Engine must also net mana once the commander's card is counted.
 */
function loopAssembles(
  unit: CommanderUnit,
  signal: SignalMatch,
  supporters: OwnedCard[],
  profile: CollectionProfile,
): boolean {
  const spec = lifecycleFor(signal.archetype);
  if (!spec) return false;
  const supporterRoles = supporters.map(
    (entry) =>
      ownSignalContains(
        profile.signalsByCard.get(entry.row.oracle_id) ?? [],
        signal.archetype,
        signal.qualifier,
      )?.roles ?? [],
  );
  const assembled = spec.slots
    .filter((slot) => !slot.optional)
    .every((slot) => {
      const fills = (roles: Role[]) => slot.roles.some((role) => roles.includes(role));
      const count = supporterRoles.filter(fills).length + (fills(signal.roles) ? 1 : 0);
      return count >= slot.minimum;
    });
  if (!assembled || signal.archetype !== 'manaLoop') return assembled;
  return manaLoopCloses(
    [...unit.cards, ...supporters.map((entry) => entry.row)].map((card) => ({
      oracleText: card.oracle_text ?? '',
      typeLine: card.type_line ?? '',
    })),
  );
}

// Require at least this many *citable* cards — i.e. after narrowing to this
// specific commander's own color identity, not the whole list's global
// count — for a signal to count. A signal below this is dropped from scoring
// entirely, not just hidden: a commander ranked on something the user can't
// verify is a commander ranked on nothing.
const MIN_SIGNAL_COUNT = 3;

// A second, higher bar: a signal citing this many distinct cards is not just
// real but *deep* enough to earn the bonus below.
const DEEP_SIGNAL_COUNT = 5;

// How much each card beyond DEEP_SIGNAL_COUNT adds, flat — not scaled by
// density. Density alone means a deep signal on a 300-card list is worth
// almost nothing even though 8 supporting cards is a real deck's worth of a
// theme; the bonus is measured in the cards themselves.
const DEPTH_BONUS_PER_CARD = 1;

/**
 * Drops kindred's own wildcard cards ("choose a creature type") from a
 * qualifier's supporter list unless the deck already has real structural
 * depth in that type — the same relation `groupByTheme` (deckAnalysis.ts)
 * gates its wildcard fold on, applied here to scoring instead of deck
 * summary.
 *
 * `ownSignalContains` lets a wildcard card support *any* kindred qualifier,
 * which is correct in principle (it would genuinely help whichever type gets
 * chosen) — but left ungated, every wildcard card in the list backs *every*
 * kindred-caring commander in the entire pool at once. Verified against the
 * real First Sliver corpus deck: its 8 flexible tribal engines (Herald's
 * Horn, Vanquisher's Banner, etc.) gave commanders for types the deck owns
 * zero real cards of — Kithkin, Ooze, Mercenary, Archer — "8 supporting
 * cards" apiece, which drowned out every real kindred signal in the
 * suggestion pool. A wildcard card only counts once the qualifier already
 * has real bodies of its own.
 */
function gateWildcardKindredSupporters(
  supporters: OwnedCard[],
  qualifier: string,
  signalsByCard: Map<string, SignalMatch[]>,
): OwnedCard[] {
  const isRealBody = (entry: OwnedCard) =>
    (signalsByCard.get(entry.row.oracle_id) ?? []).some(
      (s) => s.archetype === 'kindred' && s.qualifier === qualifier && s.roles.includes('is'),
    );
  if (supporters.filter(isRealBody).length >= MIN_SIGNAL_COUNT) return supporters;

  const isWildcardOnly = (entry: OwnedCard) => {
    const own = signalsByCard.get(entry.row.oracle_id) ?? [];
    const hasRealSignal = own.some((s) => s.archetype === 'kindred' && s.qualifier === qualifier);
    return !hasRealSignal && own.some((s) => s.archetype === 'kindred' && s.qualifier === '*');
  };
  return supporters.filter((entry) => !isWildcardOnly(entry));
}

// Each signal past the strongest is discounted by this factor, so a wide,
// generic spread of archetypes can no longer out-accumulate one deep,
// specific synergy. An infinite run of equal signals converges to
// 1 / (1 - factor), so 0.7 caps pure breadth at ~3.3x the best single match.
const DIMINISHING_FACTOR = 0.7;

// A Partner/Background pair is scored on its two strongest signals only.
// Two cards' signals together always out-accumulate one card's, so under the
// breadth sum above a pair won by stacking shallow themes, not by having the
// more relevant plan — 59% of everything that outranked the owner's real
// commanders across their 33 Archidekt decks was a pair. The owner's rule
// (2026-12-05): a pair outranks only when its combined plan is actually more
// relevant. Measured on that baseline: top-20 recall 11 → 15, median rank
// 60 → 33, and their own partner deck (Tenth Doctor + Rose) improved too.
// Single commanders keep the full breadth sum.
const PAIR_SIGNALS_COUNTED = 2;

export interface ScoreCommandersOptions {
  /** Overrides `MIN_SIGNAL_COUNT` — the coverage pass (`services/coverage.ts`)
   * relaxes this to 1 for its second-tier pass over a shortlist already
   * narrowed by identity and shared archetype, where the ordinary bar would
   * exclude every narrow-identity commander from a wide, rainbow pool. */
  minSignalCount?: number;
}

/**
 * The creatures a Creature Variety payoff could actually hit: each brings a
 * creature type no other cited creature has, so the count is how many
 * different hits Radagast's dig can find rather than how many creatures the
 * list holds. Ten Elves are one hit, not ten. A changeling shares every
 * type, and a creature with no type has none to bring, so neither counts.
 * Greedy in name order, so the result is stable for the same list.
 */
export function typeDisjointCreatures(
  entries: OwnedCard[],
  factsByCard: Map<string, CardFacts>,
): OwnedCard[] {
  const used = new Set<string>();
  const picked: OwnedCard[] = [];
  for (const entry of [...entries].sort((a, b) => a.row.name.localeCompare(b.row.name))) {
    const facts = factsByCard.get(entry.row.oracle_id);
    if (!facts || facts.isChangeling || facts.creatureTypes.length === 0) continue;
    if (facts.creatureTypes.some((type) => used.has(type))) continue;
    for (const type of facts.creatureTypes) used.add(type);
    picked.push(entry);
  }
  return picked;
}

/**
 * Scores each candidate commander against the collection profile.
 *
 * A candidate needs a non-zero color-identity overlap AND at least one signal
 * it *actively* participates in — see `ACTIVE_ROLES` in signals.ts. Merely
 * being a Goblin, or merely having Trample, never qualifies anything.
 *
 * Only cards that fit the commander's color identity are cited, since a card
 * you couldn't legally run under that commander is not a reason to pick it.
 * Colour identity decides which cards are eligible and scores nothing by
 * itself — breadth of identity is what lets a commander play your cards,
 * never a reason to prefer one.
 */
export function scoreCommanders(
  units: CommanderUnit[],
  profile: CollectionProfile,
  owned: OwnedCard[],
  candidateSignals: Map<string, SignalMatch[]>,
  options: ScoreCommandersOptions = {},
): CommanderSuggestion[] {
  const minSignalCount = options.minSignalCount ?? MIN_SIGNAL_COUNT;
  const suggestions: CommanderSuggestion[] = [];

  for (const unit of units) {
    const identitySet = unitColorIdentity(unit);
    const fitsIdentity = ({ row }: OwnedCard) =>
      isWithinColorIdentity(parseJsonArray(row.color_identity), identitySet);

    // Two counts on purpose. includedCardCount sums quantity and is what the
    // user is shown ("Fits N cards from your list"). The density denominator
    // counts *distinct* cards, so it shares units with the support lists.
    //
    // The denominator is every identity-fitting card, lands included. An
    // alternative — excluding lands, on the grounds that they're
    // infrastructure every deck needs equally rather than evidence of fit —
    // is recorded in handoff.md as a future avenue, not taken here.
    let includedCardCount = 0;
    let includedDistinctCount = 0;
    for (const entry of owned) {
      if (fitsIdentity(entry)) {
        includedCardCount += entry.quantity;
        includedDistinctCount += 1;
      }
    }
    if (includedCardCount === 0) continue;

    // Only signals the unit actively engages with. This one filter is the
    // generalised "cares, not shares" rule: it covers kindred (Silas Renn is
    // a Human but no Human commander), keywords (having Trample is not a
    // deck), and every archetype at once.
    const active = unitSignals(unit, candidateSignals).filter((s) => hasActiveRole(s.roles));

    const matched: { signal: SignalMatch; cards: SupportingCard[] }[] = [];
    const citedOracleIds = new Set<string>();
    for (const signal of active) {
      const bucket = profile.archetypeCards[signal.archetype] ?? [];
      let supporters = bucket.filter(
        (entry) =>
          fitsIdentity(entry) &&
          supporterMatches(
            signal,
            profile.factsByCard.get(entry.row.oracle_id),
            profile.signalsByCard.get(entry.row.oracle_id) ?? [],
          ),
      );
      if (signal.archetype === 'kindred' && signal.qualifier && signal.qualifier !== '*') {
        supporters = gateWildcardKindredSupporters(
          supporters,
          signal.qualifier,
          profile.signalsByCard,
        );
      }
      if (signal.archetype === 'creatureVariety') {
        supporters = typeDisjointCreatures(supporters, profile.factsByCard);
      }
      if (supporters.length < minSignalCount) continue;

      if (LOOP_ARCHETYPES.has(signal.archetype)) {
        if (!loopAssembles(unit, signal, supporters, profile)) continue;
        for (const entry of supporters) citedOracleIds.add(entry.row.oracle_id);
        matched.push({ signal, cards: supporters.map(toSupportingCard) });
        continue;
      }

      // Membership counts cards; caring makes a theme. A signal citing
      // MIN_SIGNAL_COUNT cards that all merely belong (fetchlands, but no
      // landfall payoff) is not real evidence — see definingRequirement.
      const { role: definingRole, minimum } = definingRequirement(
        signal.archetype,
        signal.qualifier,
      );
      const caringCount = supporters.filter((entry) =>
        playsDefiningRole(entry, signal, definingRole, profile.signalsByCard),
      ).length;
      // A commander whose own text plays the defining role *is* the payoff —
      // Trazyn rewards self-mill, Ognis rewards hasty attackers, Maralen
      // rewards Elves and Faeries — so the 99 only has to supply the
      // resource (still minSignalCount cards of it). Demanding a second
      // payoff in the list left all three unscorable for their own decks.
      //
      // Kindred drops its ×2 entirely once the commander cares: lords are
      // nice to have, not what makes a deck kindred (owner decisions,
      // 2026-12-05) — fourteen Faeries under Maralen are a Faerie deck.
      // Lands Matter keeps one list payoff: its members are fetchlands, which
      // every mana base runs, so without one any landfall commander read as
      // a lands deck on seven fetches (a Doctor Who deck, measured). A deck
      // summary has no commander, so analyzeDeck keeps the full minimum.
      const commanderCares = signal.roles.includes(definingRole);
      const listMinimum = !commanderCares
        ? minimum
        : signal.archetype === 'kindred'
          ? 0
          : minimum - 1;
      if (caringCount < listMinimum) continue;

      for (const entry of supporters) citedOracleIds.add(entry.row.oracle_id);
      matched.push({ signal, cards: supporters.map(toSupportingCard) });
    }

    if (matched.length === 0) continue;

    const gameChangerCards = owned
      .filter((entry) => entry.row.game_changer && fitsIdentity(entry))
      .map(toSupportingCard);

    const pool = Math.max(includedDistinctCount, 1);
    const density = (supporting: number) => supporting / pool;

    // Breadth: every signal contributes, but each past the strongest is worth
    // less than the last. Depth: a flat bonus per card beyond the deep-signal
    // floor, never diluted by how large the rest of the list is.
    const breadthScore = matched
      .map(({ signal, cards }) => density(cards.length) * signal.weight)
      .sort((a, b) => b - a)
      .reduce((sum, raw, rank) => sum + raw * DIMINISHING_FACTOR ** rank, 0);

    const depthBonus = (supporting: number) =>
      Math.max(0, supporting - DEEP_SIGNAL_COUNT + 1) * DEPTH_BONUS_PER_CARD;

    const depthScore = matched.reduce((sum, { cards }) => sum + depthBonus(cards.length), 0);

    // The same two terms attributed back to the signal that earned them — its
    // breadth contribution at its own rank, plus its own depth bonus — so the
    // score badge can show what actually drove a number rather than
    // describing the formula. Computed alongside the sums above rather than
    // replacing them: re-associating the addition moves the total in its last
    // float digit, and that total is what every suggestion is ranked by.
    const ranked = matched.map((entry) => ({
      entry,
      raw: density(entry.cards.length) * entry.signal.weight,
    }));
    ranked.sort((a, b) => b.raw - a.raw);
    const points = new Map<(typeof matched)[number], number>();
    ranked.forEach(({ entry, raw }, rank) => {
      points.set(entry, raw * DIMINISHING_FACTOR ** rank + depthBonus(entry.cards.length));
    });
    // A pair's signals beyond its strongest PAIR_SIGNALS_COUNTED still cite
    // their cards (what the pair would use) but contribute nothing, so the
    // badge's per-signal breakdown still adds up to the score.
    if (unit.cards.length > 1) {
      [...points.entries()]
        .sort(([, a], [, b]) => b - a)
        .slice(PAIR_SIGNALS_COUNTED)
        .forEach(([entry]) => points.set(entry, 0));
    }
    const score =
      unit.cards.length > 1
        ? [...points.values()].reduce((sum, p) => sum + p, 0)
        : breadthScore + depthScore;
    // Every key was put there from `matched` itself, one entry per iteration.
    const pointsFor = (entry: (typeof matched)[number]) => points.get(entry)!;

    // Mapped back onto the three support lists the API and client already
    // speak. Kindred and keyword-care are the two qualifier-generated
    // families; everything else is an archetype.
    const kindredSupport: KindredSupport[] = matched
      .filter(({ signal }) => signal.archetype === 'kindred')
      // detectKindred (signals.ts) always sets qualifier to the creature
      // type for every 'kindred' signal it produces — the filter above
      // guarantees every signal reaching here came from there.
      .map((entry) => ({
        type: entry.signal.qualifier!,
        cards: entry.cards,
        points: pointsFor(entry),
      }));

    const keywordSupport: KeywordSupport[] = matched
      .filter(({ signal }) => signal.archetype === 'keywordCare')
      // Same guarantee as kindredSupport above, via detectKeywordCare
      // (signals.ts), which always sets qualifier to the keyword itself.
      .map((entry) => ({
        keyword: entry.signal.qualifier!,
        cards: entry.cards,
        points: pointsFor(entry),
      }));

    const themeSupport: ThemeSupport[] = matched
      .filter(({ signal }) => signal.archetype !== 'kindred' && signal.archetype !== 'keywordCare')
      .map((entry) => ({
        key: signalKey(entry.signal),
        label: entry.signal.label,
        description: entry.signal.description,
        cards: entry.cards,
        archetype: entry.signal.archetype,
        qualifier: entry.signal.qualifier,
        points: pointsFor(entry),
        // `signal` here always came from `unitSignals`, i.e. `db.ts`'s
        // `findSignalsByOracleIds` reading the precomputed `card_signals`
        // table (see this function's own comment on why) — never straight
        // from `detectSignals`. That path rebuilds every signal's display
        // fields via `archetypeDisplay`, which always sets archetypeLabel,
        // so this is safe unconditionally.
        archetypeLabel: entry.signal.archetypeLabel!,
      }));

    suggestions.push({
      cards: unit.cards,
      score,
      matchedThemes: themeSupport.map((t) => t.label),
      matchedCreatureTypes: kindredSupport.map((k) => k.type),
      matchedKeywords: keywordSupport.map((k) => k.keyword),
      includedCardCount,
      poolSize: includedDistinctCount,
      themeSupport,
      kindredSupport,
      keywordSupport,
      gameChangerCards,
      citedOracleIds: [...citedOracleIds],
    });
  }

  suggestions.sort((a, b) => b.score - a.score);
  return suggestions;
}

/**
 * How many suggestions to fall back to when none of them clear the quality
 * bar. One page's worth — enough to be useful, few enough that it reads as
 * "here's the closest we found" rather than a real ranking.
 */
const WEAK_MATCH_FALLBACK = 12;

/** Every signal's supporting-card count, across all three families. */
function signalSizes(suggestion: CommanderSuggestion): number[] {
  return [
    ...suggestion.themeSupport.map((t) => t.cards.length),
    ...suggestion.kindredSupport.map((k) => k.cards.length),
    ...suggestion.keywordSupport.map((k) => k.cards.length),
  ];
}

/** How much evidence sits behind a suggestion, on the same structural terms
 * the selection bar below is written in. Sent on the wire so the score badge
 * can say how far to trust a number — the score itself is unbounded and
 * comparable only within one list, so it cannot answer that on its own. */
export type EvidenceStrength = 'strong' | 'moderate' | 'thin';

/**
 * How strong a suggestion's case is, as opposed to a coincidence.
 *
 * A commander whose entire case is *one* signal sitting at exactly
 * MIN_SIGNAL_COUNT has told us nothing: on a real graveyard list, 877
 * commanders came back matching the same one archetype on the same three
 * cards, every one scoring between 3.3 and 5.0. Sorting that is meaningless
 * — they are genuinely indistinguishable, because they are all just "a
 * commander that sacrifices creatures".
 *
 * So the bar is depth *or* breadth: one signal deep enough to matter, or
 * more than one signal at all. `strong` is both at once. Note these are
 * structural tests rather than score thresholds. A fixed score floor cannot
 * work here — the same number that trims a focused kindred list (top score
 * 51.9) wipes out every result for a list whose whole range is 3.3 to 5.0.
 */
export function evidenceStrength(suggestion: CommanderSuggestion): EvidenceStrength {
  const sizes = signalSizes(suggestion);
  const broad = sizes.length >= 2;
  const deep = sizes.some((size) => size >= DEEP_SIGNAL_COUNT);
  if (broad && deep) return 'strong';
  if (broad || deep) return 'moderate';
  return 'thin';
}

/** Whether a suggestion is worth showing. Defined in terms of the tiers above
 * rather than repeating their thresholds, so the bar the engine enforces and
 * the strength the client displays cannot drift apart. */
function isMeaningfulMatch(suggestion: CommanderSuggestion): boolean {
  return evidenceStrength(suggestion) !== 'thin';
}

export interface SelectedSuggestions {
  suggestions: CommanderSuggestion[];
  /**
   * True when nothing cleared the bar and these are just the closest
   * matches. The caller should say so rather than presenting them as
   * confident recommendations.
   */
  weakMatchesOnly: boolean;
}

/**
 * Narrows scored suggestions to the ones worth showing.
 *
 * Deliberately not a cap on how many come back: a list with a genuinely deep
 * theme should return everything that fits it. What gets cut is the long
 * tail of commanders matching one bare-minimum signal, which is what made
 * result counts run to four figures.
 *
 * When *nothing* clears the bar the list simply has no strong pattern. That
 * is worth saying out loud, but not worth answering with an empty page, so a
 * short flagged fallback comes back instead.
 */
export function selectSuggestions(scored: CommanderSuggestion[]): SelectedSuggestions {
  const meaningful = scored.filter(isMeaningfulMatch);
  if (meaningful.length > 0) return { suggestions: meaningful, weakMatchesOnly: false };
  return { suggestions: scored.slice(0, WEAK_MATCH_FALLBACK), weakMatchesOnly: true };
}
