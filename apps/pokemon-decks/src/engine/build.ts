/**
 * Builds one 60-card list around a main attacker.
 *
 * A heuristic skeleton, not a model of how the deck plays: the attacker's
 * evolution line, Energy for its attack costs, Trainers by role, basic Energy
 * to fill. When a collection is given, owned cards come first in every slot
 * and anything else is reported as missing. The result is always checked by
 * @ptcg/rules' validateDeck, and any violation is reported, not hidden.
 */
import {
  COPY_LIMIT,
  DECK_SIZE,
  hasRuleBox,
  isAceSpec,
  isBasicPokemon,
  isPrismStar,
  isRadiant,
  sharedPokemonTypes,
  validateDeck,
  type PtcgCard,
  type Violation,
} from '@ptcg/rules';
import { NOTHING_OWNED, ownedCount, type Owned } from './collection';
import type { Pool, PoolTrainer } from './pool';
import { abilityTypes, ROLE_TARGETS, rolesOf, type Role } from './roles';

export type Slot = 'line' | 'support' | 'partner' | 'energy' | Role;

export interface DeckLine {
  card: PtcgCard;
  count: number;
  /** Copies of this name (or Energy type) the player owns, capped at `count`. */
  owned: number;
  slot: Slot;
}

export interface BuiltDeck {
  attacker: PtcgCard;
  /** Basic → … → attacker. */
  line: PtcgCard[];
  /** Every basic Energy type the list runs, the most needed first; empty for none. */
  energyTypes: string[];
  cards: DeckLine[];
  /** Lines with fewer owned copies than the list uses. */
  missing: { card: PtcgCard; need: number }[];
  violations: Violation[];
  ownedCopies: number;
  /** Damage of the attacker's best attack, as printed (leading number). */
  bestDamage: number;
}

/** "30", "30+", "120×" → the printed number; "×20" or no damage → 0. */
export function damageValue(damage: string | undefined): number {
  const match = damage?.match(/^\d+/);
  return match ? Number(match[0]) : 0;
}

export function bestAttack(card: PtcgCard) {
  let best: NonNullable<PtcgCard['attacks']>[number] | undefined;
  for (const attack of card.attacks ?? []) {
    if (!best || damageValue(attack.damage) > damageValue(best.damage)) best = attack;
  }
  return best;
}

/**
 * The attacker's evolution line, Basic first, resolved by name through the
 * pool. Null when a link isn't legal in the format (or isn't a Pokémon at all,
 * like a Fossil Item), since the deck couldn't be built.
 */
export function resolveLine(attacker: PtcgCard, pool: Pool, owned: Owned): PtcgCard[] | null {
  const line = [attacker];
  let current = attacker;
  while (current.evolveFrom) {
    const prints = pool.pokemonByName.get(current.evolveFrom);
    if (!prints || prints.length === 0) return null;
    // Any print of the name fills the slot; prefer one the player owns, else the newest.
    const pick =
      prints.find((p) => (owned.byName.get(p.name) ?? 0) > 0) ?? prints[prints.length - 1]!; // prints is non-empty: checked above
    line.unshift(pick);
    current = pick;
    if (line.length > 3) return null; // a cycle in bad data; no real line is longer
  }
  return line;
}

/** Copies per stage, Basic first. Singleton formats run one of each. */
function lineCounts(length: number, limit: number): number[] {
  if (limit === 1) return Array.from({ length }, () => 1);
  if (length === 1) return [4];
  if (length === 2) return [4, 3];
  return [4, 2, 3];
}

/** How often each Energy type appears in the attacks' costs; {C} is any type, so it isn't counted. */
function energySymbols(attacks: NonNullable<PtcgCard['attacks']>): Map<string, number> {
  const tally = new Map<string, number>();
  for (const attack of attacks) {
    for (const t of attack.cost) if (t !== 'Colorless') tally.set(t, (tally.get(t) ?? 0) + 1);
  }
  return tally;
}

/**
 * The Energy type the attacker's costs ask for most; if they're all
 * Colorless, the type the player owns most of, else the attacker's own type.
 */
