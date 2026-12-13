/**
 * The loop catalog: one entry per kind of loop, all built from the same
 * pattern.
 *
 * A theme is a pile of cards that care about the same thing. A loop is a
 * cycle: something goes round (a creature, a spell copy, mana), and every
 * lap pays off. Every loop is made of the same jobs, so each entry here only
 * says what goes round and which cards do each job:
 *
 *   - repeater (`enables`): sends it round again — persist, a copy spell, an
 *     untap;
 *   - breaker (`amplifies`): removes what would stop the repeat — a counter
 *     that cancels persist's, a cheaper untap;
 *   - payoff (`rewards`): fires every lap — a death trigger, Kalamax;
 *   - spender (`consumes`): spends what goes round, either every lap (a free
 *     sacrifice outlet) or once at the end (Fling, an X spell).
 *
 * The jobs being filled is not always enough. Some loops also need a lap to
 * give back at least what it costs — Basalt Monolith untaps for exactly what
 * it makes, so it goes nowhere on its own. That is each loop's `lapCheck`.
 * A loop without one is closed by its breaker alone.
 *
 * From each entry, `signals.ts` gets the archetype (which cards do which
 * job, worked out at import) and `lifecycle.ts` gets the slots (which jobs a
 * list fills). `deckAnalysis.ts` and `synergy.ts` read both, plus
 * `loopCloses`. Adding a loop is one entry in `LOOPS`, and a re-import.
 *
 * Owner decisions, 2026-12-11 (detect loops from our own text, not
 * Commander Spellbook) and 2026-12-12 (one general pattern, not specific
 * combos and not a generic cycle finder).
 */
import type { CardRow } from '../types';
import type { LifecycleSpec } from './lifecycle';
import type { ArchetypeDef, CardFacts, Role } from './signals';
import { clauses, DEATH_TRIGGERS, inClause, type Matcher } from './textPatterns';

// ---------------------------------------------------------------------------
// Matchers. Each one says which cards can do one job in one loop.
// ---------------------------------------------------------------------------
/** Persist or undying it keeps having: printed, a static grant, or an
 * activated one. A spell or an enters trigger grants it once (Undying Evil,
 * Rhys's "When Rhys enters"), which saves one creature, not a loop. */
function repeatsDeaths(f: CardFacts): boolean {
  if (f.keywords.some((k) => /^(?:persist|undying)$/i.test(k))) return true;
  if (f.cardTypes.includes('Instant') || f.cardTypes.includes('Sorcery')) return false;
  return clauses(f.text).some(
    (clause) =>
      /\b(?:has|have|gains?)\s+(?:persist|undying)\b/i.test(clause) && !/^\s*when\b/i.test(clause),
  );
}

/** What stops persist or undying is the counter it checks for, so a
 * breaker has to cancel it *every lap*, not once a turn:
 *   - the opposite counter on each creature, from a trigger a lap fires —
 *     enters, dies, or life gained (Cathars' Crusade, Archangel of Thune).
 *     Attack triggers and paid activations help once a turn;
 *   - returning creatures entering with one (Renata, Grumgully);
 *   - preventing the counter (Vizier of Remedies);
 *   - removing a counter from your own creature as an untapped cost
 *     (Ghave, Quillspike, Hexavus). A {T} removal (Rhys, the Evermore) is
 *     once a turn. */
const DEATH_LOOP_BREAKERS: Matcher[] = [
  inClause(
    /^\s*whenever\b[^,]*\b(?:enters?|dies|die|gains? life)\b[^.;]*\bput (?:a|an|one) [+-]1\/[+-]1 counters? on each (?:other )?creature\b/i,
  ),
  /\bcreatures? you control enters? with (?:an additional|a) [+-]1\/[+-]1 counter\b/i,
  /-1\/-1 counters? [^.;]*\bwould be put\b/i,
  inClause(
    /^\s*(?:\{(?!T\})[^}]+\}\s*,\s*)*remove (?:a|an|one) (?:[+-]1\/[+-]1 )?counters? from (?:a|another) creature you control\s*:/i,
  ),
];

