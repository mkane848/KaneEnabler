/**
 * What an archetype needs in order to actually function.
 *
 * A deck is not a pile of cards that share a theme — it's a chain. Reanimator
 * needs something to fill the graveyard, something worth reanimating, and a
 * way to bring it back; missing the first, the reanimation spells are dead
 * cards. Aristocrats needs fodder, an outlet to sacrifice it to, and a payoff
 * for the dying. Voltron's usual failure isn't a shortage of Equipment, it's
 * that one removal spell ends the game plan.
 *
 * The roles in `signals.ts` already say what each card *does* — this file says
 * what a working deck *needs*, which is what makes "you have nine death-trigger
 * payoffs and one sacrifice outlet" expressible.
 *
 * Built on the precomputed relationships in `card_signals`, so this is
 * queryable in both directions: which slots a list fills, and which cards
 * would fill a slot it doesn't.
 */
import type { Role } from './signals';

/**
 * One requirement of a working deck: a job that needs doing, and the roles
 * that count as doing it.
 */
export interface LifecycleSlot {
  key: string;
  /** Shown to the user. Phrased as the job, not the mechanic. */
  label: string;
  /** What this slot does for the plan, in one line. */
  description: string;
  /** A card fills this slot if it has any of these roles for the archetype. */
  roles: Role[];
  /** How many cards it takes for this slot to count as filled. */
  minimum: number;
  /**
   * Marks the slot as the one most often under-built in this archetype.
   *
   * HEURISTIC, AND LOW CONFIDENCE. These flags are a judgement call about
   * which slot people typically forget — not a measured claim, and nothing
   * in the data backs them yet. They are surfaced as a hint, labelled as
   * such. Revisit once there are enough real lists to see whether any of it
   * holds up statistically; if it does, this can become a stronger claim,
   * and if it doesn't, it should go.
   */
  commonlyMissing?: boolean;
  /** The plan works without it: a loop whose payoff already wins (Blood
   * Artist drains every lap) needs no separate finisher. Shown, but not
   * required for `complete`. */
  optional?: boolean;
}

export interface LifecycleSpec {
  /** Matches an archetype key from `signals.ts`. */
  archetype: string;
  label: string;
  slots: LifecycleSlot[];
}

/**
 * Lifecycle specs for the archetypes that have a clear chain.
 *
 * Not every archetype gets one. Keyword-care stays a membership group —
 * "more Flying" is not a missing slot, it has no jobs of its own the way a
 * tribe does. Kindred used to be exempted the same way, on the reasoning
 * that "more Goblins" isn't a missing slot either — but the Sliver deck
 * disproves that: bodies, lords/anthems, tribal mana and cost reduction,
 * tutors, and resilience are five real jobs a tribal deck can fail at
 * independently of raw membership count, the same shape as every other
 * lifecycle here. See kindred's own spec below for what "evasion and
 * haste" (this catalog's original sixth named job) turned out to mean once
 * grounded against real cards.
 */