export function chooseEnergyType(attacker: PtcgCard, pool: Pool, owned: Owned): string | null {
  const tally = energySymbols(attacker.attacks ?? []);
  const byNeed = [...tally].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const byOwned = [...owned.energyByType].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const candidates = [...byNeed, ...byOwned, ...(attacker.types ?? []), ...pool.energyTypes];
  return candidates.find((t) => pool.basicEnergy.has(t)) ?? null;
}

/**
 * Every Energy type the deck runs: all the types its best attack costs, since
 * the list is built to use that attack (Dragapult ex, sv06-130, needs {R} and
 * {P}). When that attack costs only Colorless, chooseEnergyType's one pick.
 */
export function chooseEnergyTypes(attacker: PtcgCard, pool: Pool, owned: Owned): string[] {
  // Types the attack needs equally go in order of all the attacks' costs: Jolteon
  // ex (sv08.5-030) pays {R}{W}{L} for its best attack and {L} for the other.
  const all = energySymbols(attacker.attacks ?? []);
  const needed = [...costByType(attacker, pool)]
    .sort((a, b) => b[1] - a[1] || all.get(b[0])! - all.get(a[0])!) // `all` counts the best attack too
    .map(([t]) => t);
  if (needed.length > 0) return needed;
  const fallback = chooseEnergyType(attacker, pool, owned);
  return fallback ? [fallback] : [];
}

/** Symbols of each type in the best attack's cost, for types with a legal basic Energy. */
function costByType(attacker: PtcgCard, pool: Pool): Map<string, number> {
  const best = bestAttack(attacker);
  return new Map([...energySymbols(best ? [best] : [])].filter(([t]) => pool.basicEnergy.has(t)));
}

/**
 * Shares `total` basic Energy between the types in proportion to the best
 * attack's cost. Copies that don't divide evenly go to the most needed type first.
 */
export function splitEnergy(total: number, types: readonly string[], cost: Map<string, number>) {
  const symbols = types.reduce((n, t) => n + (cost.get(t) ?? 1), 0);
  const counts = types.map((t) => Math.floor((total * (cost.get(t) ?? 1)) / symbols));
  let left = total - counts.reduce((n, c) => n + c, 0);
  for (let i = 0; left > 0 && i < counts.length; i += 1, left -= 1) counts[i]! += 1;
  return counts;
}

/** Higher is a better default pick for the role, from printed facts only. */
function trainerQuality(t: PoolTrainer, role: Role): number {
  // Reprint count stands in for "staple" — the cards a game keeps reprinting.
  let score = Math.min(t.printCount, 10);
  if (role === 'draw') {
    const drawn = t.card.effect?.match(/draws? (\d+) cards?/i);
    score += drawn ? Number(drawn[1]) : 3;
    if (t.card.trainerType === 'Supporter') score += 3;
  }
  if (role === 'pokemonSearch' && t.card.trainerType === 'Item') score += 3;
  return score;
}

/**
 * The engine's shape for a list — its own defaults, not rules. Supporters are
 * capped because only one can be played a turn; GLC runs more Energy and more
 * Pokémon, since singleton thins out every Trainer slot. Other formats add a
 * few support Pokémon (see pickAbilitySupport) on top of the attacker's line.
 *
 * Energy is sized from the attack the deck is built around (see energyTarget)
 * within `energy`'s range, and Trainers stop at `maxTrainers`; basic Energy
 * goes past its range only when there aren't enough Trainers to fill the list.
 */
interface Shape {
  /** Basic Energy range, [min, max]. */
  energy: readonly [number, number];
  maxTrainers: number;
  maxSupporters: number;
  supportPokemon: number;
  /** Below this many Pokémon, partner attackers join (see pickPartners); 0 for none. */
  minPokemon: number;
}

const SHAPE: Record<'standard' | 'glc', Shape> = {
  standard: {
    energy: [8, 14],
    maxTrainers: 38,
    maxSupporters: 12,
    supportPokemon: 5,
    minPokemon: 12,
  },
  // GLC's support picks already include its hardest hitters.
  glc: { energy: [12, 16], maxTrainers: 38, maxSupporters: 14, supportPokemon: 10, minPokemon: 0 },
};