/** "Sacrifice a creature: ..." with nothing else in the cost — an outlet you
 * can use every lap. Fleshbag Marauder makes each player sacrifice once. */
const FREE_SACRIFICE_OUTLET = inClause(/^\s*sacrifice (?:a|an|another) (?:[a-z-]+ )?creature\s*:/i);

/** Another creature entering, as a trigger — a persist return is an enter,
 * so Corpse Knight pays every lap. */
const ENTERS_TRIGGER =
  /\bwhenever (?:a|another|one or more)(?: other)?(?: nontoken)? creatures? (?:you control )?enters?\b/i;

/** Copying a target spell — the repeater of a copy chain (Reiterate,
 * Dualcaster Mage). "Copy that spell" on a trigger copies whatever you
 * already cast, not the stack's own copy spells. */
const COPIES_TARGET_SPELL = /\bcopy target[^.;]*\bspell\b/i;

/** Copying more than once per copy: Twinning Staff's extra copy, "copy that
 * spell twice" (Repeated Reverberation, Increasing Vengeance). */
const EXTRA_COPIES: RegExp[] = [
  /\bthat many times plus an additional time\b/i,
  /\bcopy (?:that spell|it|that spell or ability) twice\b/i,
];

/** "Whenever you copy" — a payoff every lap of a copy chain (Kalamax's
 * counter, Ral's ping, Storm-Kiln Artist's Treasure). */
const COPY_TRIGGER = /\bwhenever you (?:cast or )?copy\b/i;

/** A creature's power turned into damage at a player — Fling, Soul's Fire,
 * Chandra's Ignition. The finisher for a Kalamax that grew without limit. */
const POWER_TO_PLAYER_DAMAGE =
  /\bdamage equal to (?:its|the sacrificed creature's|that creature's) power to (?:any target|each opponent|target (?:player|opponent)|each other creature and each opponent)/i;

/** Untap abilities that can reach a mana rock: its own ("{3}: Untap this
 * artifact") or a target's ("{2}: Untap target artifact creature"). */
const UNTAPS_ROCK: RegExp[] = [
  /:\s*untap this (?:artifact|creature|permanent)\b/i,
  /\buntap target (?:artifact|artifact creature|permanent|nonland permanent)\b/i,
];

/** Hosts graveyard artifacts' activated abilities — Trazyn's Prismatic
 * Gallery. It puts every "untap this artifact" and "{T}: Add" in the yard on
 * one permanent, which is how Basalt Monolith and Staff of Domination close
 * a loop in his deck (owner, 2026-12-11). */
const HOSTS_ARTIFACT_ABILITIES = /\bhas all activated abilities of all artifact cards\b/i;

/** A nonland tap ability that adds two or more mana — worth untapping. */
function tapsForTwoOrMore(f: CardFacts): boolean {
  if (f.isLand) return false;
  return clauses(f.text).some((clause) => manaFromTap(clause) >= 2);
}

/** Mana one "{T}: Add ..." clause adds; 0 when the clause isn't one. */
export function manaFromTap(clause: string): number {
  const m = /\{t\}[^:]*:\s*add ([^.;]*)/i.exec(clause);
  // The capture group is non-optional in the pattern, so a match has it.
  return m ? manaAdded(m[1]!) : 0;
}

/** Mana the words after "Add" make: "{C}{C}", "one mana of any color". */
function manaAdded(added: string): number {
  // "Add {W} or {U}" and "Add {G}, {W}, or {U}" are one mana, chosen.
  const alternatives = added.split(/\s*,\s*(?:or\s+)?|\s+or\s+/);
  const symbols = Math.max(...alternatives.map((a) => a.match(/\{[wubrgc]\}/gi)?.length ?? 0));
  if (symbols > 0) return symbols;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const word = /\b(one|two|three|four|five) mana\b/i.exec(added);
  return word ? (words[word[1]!.toLowerCase()] ?? 0) : 0;
}