export const LIFECYCLES: LifecycleSpec[] = [
  // Loops (owner decision, 2026-12-11) — see the loop matchers in signals.ts.
  // Minimum 1 throughout: a loop needs each job done once, and how many
  // cards back the weakest job is the loop's redundancy (deckAnalysis.ts).
  {
    archetype: 'deathLoop',
    label: 'Death Loop',
    slots: [
      {
        key: 'repeater',
        label: 'Returner',
        description: 'Persist or undying, so a sacrificed creature comes back.',
        roles: ['enables'],
        minimum: 1,
      },
      {
        key: 'breaker',
        label: 'Limit-breaker',
        description:
          'Cancels the counter persist or undying checks, so it comes back every time, not once.',
        roles: ['amplifies'],
        minimum: 1,
        commonlyMissing: true,
      },
      {
        key: 'outlet',
        label: 'Free outlet',
        description: 'Sacrifices it again for no mana, so the loop costs nothing per lap.',
        roles: ['consumes'],
        minimum: 1,
      },
      {
        key: 'payoff',
        label: 'Per-lap payoff',
        description: 'A death or enters trigger that pays off every lap.',
        roles: ['rewards'],
        minimum: 1,
      },
    ],
  },
  {
    archetype: 'copyLoop',
    label: 'Copy Chain',
    slots: [
      {
        key: 'repeater',
        label: 'Copiers',
        description: 'Spells and effects that copy a spell — two can copy each other.',
        roles: ['enables'],
        minimum: 2,
      },
      {
        key: 'breaker',
        label: 'Limit-breaker',
        description:
          'An extra copy per copy, buyback, or mana per copy, so the chain pays for itself.',
        roles: ['amplifies'],
        minimum: 1,
        commonlyMissing: true,
      },
      {
        key: 'payoff',
        label: 'Per-lap payoff',
        description: 'A "whenever you copy" trigger — Kalamax grows, Ral pings.',
        roles: ['rewards'],
        minimum: 1,
      },
      {
        key: 'finisher',
        label: 'Finisher',
        description: "Turns a huge creature's power into damage at a player — Fling.",
        roles: ['consumes'],
        minimum: 1,
        optional: true,
      },
    ],
  },
  {
    archetype: 'manaLoop',
    label: 'Untap Mana Engine',
    slots: [
      {
        key: 'repeater',
        label: 'Untapper',
        description: 'Untaps a mana rock, its own or another, or hosts those abilities.',
        roles: ['enables'],
        minimum: 1,
      },
      {
        key: 'breaker',
        label: 'Mana rock',
        description: 'Taps for two or more, so an untap that costs less nets mana.',
        roles: ['amplifies'],
        minimum: 1,
      },
      {
        key: 'finisher',
        label: 'Mana sink',
        description: 'Turns unlimited mana into a win — an X spell or an X ability.',
        roles: ['consumes'],
        minimum: 1,
      },
    ],
  },
  {
    archetype: 'kindred',
    label: 'Kindred',
    slots: [
      {
        key: 'bodies',
        label: 'Bodies',
        description:
          'Actual members of the tribe — the creatures a tribal payoff has to work with.',
        roles: ['is'],
        minimum: 8,
      },
      {
        key: 'payoff',
        label: 'Lords & anthems',
        description:
          'Cards that reward having the tribe: anthems, count-scaled effects, and abilities granted ' +
          'to the whole type — evasion and haste included, the same bucket as any other granted ' +
          'keyword.',
        roles: ['rewards'],
        minimum: 2,
      },
      {
        key: 'engine',
        label: 'Tribal engine',
        description:
          'Mana, cost reduction, or spending restricted to the tribe — what turns it on.',
        roles: ['enables'],
        minimum: 1,
        commonlyMissing: true,
      },
      {
        // `produces` already meant "makes a token of the type" before this
        // lifecycle existed (Krenko's Command, Their Number Is Legion) — a
        // tutor scoped to the type (Sliver Overlord) is the same role, not
        // a new one, so this slot is honestly "toolbox", not narrowly
        // "tutors": Brood Sliver ("create a 1/1 Sliver token" on combat
        // damage) fills it exactly the same way Sliver Overlord's search
        // does, and both answer the same question — can this deck get a
        // specific member of the tribe when it needs one?
        key: 'toolbox',
        label: 'Toolbox',
        description:
          'Ways to get a specific member of the tribe when you need it — tutors, or tokens.',
        roles: ['produces'],
        minimum: 1,
      },
      {
        key: 'resilience',
        label: 'Resilience',
        description: 'Protection granted to the whole tribe — indestructible, hexproof, ward.',
        roles: ['protects'],
        minimum: 1,
        commonlyMissing: true,
      },
    ],
  },
  {
    archetype: 'aristocrats',
    label: 'Aristocrats',
    slots: [
      {
        key: 'fodder',
        label: 'Fodder',
        description: 'Creatures to sacrifice, ideally ones that replace themselves.',
        roles: ['produces'],
        minimum: 3,
      },
      {
        key: 'outlet',
        label: 'Sacrifice outlet',
        description: 'A repeatable way to sacrifice them, ideally without paying mana.',
        roles: ['consumes'],
        minimum: 2,
        commonlyMissing: true,
      },
      {
        key: 'payoff',
        label: 'Death payoff',
        description:
          'Something that triggers when a creature dies, turning the loss into damage or value.',
        roles: ['rewards'],
        minimum: 3,
      },
    ],
  },
  {
    archetype: 'reanimator',
    label: 'Reanimator',
    slots: [
      {
        key: 'fill',
        label: 'Graveyard filling',
        description: 'A way to get a creature into the graveyard in the first place.',
        // Self-mill is a different archetype, so this slot is filled from
        // outside its own — see `crossArchetypeSlot` below.
        roles: ['produces'],
        minimum: 2,
        commonlyMissing: true,
      },
      {
        key: 'retrieval',
        label: 'Reanimation',
        description: 'The spell or ability that puts it back onto the battlefield.',
        roles: ['rewards', 'consumes'],
        minimum: 3,
      },
    ],
  },
  {
    archetype: 'goWide',
    label: 'Go-Wide Combat',
    slots: [
      {
        key: 'tokens',
        label: 'Board building',
        description: 'Cards that put multiple bodies onto the battlefield.',
        roles: ['produces'],
        minimum: 4,
      },
      {
        key: 'payoff',
        label: 'Payoff',
        description:
          'Anthems, mass pumps, and finishers that scale with how many creatures you have.',
        roles: ['rewards'],
        minimum: 3,
      },
      {
        key: 'multiplier',
        label: 'Multipliers',
        description: 'Effects that double what you make. Optional, but the ceiling of the deck.',
        roles: ['amplifies'],
        minimum: 1,
      },
    ],
  },
  {
    archetype: 'voltron',
    label: 'Voltron',
    slots: [
      {
        key: 'suit',
        label: 'Equipment & Auras',
        description: 'The buffs themselves.',
        roles: ['is', 'produces'],
        minimum: 4,
      },
      {
        key: 'payoff',
        label: 'Payoffs',
        description: 'Cards that reward having a suited-up creature.',
        roles: ['rewards'],
        minimum: 2,
        commonlyMissing: true,
      },
    ],
  },
  {
    archetype: 'landsMatter',
    label: 'Lands Matter',
    slots: [
      {
        key: 'drops',
        label: 'Extra land drops',
        description: 'Ways to put more lands onto the battlefield than one a turn.',
        roles: ['produces'],
        minimum: 3,
      },
      {
        key: 'payoff',
        label: 'Landfall payoffs',
        description: 'Cards that trigger on lands entering, or scale with how many you control.',
        roles: ['rewards'],
        minimum: 3,
      },
    ],
  },
  {
    archetype: 'spellslinger',
    label: 'Spellslinger',
    slots: [
      {
        key: 'payoff',
        label: 'Payoffs',
        description: 'Cards that reward casting instants and sorceries.',
        roles: ['rewards'],
        minimum: 3,
      },
      {
        key: 'multiplier',
        label: 'Copy effects',
        description: 'Ways to cast a spell twice. Optional, but where the deck gets explosive.',
        roles: ['amplifies'],
        minimum: 1,
      },
    ],
  },
  {
    archetype: 'counters',
    label: 'Counters',
    slots: [
      {
        key: 'place',
        label: 'Counter placement',
        description: 'Cards that put counters onto permanents.',
        roles: ['produces'],
        minimum: 4,
      },
      {
        key: 'payoff',
        label: 'Payoffs',
        description: 'Cards that read how many counters are out there.',
        roles: ['rewards'],
        minimum: 2,
        commonlyMissing: true,
      },
    ],
  },
  {
    archetype: 'cardDraw',
    label: 'Card Draw',
    slots: [
      {
        key: 'engines',
        label: 'Draw engines',
        description: 'Repeatable ways to draw extra cards, not just one big spell.',
        roles: ['produces'],
        minimum: 3,
      },
      {
        key: 'payoff',
        label: 'Payoffs',
        description: 'Cards that reward drawing extra cards, not just having them.',
        roles: ['rewards'],
        minimum: 2,
      },
      {
        key: 'multiplier',
        label: 'Multipliers',
        description:
          'Effects that double every draw outright. Optional, but the ceiling of the deck.',
        roles: ['amplifies'],
        minimum: 1,
      },
    ],
  },
];

/**
 * Slots whose cards come from a *different* archetype than the one they
 * serve.
 *
 * Reanimator's graveyard-filling is the case this exists for: nothing in the
 * Reanimator archetype fills a graveyard — Entomb and Buried Alive are
 * Self-Mill cards. Without this, a list holding every reanimation spell in
 * the format and no way to fill a graveyard would look complete.
 */
const CROSS_ARCHETYPE_SLOTS: Record<string, { archetype: string; roles: Role[] }> = {
  'reanimator.fill': { archetype: 'selfMill', roles: ['produces'] },
};

export function crossArchetypeSlot(
  archetype: string,
  slotKey: string,
): { archetype: string; roles: Role[] } | undefined {
  return CROSS_ARCHETYPE_SLOTS[`${archetype}.${slotKey}`];
}

/** The archetypes that are loops rather than themes — reported apart from
 * the theme cap, and scored on whether the commander and list close them. */
export const LOOP_ARCHETYPES = new Set(['deathLoop', 'copyLoop', 'manaLoop']);

export function lifecycleFor(archetype: string): LifecycleSpec | undefined {
  return LIFECYCLES.find((spec) => spec.archetype === archetype);
}