/** Partner attackers run at least this many copies (one copy rarely gets to attack) and at most two names. */
const PARTNER_MIN_COPIES = 2;
const MAX_PARTNERS = 2;

/** Basic Energy per Energy symbol in the main attack's cost, on top of a base. */
const ENERGY_BASE = 6;
const ENERGY_PER_SYMBOL = 2;

/**
 * Basic Energy for a list: more for a costlier main attack — a {L}{F} attacker
 * runs fewer than a {R}{R}{R}{R} one — clamped to the shape's range.
 */
export function energyTarget(attacker: PtcgCard, [min, max]: readonly [number, number]): number {
  const symbols = bestAttack(attacker)?.cost.length ?? 0;
  return Math.min(max, Math.max(min, ENERGY_BASE + ENERGY_PER_SYMBOL * symbols));
}

/**
 * Trainer slots left after the role targets go round-robin, one name per role
 * per pass, so no single role swallows them (Expanded has a dozen reprinted
 * Pokémon-search Items). Each role takes at most OVERFLOW_PER_ROLE copies, and
 * only cards printed at least as often as a tier's floor: a card the game keeps
 * reprinting is a staple, the rest are often marginal. Draw comes first so the
 * Supporter room goes to draw. Between the tiers, the list's own Items go up to
 * a playset (see topUp in buildDeck); the 2-print tier only gets what's left —
 * Standard's pool is too young to have many 3-print staples.
 */
const OVERFLOW_ROLES: readonly Role[] = [
  'draw',
  'pokemonSearch',
  'recovery',
  'switch',
  'energySearch',
];
const OVERFLOW_TIERS = [3, 2] as const;
const OVERFLOW_PER_ROLE = 4;

/**
 * Ability jobs worth a Bench slot outside GLC, most valuable first: an
 * ability works every turn, so one that draws or searches beats one that
 * gusts or recovers. Two per job at most, so the slots don't all go to draw.
 */
const SUPPORT_ROLES: readonly Role[] = [
  'draw',
  'pokemonSearch',
  'energyAccel',
  'energySearch',
  'trainerSearch',
  'switch',
  'recovery',
  'gust',
];
const SUPPORT_PER_ROLE = 2;

/**
 * Abilities that only work alongside named cards or in the Active Spot, or
 * that cost the turn — none of them is a Bench-sitting engine for an
 * arbitrary deck. Each pattern names the card it was written against:
 * - Zapdos (30th-133) "if you have Moltres and Articuno in play"; Lunatone
 *   (me02.5-105) "if you have Solrock in play"; Oricorio ex (me02-018) "if you
 *   have any {R} Mega Evolution Pokémon ex in play"
 * - Team Rocket's Koffing (sv10-125) "Pokémon that have "Koffing" in their name"
 * - Mega Kangaskhan ex (mep-025) "if this Pokémon is in the Active Spot"; Magearna
 *   (sv09-107) "As long as this Pokémon is in the Active Spot"
 * - Zamazenta V (swsh12.5gg-GG54) "If you use this Ability, your turn ends."
 * - Ethan's Ho-Oh ex (me02.5-026) "to 1 of your Benched Ethan's Pokémon";
 *   Larry's Komala (me02.5-175) "to your Active Larry's Pokémon"
 * - Hoopa EX (xy7-89) "search your deck for up to 3 Pokémon-EX"
 */
const NARROW_ABILITY = [
  /\bif you have (?:any )?(?:\{[A-Z]\} )?[A-Z][^.,]*? in play\b/,
  /"[^"]+" in (?:its|their) names?/i,
  /\bthis Pokémon is in the Active Spot\b/i,
  /\byour turn ends\b/i,
  /\byour (?:Active |Benched )?[A-Z][\w-]*'s Pokémon\b/,
  /\bsearch your deck for [^.]*\bPokémon-(?:EX|GX)\b/,
];

const abilityText = (card: PtcgCard) => (card.abilities ?? []).map((a) => a.effect).join('\n');