/** Mana an "untap this ..." ability costs; undefined when the clause isn't one. */
export function untapSelfCost(clause: string): number | undefined {
  const m = /^\s*((?:\{[^}]+\}\s*,?\s*)+):\s*untap this (?:artifact|creature|permanent)\b/i.exec(
    clause,
  );
  // The cost group is non-optional in the pattern, so a match has it.
  return m ? symbolCost(m[1]!) : undefined;
}

/** Generic plus coloured mana in a cost like "{2}{U}". {T}, {X} and other
 * non-mana symbols count zero. */
function symbolCost(cost: string): number {
  let total = 0;
  for (const [, symbol] of cost.matchAll(/\{([^}]+)\}/g)) {
    if (!symbol) continue;
    if (/^\d+$/.test(symbol)) total += Number(symbol);
    else if (/^[wubrgc]$/i.test(symbol)) total += 1;
  }
  return total;
}

/** "{2}: Untap target artifact creature" — Voltaic Construct, Clock of Omens. */
const UNTAP_TARGET_COST =
  /^\s*((?:\{[^}]+\}\s*,?\s*)+):\s*untap target (artifact creature|artifact|nonland permanent|permanent)\b/i;

/**
 * Whether an Untap Mana Engine's pieces net mana, rather than merely sitting
 * in the same list. Basalt Monolith alone taps for three and untaps for
 * three: a loop that goes nowhere. It closes when some untap costs less than
 * the mana it frees:
 *
 *   - one card's own untap is cheaper than its own tap (Staff-and-rock
 *     hybrids);
 *   - a host carries graveyard artifacts' abilities on one permanent
 *     (Trazyn), so the cheapest "untap this artifact" pairs with the biggest
 *     artifact "{T}: Add" — Staff of Domination's {1} with Basalt's three;
 *   - an untap-target ability without {T} in its cost (Voltaic Construct's
 *     "{2}: Untap target artifact creature") costs less than a rock it can
 *     reach makes.
 *
 * Shared by the deck summary and the commander scorer, which passes the
 * commander's own card alongside the list (Trazyn is the host).
 */
export function manaLoopCloses(cards: { oracleText: string; typeLine: string }[]): boolean {
  const parsed = cards.map((card) => ({
    clauses: clauses(card.oracleText.replace(/\([^)]*\)/g, ' ')),
    typeLine: card.typeLine,
  }));
  const manaOf = (c: (typeof parsed)[number]) => Math.max(0, ...c.clauses.map(manaFromTap));
  const selfUntapOf = (c: (typeof parsed)[number]) =>
    Math.min(Infinity, ...c.clauses.map(untapSelfCost).filter((n): n is number => n !== undefined));

  if (parsed.some((c) => manaOf(c) > selfUntapOf(c))) return true;

  const host = parsed.some((c) => c.clauses.some((cl) => HOSTS_ARTIFACT_ABILITIES.test(cl)));
  const artifacts = parsed.filter((c) => /\bArtifact\b/.test(c.typeLine));
  if (
    host &&
    Math.max(0, ...artifacts.map(manaOf)) > Math.min(Infinity, ...artifacts.map(selfUntapOf))
  ) {
    return true;
  }

  for (const c of parsed) {
    for (const clause of c.clauses) {
      const m = UNTAP_TARGET_COST.exec(clause);
      // Both groups are non-optional in UNTAP_TARGET_COST, so a match has them.
      if (!m || /\{t\}/i.test(m[1]!)) continue;
      const cost = symbolCost(m[1]!);
      const reach = m[2]!.toLowerCase();
      const reachable = parsed.filter((e) =>
        reach === 'artifact creature'
          ? /\bArtifact\b/.test(e.typeLine) && /\bCreature\b/.test(e.typeLine)
          : reach === 'artifact'
            ? /\bArtifact\b/.test(e.typeLine)
            : !/\bLand\b/.test(e.typeLine),
      );
      if (reachable.some((e) => manaOf(e) > cost)) return true;
    }
  }
  return false;
}

/** Spending a pile of mana: an X spell or X ability that hits a player,
 * draws, or pumps — Exsanguinate, Comet Storm, Kessig Wolf Run. Paying X
 * life (Toxic Deluge) spends life, not mana. */
const MANA_SINKS: RegExp[] = [
  /(?<!pay )\bX (?:damage|life)\b/i,
  /\bdraws? X cards\b/i,
  /\{X\}[^:]*:/i,
];

// ---------------------------------------------------------------------------
// The pattern
// ---------------------------------------------------------------------------

/** A creature that comes back from the graveyard for mana, every time:
 * cast from the graveyard (Gravecrawler), or an activated return. A
 * one-shot — flashback, unearth, a single "return it" spell — exiles or
 * spends the card, so only creatures with the permanent permission count.
 * Gravecrawler's "as long as you control a Zombie" isn't checked: a Zombie
 * deck has one, and others will read it on the card. */
const RECASTS_SELF = /\byou may cast this card from your graveyard\b/i;
const RETURNS_SELF_FOR_MANA =
  /^\s*((?:\{[^}]+\}\s*,?\s*)+):\s*return this card from your graveyard to the battlefield\b/i;

/** A return that can't repeat every lap: it comes back with a finality
 * counter (Storied Veteran — exiled the next time it dies), or only once a
 * turn (Ashen Ghoul's "Activate only during your upkeep"). The limit sits in
 * the next sentence of the same ability, so this reads whole lines, not
 * clauses. */
const ONCE_ONLY_RETURN =
  /\bfinality counter\b|\bactivate only (?:during your upkeep|once each turn)\b/i;

/** The card's ability lines that can bring it back every lap. */
function everyLapLines(text: string): string[] {
  return text.split('\n').filter((line) => !ONCE_ONLY_RETURN.test(line));
}

function comesBackForMana(f: CardFacts): boolean {
  if (!f.cardTypes.includes('Creature')) return false;
  return everyLapLines(f.text).some(
    (line) => RECASTS_SELF.test(line) || clauses(line).some((cl) => RETURNS_SELF_FOR_MANA.test(cl)),
  );
}

/** "Sacrifice a creature: Add ..." with nothing else in the cost — each lap's
 * death pays for the next lap's return (Ashnod's Altar, Phyrexian Altar). */
const SACRIFICE_FOR_MANA =
  /^\s*sacrifice (?:a|an|another) (?:[a-z-]+ )?creature\s*:\s*add ([^.;]*)/i;

/** The mana one lap's sacrifice can add, as symbols a cost is paid from:
 * W U B R G or C, or `*` for "any color". One pool per choice the card
 * offers ("{B} or {R}" is two pools). */
function manaFromSacrifice(clause: string): string[][] {
  const m = SACRIFICE_FOR_MANA.exec(clause);
  if (!m) return [];
  // The capture group is non-optional in the pattern, so a match has it.
  const added = m[1]!;
  if (/\bany colou?r\b/i.test(added)) return [Array<string>(manaAdded(added)).fill('*')];
  return added
    .split(/\s*,\s*(?:or\s+)?|\s+or\s+/)
    .map((choice) =>
      [...choice.matchAll(/\{([wubrgc])\}/gi)].map((match) => match[0].slice(1, -1).toUpperCase()),
    )
    .filter((pool) => pool.length > 0);
}

/** Whether `pool` can pay `cost` ("{1}{B}"): each coloured symbol from a
 * matching or any-colour mana, then the generic part from what is left. A
 * hybrid, Phyrexian or X symbol can't be read, so the cost isn't payable —
 * a missed loop is cheaper than a phantom one. */