/** The size of what an ability does, from its printed number: draw 3, draw until 6, up to 2. */
function abilityStrength(card: PtcgCard): number {
  const n = abilityText(card).match(
    /\bdraw (\d+) cards\b|\buntil you have (\d+) cards\b|\bup to (\d+)\b/i,
  );
  return n ? Number(n[1] ?? n[2] ?? n[3]) : 1;
}

/**
 * Standard/Expanded/Unlimited support: Basic Pokémon whose abilities do a
 * job, any type — unlike GLC, the deck doesn't have to share one. Basics only,
 * so each is a single card rather than a second evolution line.
 *
 * One copy each: owned first, then the more valuable job, then the bigger
 * printed number, then no Rule Box — a support Pokémon ex gives up two Prize
 * cards when it's Knocked Out. Reprint count isn't used, as it is for
 * Trainers: the Pokémon reprinted most are the famous ones, not the useful
 * ones. Skipped: abilities in NARROW_ABILITY, an ability tied to an Energy
 * type the deck doesn't run (Pawmot finds only {L}), a second Radiant.
 */
function pickAbilitySupport(
  pool: Pool,
  line: readonly PtcgCard[],
  energyTypes: readonly string[],
  used: ReadonlySet<string>,
  own: (card: PtcgCard) => number,
  budget: number,
): PtcgCard[] {
  const deckTypes = new Set([...energyTypes, ...line.flatMap((c) => c.types ?? [])]);
  const candidates = ownedFirst(
    poolIndex(pool).support.filter(
      (c) =>
        !used.has(c.card.name) &&
        (c.types.length === 0 || c.types.some((t) => deckTypes.has(t))),
    ),
    own,
  );

  const picked: PtcgCard[] = [];
  const perJob = new Map<Role, number>();
  let radiant = line.some(isRadiant);
  for (const { card, job } of candidates) {
    if (picked.length >= budget) break;
    if ((perJob.get(job) ?? 0) >= SUPPORT_PER_ROLE) continue;
    if (isRadiant(card)) {
      if (radiant) continue;
      radiant = true;
    }
    picked.push(card);
    perJob.set(job, (perJob.get(job) ?? 0) + 1);
  }
  return picked;
}

/**
 * Second attackers for a list too thin on Pokémon — a lone Basic attacker is
 * four cards, and a real deck runs a dozen or more. Basic Pokémon of the deck's
 * Energy types whose best attack it can pay for (its Energy types and {C} only)
 * in no more Energy than the main attack, so the Energy count still fits.
 *
 * Owned first, then the hardest hit, then the cheaper attack, then no Rule Box
 * (a Pokémon ex gives up two Prize cards). Basics only, like the support
 * picks, so a partner is never a second evolution line; cards limited to one
 * copy (ACE SPEC, Radiant, Prism Star) are left out, since a partner runs
 * several.
 */
function pickPartners(
  pool: Pool,
  attacker: PtcgCard,
  energyTypes: readonly string[],
  used: ReadonlySet<string>,
  own: (card: PtcgCard) => number,
): PtcgCard[] {
  const maxCost = bestAttack(attacker)?.cost.length ?? 0;
  const fits = poolIndex(pool).partners.filter(
    (c) =>
      !used.has(c.card.name) &&
      (c.card.types ?? []).some((t) => energyTypes.includes(t)) &&
      c.attack.cost.length <= maxCost &&
      c.attack.cost.every((t) => energyTypes.includes(t) || t === 'Colorless'),
  );
  return ownedFirst(fits, own)
    .slice(0, MAX_PARTNERS)
    .map((c) => c.card);
}

interface SupportCandidate {
  card: PtcgCard;
  /** The ability's most valuable job (see SUPPORT_ROLES). */
  job: Role;
  strength: number;
  /** Energy types the ability is tied to; empty for any deck. */
  types: string[];
}

interface PartnerCandidate {
  card: PtcgCard;
  attack: NonNullable<ReturnType<typeof bestAttack>>;
}

interface GlcCandidate {
  card: PtcgCard;
  /** How many jobs its abilities do. */
  jobs: number;
  hit: number;
}