function canPay(cost: string, pool: string[]): boolean {
  const left = [...pool];
  let generic = 0;
  for (const [, symbol] of cost.matchAll(/\{([^}]+)\}/g)) {
    if (!symbol) continue;
    if (/^\d+$/.test(symbol)) generic += Number(symbol);
    else if (/^[wubrgc]$/i.test(symbol)) {
      const exact = left.indexOf(symbol.toUpperCase());
      const index = exact >= 0 ? exact : left.indexOf('*');
      if (index < 0 || (exact < 0 && symbol.toUpperCase() === 'C')) return false;
      left.splice(index, 1);
    } else return false;
  }
  return left.length >= generic;
}

/** A Recast Loop closes when one sacrifice pays for the creature's next
 * return: Gravecrawler ({B}) with Phyrexian Altar (one of any colour) does;
 * with Ashnod's Altar ({C}{C}) it doesn't, as colourless can't pay {B}.
 * Each lap uses one outlet and one returner, so the best single pair counts. */
export function recastLoopCloses(cards: LoopCard[]): boolean {
  const lapCosts: string[] = [];
  const yields: string[][] = [];
  for (const card of cards) {
    const cardClauses = clauses(card.oracleText);
    if (/\bCreature\b/.test(card.typeLine)) {
      const lapLines = everyLapLines(card.oracleText);
      if (card.manaCost && lapLines.some((line) => RECASTS_SELF.test(line))) {
        lapCosts.push(card.manaCost);
      }
      for (const clause of lapLines.flatMap(clauses)) {
        const m = RETURNS_SELF_FOR_MANA.exec(clause);
        // The cost group is non-optional in the pattern, so a match has it.
        if (m) lapCosts.push(m[1]!);
      }
    }
    for (const clause of cardClauses) yields.push(...manaFromSacrifice(clause));
  }
  return lapCosts.some((cost) => yields.some((pool) => canPay(cost, pool)));
}

/** The jobs every loop is made of, and the signal role each one is read as.
 * Fixed here rather than per loop, so a card's role means the same thing in
 * every loop. */
export const LOOP_JOBS = {
  repeater: 'enables',
  breaker: 'amplifies',
  payoff: 'rewards',
  spender: 'consumes',
} as const satisfies Record<string, Role>;

export type LoopJobKind = keyof typeof LOOP_JOBS;

export interface LoopJob {
  kind: LoopJobKind;
  /** The slot's key in the deck summary. Usually the kind; a spender that
   * runs every lap is an `outlet`, one that ends the game a `finisher`. */
  key: string;
  /** Shown to the user. Phrased as the job, not the mechanic. */
  label: string;
  description: string;
  /** A card does this job if any of these match it. */
  matchers: Matcher[];
  /** Cards it takes. 1 unless the job needs a pair (two copy spells). */
  minimum?: number;
  /** The loop works without it — see `LifecycleSlot.optional`. */
  optional?: boolean;
  /** See `LifecycleSlot.commonlyMissing`. */
  commonlyMissing?: boolean;
}

/** One card, as a lap check reads it. */
export interface LoopCard {
  oracleText: string;
  typeLine: string;
  manaCost: string;
}

export function asLoopCard(
  row: Pick<CardRow, 'oracle_text' | 'type_line' | 'mana_cost'>,
): LoopCard {
  return {
    oracleText: row.oracle_text ?? '',
    typeLine: row.type_line ?? '',
    manaCost: row.mana_cost ?? '',
  };
}

export interface LoopPattern {
  key: string;
  label: string;
  description: string;
  /** What goes round. */
  resource: 'creature' | 'spell' | 'mana';
  weight: number;
  jobs: LoopJob[];
  /** Whether a lap gives back at least what it costs, given every card that
   * does a job. Absent when the breaker alone makes a lap free. */
  lapCheck?: (cards: LoopCard[]) => boolean;
}

// ---------------------------------------------------------------------------
// The loops. A loop is shown when at most one required job is missing, and
// scored when the commander and the list fill every required job.
// ---------------------------------------------------------------------------

export const LOOPS: LoopPattern[] = [
  {
    key: 'deathLoop',
    label: 'Death Loop',
    description:
      'Sacrifice a creature that comes back — persist or undying — and break the counter that stops ' +
      'it returning twice, so every lap pays a death or enters trigger again.',
    resource: 'creature',
    weight: 20,
    jobs: [
      {
        kind: 'repeater',
        key: 'repeater',
        label: 'Returner',
        description: 'Persist or undying, so a sacrificed creature comes back.',
        matchers: [repeatsDeaths],
      },
      {
        kind: 'breaker',
        key: 'breaker',
        label: 'Limit-breaker',
        description:
          'Cancels the counter persist or undying checks, so it comes back every time, not once.',
        matchers: DEATH_LOOP_BREAKERS,
        commonlyMissing: true,
      },
      {
        kind: 'spender',
        key: 'outlet',
        label: 'Free outlet',
        description: 'Sacrifices it again for no mana, so the loop costs nothing per lap.',
        matchers: [FREE_SACRIFICE_OUTLET],
      },
      {
        kind: 'payoff',
        key: 'payoff',
        label: 'Per-lap payoff',
        description: 'A death or enters trigger that pays off every lap.',
        matchers: [...DEATH_TRIGGERS, ENTERS_TRIGGER],
      },
    ],
  },
  {
    key: 'copyLoop',
    label: 'Copy Chain',
    description:
      'Copy spells copying copy spells — "a copy of a copy" — with something that makes each copy ' +
      "produce more than it costs, so a copy trigger like Kalamax's fires without limit.",
    resource: 'spell',
    weight: 20,
    jobs: [
      {
        kind: 'repeater',
        key: 'repeater',
        label: 'Copiers',
        description: 'Spells and effects that copy a spell — two can copy each other.',
        matchers: [COPIES_TARGET_SPELL],
        minimum: 2,
      },
      {
        kind: 'breaker',
        key: 'breaker',
        label: 'Limit-breaker',
        description:
          'An extra copy per copy, buyback, or mana per copy, so the chain pays for itself.',
        matchers: [
          ...EXTRA_COPIES,
          // Buyback puts the copier back in hand to cast again; Storm-Kiln
          // Artist's Treasure per copy pays for it.
          (f: CardFacts) => f.keywords.includes('Buyback') && COPIES_TARGET_SPELL.test(f.text),
          /\bwhenever you (?:cast or )?copy[^.;]*\b(?:add|treasure)\b/i,
        ],
        commonlyMissing: true,
      },
      {
        kind: 'payoff',
        key: 'payoff',
        label: 'Per-lap payoff',
        description: 'A "whenever you copy" trigger — Kalamax grows, Ral pings.',
        matchers: [COPY_TRIGGER],
      },
      {
        kind: 'spender',
        key: 'finisher',
        label: 'Finisher',
        description: "Turns a huge creature's power into damage at a player — Fling.",
        matchers: [POWER_TO_PLAYER_DAMAGE],
        optional: true,
      },
    ],
  },
  {
    key: 'manaLoop',
    label: 'Untap Mana Engine',
    description:
      'Untapping a mana rock for less than it makes — Basalt Monolith with a cheaper untap — for as ' +
      'much mana as you like, spent on an X spell or a mana sink.',
    resource: 'mana',
    weight: 20,
    jobs: [
      {
        kind: 'repeater',
        key: 'repeater',
        label: 'Untapper',
        description: 'Untaps a mana rock, its own or another, or hosts those abilities.',
        matchers: [...UNTAPS_ROCK, HOSTS_ARTIFACT_ABILITIES],
      },
      {
        kind: 'breaker',
        key: 'breaker',
        label: 'Mana rock',
        description: 'Taps for two or more, so an untap that costs less nets mana.',
        matchers: [tapsForTwoOrMore],
      },
      {
        kind: 'spender',
        key: 'finisher',
        label: 'Mana sink',
        description: 'Turns unlimited mana into a win — an X spell or an X ability.',
        matchers: MANA_SINKS,
      },
    ],
    // An untapper, a big rock and an X spell sit in half of all lists; only
    // pieces that net mana are an engine.
    lapCheck: manaLoopCloses,
  },
  {
    key: 'recastLoop',
    label: 'Recast Loop',
    description:
      'A creature you can bring back from the graveyard for mana, sacrificed to an outlet that makes ' +
      'that much mana back, so it dies and returns as often as you like — Gravecrawler with ' +
      'Phyrexian Altar.',
    resource: 'creature',
    weight: 20,
    jobs: [
      {
        kind: 'repeater',
        key: 'repeater',
        label: 'Returner',
        description: 'A creature you may cast or return from your graveyard, again and again.',
        matchers: [comesBackForMana],
      },
      {
        kind: 'breaker',
        key: 'breaker',
        label: 'Mana outlet',
        description: 'Sacrifices it for at least the mana its return costs, so each lap is free.',
        matchers: [inClause(SACRIFICE_FOR_MANA)],
        commonlyMissing: true,
      },
      {
        kind: 'payoff',
        key: 'payoff',
        label: 'Per-lap payoff',
        description: 'A death or enters trigger that pays off every lap.',
        matchers: [...DEATH_TRIGGERS, ENTERS_TRIGGER],
      },
    ],
    // A returner and a sacrifice outlet sit in most graveyard lists; only a
    // pair where the outlet pays for the return goes round.
    lapCheck: recastLoopCloses,
  },
];