/**
 * The parts of each pick that depend only on the card, worked out once per
 * pool: reading ability text is most of a build's cost, and recommendDecks
 * builds a deck for every attacker in the format. Each list is already in its
 * pick order apart from ownership, which ownedFirst applies per build.
 */
interface PoolIndex {
  support: SupportCandidate[];
  partners: PartnerCandidate[];
  glcSupport: GlcCandidate[];
  /** Trainers that do each role, best default pick first (see trainerQuality). */
  trainersByRole: Map<Role, PoolTrainer[]>;
}

const poolIndexes = new WeakMap<Pool, PoolIndex>();

function poolIndex(pool: Pool): PoolIndex {
  const cached = poolIndexes.get(pool);
  if (cached) return cached;
  // The newest print of each name; map values are never empty.
  const newest = [...pool.pokemonByName.values()].map((prints) => prints[prints.length - 1]!);
  const rank = (role: Role) => SUPPORT_ROLES.indexOf(role);

  const support = newest
    .filter((c) => isBasicPokemon(c) && !isAceSpec(c))
    .filter((c) => !NARROW_ABILITY.some((re) => re.test(abilityText(c))))
    .map((card) => {
      // Energy attached only "to this Pokémon" (Bloodmoon Ursaluna,
      // sv08.5-054) or "to it" (Darkrai ◇, sm5-77) powers that card's own
      // attacks: an attacker, not support.
      const selfOnly = /\battach[^.]*\bto (?:this Pokémon|it)\b/i.test(abilityText(card));
      const jobs = rolesOf({ ...card, attacks: [] }).filter(
        (r) => rank(r) >= 0 && !(r === 'energyAccel' && selfOnly),
      );
      jobs.sort((a, b) => rank(a) - rank(b));
      return { card, job: jobs[0], strength: abilityStrength(card), types: abilityTypes(card) };
    })
    .filter((c): c is SupportCandidate => c.job !== undefined)
    .sort(
      (a, b) =>
        rank(a.job) - rank(b.job) ||
        b.strength - a.strength ||
        Number(hasRuleBox(a.card)) - Number(hasRuleBox(b.card)) ||
        a.card.name.localeCompare(b.card.name),
    );

  const partners = newest
    .filter((c) => isBasicPokemon(c) && !isAceSpec(c) && !isRadiant(c) && !isPrismStar(c))
    .map((card) => ({ card, attack: bestAttack(card) }))
    .filter(
      (c): c is PartnerCandidate => c.attack !== undefined && damageValue(c.attack.damage) > 0,
    )
    .sort(
      (a, b) =>
        damageValue(b.attack.damage) - damageValue(a.attack.damage) ||
        a.attack.cost.length - b.attack.cost.length ||
        Number(hasRuleBox(a.card)) - Number(hasRuleBox(b.card)) ||
        a.card.name.localeCompare(b.card.name),
    );

  const glcSupport = newest
    .filter((c) => isBasicPokemon(c) && !hasRuleBox(c))
    .map((card) => ({
      card,
      jobs: rolesOf({ ...card, attacks: [] }).length,
      hit: damageValue(bestAttack(card)?.damage),
    }))
    .sort((a, b) => b.jobs - a.jobs || b.hit - a.hit || a.card.name.localeCompare(b.card.name));

  const trainersByRole = new Map<Role, PoolTrainer[]>();
  for (const t of pool.trainers) {
    for (const role of t.roles) {
      const list = trainersByRole.get(role);
      if (list) list.push(t);
      else trainersByRole.set(role, [t]);
    }
  }
  for (const [role, list] of trainersByRole) {
    const quality = new Map(list.map((t) => [t, trainerQuality(t, role)]));
    // Every entry has a quality: the map was built from this list.
    list.sort(
      (a, b) => quality.get(b)! - quality.get(a)! || a.card.name.localeCompare(b.card.name),
    );
  }

  const index = { support, partners, glcSupport, trainersByRole };
  poolIndexes.set(pool, index);
  return index;
}

/**
 * Owned cards first, keeping each list's own order otherwise — the same order
 * as sorting by ownership and then by the list's own keys.
 */
function ownedFirst<T extends { card: PtcgCard }>(
  list: readonly T[],
  own: (card: PtcgCard) => number,
): T[] {
  return [...list.filter((c) => own(c.card) > 0), ...list.filter((c) => own(c.card) <= 0)];
}

export interface BuildOptions {
  owned?: Owned;
  /** Most copies of one name; 1 for Gym Leader Challenge. */
  copyLimit?: number;
}

export function buildDeck(
  attacker: PtcgCard,
  pool: Pool,
  options: BuildOptions = {},
): BuiltDeck | null {
  const owned = options.owned ?? NOTHING_OWNED;
  const limit = options.copyLimit ?? (pool.format === 'glc' ? 1 : COPY_LIMIT);
  const line = resolveLine(attacker, pool, owned);
  if (!line) return null;
  const glc = pool.format === 'glc';
  // GLC bans rule-box cards and needs every Pokémon to share a type, so a
  // line that breaks either (an ex attacker, Eevee into Vaporeon) can't be built.
  if (glc && line.some(hasRuleBox)) return null;
  if (glc && sharedPokemonTypes(line.map((card) => ({ card, count: 1 }))).length === 0) return null;

  const shape = glc ? SHAPE.glc : SHAPE.standard;
  const energyTypes = chooseEnergyTypes(attacker, pool, owned);
  const own = (card: PtcgCard) => ownedCount(owned, card, pool.energyTypes);
  const cards: DeckLine[] = [];
  const add = (card: PtcgCard, count: number, slot: Slot) => {
    if (count <= 0) return;
    cards.push({ card, count, owned: Math.min(own(card), count), slot });
  };

  lineCounts(line.length, limit).forEach((count, i) => add(line[i]!, count, 'line')); // counts has one entry per stage

  const used = new Set<string>(line.map((c) => c.name));

  // GLC: more Pokémon of the deck's type, singleton — Basics whose abilities
  // do a job first, then the hardest hitters. Owned ones first throughout.
  if (glc) {
    const deckType = sharedPokemonTypes(line.map((card) => ({ card, count: 1 })));
    const support = ownedFirst(
      poolIndex(pool).glcSupport.filter(
        (c) => !used.has(c.card.name) && (c.card.types ?? []).some((t) => deckType.includes(t)),
      ),
      own,
    ).slice(0, shape.supportPokemon);
    for (const { card } of support) {
      add(card, 1, 'support');
      used.add(card.name);
    }
  } else {
    for (const card of pickAbilitySupport(
      pool,
      line,
      energyTypes,
      used,
      own,
      shape.supportPokemon,
    )) {
      add(card, 1, 'support');
      used.add(card.name);
    }
  }

  let pokemonCount = cards.reduce((n, c) => n + c.count, 0);
  if (energyTypes.length > 0 && pokemonCount < shape.minPokemon) {
    for (const card of pickPartners(pool, attacker, energyTypes, used, own)) {
      const short = shape.minPokemon - pokemonCount;
      if (short <= 0) break;
      const count = Math.min(limit, Math.max(PARTNER_MIN_COPIES, short));
      add(card, count, 'partner');
      used.add(card.name);
      pokemonCount += count;
    }
  }

  // With no Energy type to fill with, Trainers take every slot, cap or not.
  let trainerBudget = energyTypes.length
    ? Math.min(shape.maxTrainers, DECK_SIZE - pokemonCount - energyTarget(attacker, shape.energy))
    : DECK_SIZE - pokemonCount;
  let supporters = 0;
  let aceSpecUsed = false;

  /** Adds up to `want` copies for the role, at most `maxNames` names; returns copies added. */
  const fillRole = (role: Role, want: number, minPrints = 0, maxNames = Infinity) => {
    const overflow = minPrints > 0;
    const options = (poolIndex(pool).trainersByRole.get(role) ?? [])
      .filter(
        (t) =>
          t.printCount >= minPrints &&
          // Overflow never adds Stadiums or Tools: a deck wants a few, not a playset more.
          !(overflow && (t.card.trainerType === 'Stadium' || t.card.trainerType === 'Tool')) &&
          // Nor draw Items: they're coin flips (Gym Badge, xyp-XY203) or hand
          // shuffles (Maintenance, xy3-96), not the Supporters a deck draws with.
          !(overflow && role === 'draw' && t.card.trainerType !== 'Supporter') &&
          !used.has(t.card.name) &&
          !(glc && hasRuleBox(t.card)) &&
          !(aceSpecUsed && isAceSpec(t.card)) &&
          !(t.card.trainerType === 'Supporter' && supporters >= shape.maxSupporters),
      )
      // Already in quality order (see poolIndex); the sort is stable.
      .sort((a, b) => Math.min(own(b.card), limit) - Math.min(own(a.card), limit));
    let added = 0;
    let names = 0;
    for (const t of options) {
      if (want <= 0 || trainerBudget <= 0 || names >= maxNames) break;
      // One ACE SPEC per deck, one copy of a Prism Star card per name.
      const cap = isAceSpec(t.card) || isPrismStar(t.card) ? 1 : limit;
      if (isAceSpec(t.card)) {
        if (aceSpecUsed) continue;
        aceSpecUsed = true;
      }
      const supporterRoom =
        t.card.trainerType === 'Supporter' ? shape.maxSupporters - supporters : Infinity;
      const count = Math.min(cap, want, trainerBudget, supporterRoom);
      if (count <= 0) continue;
      add(t.card, count, role);
      used.add(t.card.name);
      if (t.card.trainerType === 'Supporter') supporters += count;
      want -= count;
      trainerBudget -= count;
      added += count;
      names += 1;
    }
    return added;
  };

  if (line.length === 3) fillRole('skipStage', limit === 1 ? 1 : 3);
  for (const [role, target] of Object.entries(ROLE_TARGETS) as [Role, number][]) {
    fillRole(role, target);
  }
  // Leftover Trainer slots, round-robin by role (see OVERFLOW_ROLES), then
  // more copies of the Items already in the list; basic Energy takes whatever
  // is still left.
  const overflowed = new Map<Role, number>();
  const overflow = (minPrints: number) => {
    let progress = true;
    while (progress && trainerBudget > 0) {
      progress = false;
      for (const role of OVERFLOW_ROLES) {
        const taken = overflowed.get(role) ?? 0;
        const added = fillRole(role, OVERFLOW_PER_ROLE - taken, minPrints, 1);
        if (added > 0) {
          overflowed.set(role, taken + added);
          progress = true;
        }
      }
    }
  };
  // A playset of a card the list already runs (a fourth Rare Candy, Switch to
  // four) is a better use of a slot than a new name printed only twice. One
  // copy each per pass, in list order, so the extra copies spread out.
  const topUp = () => {
    const items = cards.filter(
      (c) =>
        c.card.trainerType === 'Item' &&
        !isAceSpec(c.card) &&
        !isPrismStar(c.card) &&
        c.count < limit,
    );
    let progress = true;
    while (progress && trainerBudget > 0) {
      progress = false;
      for (const c of items) {
        if (trainerBudget <= 0 || c.count >= limit) continue;
        c.count += 1;
        c.owned = Math.min(own(c.card), c.count);
        trainerBudget -= 1;
        progress = true;
      }
    }
  };
  overflow(OVERFLOW_TIERS[0]);
  topUp();
  overflow(OVERFLOW_TIERS[1]);

  const filled = cards.reduce((n, c) => n + c.count, 0);
  const energyCounts = splitEnergy(DECK_SIZE - filled, energyTypes, costByType(attacker, pool));
  // Every chosen type has a basic Energy in the pool (see chooseEnergyTypes).
  energyTypes.forEach((t, i) => add(pool.basicEnergy.get(t)!, energyCounts[i]!, 'energy'));

  const missing = cards
    .filter((c) => c.owned < c.count)
    .map((c) => ({ card: c.card, need: c.count - c.owned }));
  const violations = validateDeck(cards, pool.format, pool.catalog.legality);

  return {
    attacker,
    line,
    energyTypes,
    cards,
    missing,
    violations,
    ownedCopies: cards.reduce((n, c) => n + c.owned, 0),
    bestDamage: damageValue(bestAttack(attacker)?.damage),
  };
}