// ---------------------------------------------------------------------------
// What the rest of the engine reads
// ---------------------------------------------------------------------------

/** The archetypes that are loops rather than themes — reported apart from
 * the theme cap, and scored on whether the commander and list close them. */
export const LOOP_ARCHETYPES = new Set(LOOPS.map((loop) => loop.key));

/** Each loop as a signal archetype, for `signals.ts`'s catalog. A card gains
 * a job's role when it matches that job. The repeater defines the loop: a
 * list with payoffs but nothing that repeats has no loop to report. */
export const LOOP_ARCHETYPE_DEFS: ArchetypeDef[] = LOOPS.map((loop) => {
  const roles: Partial<Record<Role, Matcher[]>> = {};
  for (const job of loop.jobs) (roles[LOOP_JOBS[job.kind]] ??= []).push(...job.matchers);
  return {
    key: loop.key,
    label: loop.label,
    description: loop.description,
    weight: loop.weight,
    definingRole: LOOP_JOBS.repeater,
    roles,
  };
});

/** Each loop's jobs as lifecycle slots, for `lifecycle.ts`. */
export const LOOP_LIFECYCLES: LifecycleSpec[] = LOOPS.map((loop) => ({
  archetype: loop.key,
  label: loop.label,
  slots: loop.jobs.map((job) => ({
    key: job.key,
    label: job.label,
    description: job.description,
    roles: [LOOP_JOBS[job.kind]],
    minimum: job.minimum ?? 1,
    ...(job.commonlyMissing && { commonlyMissing: true }),
    ...(job.optional && { optional: true }),
  })),
}));

/** Whether these cards' lap gives back at least what it costs. True for a
 * loop with no lap check, and for an archetype that isn't a loop. */
export function loopCloses(archetype: string, cards: LoopCard[]): boolean {
  const lapCheck = LOOPS.find((loop) => loop.key === archetype)?.lapCheck;
  return lapCheck ? lapCheck(cards) : true;
}
