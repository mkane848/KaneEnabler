/**
 * What job a card does in a deck — ramp, removal, a board wipe — as opposed
 * to the strategy it serves, which is `signals.ts`'s concern.
 *
 * Kept apart from archetypes on purpose. An archetype is a plan a commander
 * can be scored on ("Aristocrats"); a function is a slot every Commander deck
 * fills whatever its plan ("10 ramp, 12 interaction"). Mixing them would let
 * every deck's removal suite form a phantom theme. Called "function" rather
 * than "role" because role already means is/produces/rewards here.
 *
 * The groups are the repo owner's own deck template — 24 of their 33
 * Archidekt decks use Ramp / Card Advantage / Targeted Disruption / Mass
 * Disruption — so counts roll up to how they actually build, and the
 * Archidekt baseline report measures every matcher against their labels.
 * Not a Magic rule, so it lives here rather than in @mtg/rules.
 */
import { causesYouToDraw, clauses, type CardFacts } from './signals';

export type FunctionGroup =
  'ramp' | 'cardAdvantage' | 'targetedDisruption' | 'massDisruption' | 'protection' | 'tutor';

export type FunctionKey =
  | 'manaRock'
  | 'manaDork'
  | 'ritual'
  | 'treasure'
  | 'landRamp'
  | 'costReduction'
  | 'draw'
  | 'impulseDraw'
  | 'dig'
  | 'regrowth'
  | 'removal'
  | 'counterspell'
  | 'theft'
  | 'bounce'
  | 'boardWipe'
  | 'massBounce'
  | 'stax'
  | 'protection'
  | 'pillowfort'
  | 'fog'
  | 'tutor';

type Matcher = (facts: CardFacts) => boolean;

export interface FunctionDef {
  key: FunctionKey;
  group: FunctionGroup;
  label: string;
  matches: Matcher;
}

export const FUNCTION_GROUPS: { key: FunctionGroup; label: string }[] = [
  { key: 'ramp', label: 'Ramp' },
  { key: 'cardAdvantage', label: 'Card advantage' },
  { key: 'targetedDisruption', label: 'Targeted disruption' },
  { key: 'massDisruption', label: 'Mass disruption' },
  { key: 'protection', label: 'Protection' },
  { key: 'tutor', label: 'Tutors' },
];

const anyClause = (f: CardFacts, test: (clause: string) => boolean) => clauses(f.text).some(test);

// Producing mana by any cost — "{T}: Add {G}", Ashnod's Altar's "Sacrifice
// a creature: Add {C}{C}", Lotus Cobra's landfall "add one mana", Caged
// Sun's "add an additional one mana", Wild Growth's "its controller adds".
// Lands are excluded by every caller: a land tapping for mana is the
// baseline, not ramp.
const MAKES_MANA =
  /\badds? (?:\{[wubrgcs\dx]\}|(?:one|two|three|x|an additional(?: one)?|an amount|that much|\w+) mana\b|mana\b)/i;

// A target phrase may stack comma'd adjectives — Shriekmaw's "target
// nonartifact, nonblack creature".
const ADJECTIVES = String.raw`(?:[\w-]+,? )*?`;

// The target of a destroy/exile/bounce being your own — a blink, a replay —
// is value, not disruption. Checked only after the target, never across the
// whole clause: Soul's Fire's "Target creature you control … deals damage
// … to any target" names *its source* as yours.
const NOT_YOURS = String.raw`(?![^.;]*\byou (?:control|own)\b)`;

// The search is for a land — Cultivate, Rampant Growth, Nature's Lore's
// "a Forest card" — which is ramp rather than a tutor.
const LAND_WORDS = String.raw`\b(?:lands?|plains|islands?|swamps?|mountains?|forests?)\b`;
const LAND_SEARCH = new RegExp(String.raw`\bsearch your library for [^.;]*${LAND_WORDS}`, 'i');

const re = (source: string) => new RegExp(source, 'i');

const REMOVAL = [
  re(
    String.raw`\b(?:destroy|exile) (?:up to (?:one|two|three|\w+) )?(?:another |other )?(?:\w+ )?target ${ADJECTIVES}(?:creatures?|artifacts?|enchantments?|planeswalkers?|permanents?|battles?|lands?)\b${NOT_YOURS}`,
  ),
  re(
    String.raw`\bdeals? [^.;]*?damage (?:equal to [^.;]*? )?to (?:any target|any number of targets|each of (?:up to )?\w+ targets|(?:up to \w+ )?(?:another )?target ${ADJECTIVES}(?:creatures?|planeswalkers?|permanents?|battles?))`,
  ),
  /\btarget creature (?:an opponent controls |you don't control )?gets -(?:\d+|x)\/-(?:\d+|x)\b/i,
  /\bfights? (?:up to one )?(?:another )?target creature\b/i,
  // Edicts aimed at one player: they pick, but it is still a one-for-one.
  /\btarget (?:player|opponent) sacrifices (?:a|an|one|two)\b/i,
  // Tucks — Condemn's "on the bottom of its owner's library", Chaos Warp's
  // "the owner of target permanent shuffles it into their library".
  re(
    String.raw`\bput (?:another )?target ${ADJECTIVES}(?:creatures?|artifacts?|enchantments?|planeswalkers?|permanents?)\b${NOT_YOURS}[^.;]*\bon (?:the )?(?:top|bottom) of\b`,
  ),
  /\bthe owner of target (?:[\w-]+,? )*?permanent shuffles\b/i,
  // Pacifism-style auras neutralise one creature as surely as killing it.
  /\benchanted creature can't attack or block\b/i,
];

export const FUNCTIONS: FunctionDef[] = [
  // ── Ramp ──────────────────────────────────────────────────────────────
  {
    key: 'manaRock',
    group: 'ramp',
    label: 'Mana rocks',
    // Non-creature, non-land permanents that make mana: Arcane Signet, Sol
    // Ring, Ashnod's Altar, Caged Sun, and land auras like Wild Growth.
    matches: (f) =>
      !f.isLand &&
      !f.cardTypes.includes('Creature') &&
      (f.cardTypes.includes('Artifact') || f.cardTypes.includes('Enchantment')) &&
      MAKES_MANA.test(f.text),
  },
  {
    key: 'manaDork',
    group: 'ramp',
    label: 'Mana creatures',
    matches: (f) => !f.isLand && f.cardTypes.includes('Creature') && MAKES_MANA.test(f.text),
  },
  {
    key: 'ritual',
    group: 'ramp',
    label: 'Rituals',
    // One-shot mana from an instant or sorcery — Dark Ritual, Jeska's Will.
    matches: (f) =>
      (f.cardTypes.includes('Instant') || f.cardTypes.includes('Sorcery')) &&
      MAKES_MANA.test(f.text),
  },
  {
    key: 'treasure',
    group: 'ramp',
    label: 'Treasure makers',
    // The owner files Treasure makers as ramp — Big Score, Dockside
    // Extortionist, Smaug, Storm-Kiln Artist.
    matches: (f) =>
      /\bcreates? (?:a|an|one|two|three|four|five|x|\d+|that many) [^.;]*\btreasure tokens?\b/i.test(
        f.text,
      ),
  },
  {
    key: 'landRamp',
    group: 'ramp',
    label: 'Land ramp',
    // A fetch land's single search only replaces itself, so a land counts
    // only when it fetches more than one (Myriad Landscape's "up to two").
    matches: (f) =>
      anyClause(f, (c) => {
        const fetches =
          re(
            String.raw`search your library for[^;]*${LAND_WORDS}[^;]*(?:onto|into) the battlefield`,
          ).test(c) ||
          re(
            String.raw`\bput (?:a|an|up to \w+|that|those|any number of) (?:basic )?land cards?\b[^;]*onto the battlefield`,
          ).test(c);
        if (fetches) return !f.isLand || /\bup to (?:two|three)\b/i.test(c);
        return !f.isLand && /\bplay (?:an|two|three) additional lands?\b/i.test(c);
      }),
  },
  {
    key: 'costReduction',
    group: 'ramp',
    label: 'Cost reduction',
    // Your *other* spells getting cheaper — "Creature spells you cast cost
    // {1} less" — never a card discounting itself ("This spell costs {1}
    // less to cast for each…"), which is a cost, not ramp.
    matches: (f) =>
      anyClause(f, (c) =>
        /\b(?:spells?|abilities) you (?:cast|activate)[^.]*\bcosts? \{[^}]+\} less\b/i.test(c),
      ),
  },

  // ── Card advantage ────────────────────────────────────────────────────
  {
    key: 'draw',
    group: 'cardAdvantage',
    label: 'Draw',
    // Clues are deferred draws — Tireless Tracker, Forensic Gadgeteer.
    matches: (f) =>
      causesYouToDraw(f) ||
      /\binvestigate\b/i.test(f.text) ||
      /\bcreates? (?:a|an|one|two|three|x|\d+|that many) [^.;]*\bclue tokens?\b/i.test(f.text),
  },
  {
    key: 'impulseDraw',
    group: 'cardAdvantage',
    label: 'Impulse draw',
    // "Exile the top card of your library. You may play it this turn." —
    // the permission usually sits in the next sentence, so this reads the
    // whole text rather than one clause.
    matches: (f) =>
      /\bexile the top (?:\w+ )?cards? of your library\b[\s\S]{0,160}?\byou may (?:play|cast)\b/i.test(
        f.text,
      ),
  },
  {
    key: 'dig',
    group: 'cardAdvantage',
    label: 'Card selection',
    // Cards off the top of your library into your hand without "draw" —
    // Dark Confidant, Fact or Fiction, Goblin Ringleader.
    matches: (f) =>
      /\b(?:reveal|look at) the top (?:\w+ )?cards? of your library\b[\s\S]{0,240}?\binto your hand\b/i.test(
        f.text,
      ),
  },
  {
    key: 'regrowth',
    group: 'cardAdvantage',
    label: 'Recursion to hand',
    // Eternal Witness, Out of the Tombs.
    matches: (f) =>
      anyClause(f, (c) =>
        /\breturn (?:up to \w+ )?(?:another )?target [^.;]*\bcards? from your graveyard to your hand\b/i.test(
          c,
        ),
      ),
  },

  // ── Targeted disruption ───────────────────────────────────────────────
  {
    key: 'removal',
    group: 'targetedDisruption',
    label: 'Removal',
    matches: (f) => anyClause(f, (c) => REMOVAL.some((m) => m.test(c))),
  },
  {
    key: 'counterspell',
    group: 'targetedDisruption',
    label: 'Counterspells',
    matches: (f) =>
      anyClause(f, (c) =>
        /\bcounter (?:target|that|up to \w+ target) (?:[\w-]+,? )*?(?:spell|ability)\b/i.test(c),
      ),
  },
  {
    key: 'theft',
    group: 'targetedDisruption',
    label: 'Theft',
    // Temporary steals (Act of Treason) count too: the owner files them as
    // targeted disruption.
    matches: (f) => anyClause(f, (c) => /\bgain control of (?:up to \w+ )?target\b/i.test(c)),
  },
  {
    key: 'bounce',
    group: 'targetedDisruption',
    label: 'Bounce',
    matches: (f) =>
      anyClause(f, (c) =>
        re(
          String.raw`\breturn (?:up to \w+ )?(?:another )?target (?:nonland )?${ADJECTIVES}(?:permanents?|creatures?|artifacts?|enchantments?|planeswalkers?)\b${NOT_YOURS}[^.]*\bto (?:its|their) owners?(?:'s?)? hands?\b`,
        ).test(c),
      ),
  },

  // ── Mass disruption ───────────────────────────────────────────────────
  {
    key: 'boardWipe',
    group: 'massDisruption',
    label: 'Board wipes',
    matches: (f) =>
      anyClause(
        f,
        (c) =>
          /\b(?:destroy|exile) all (?:other )?(?:nonland |nontoken |non-?\w+ )?(?:creatures|permanents|artifacts|enchantments|planeswalkers)\b/i.test(
            c,
          ) ||
          // Toughness must actually drop — Fyndhorn Pollen's "-1/-0" kills nothing.
          /\b(?:all (?:other )?creatures|creatures your opponents control) get -(?:\d+|x)\/-(?:[1-9]\d*|x)\b/i.test(
            c,
          ) ||
          // Not Battle-Scarred Goblin's "each creature blocking it".
          /\bdeals? [^.;]*damage to each (?:other )?creature\b(?! blocking| blocked)/i.test(c) ||
          // Delayed Blast Fireball: "to each opponent and each creature they control".
          /\bdamage to each (?:opponent|player) and each creature\b/i.test(c) ||
          // Mass edicts hit every opponent at once — Pick Your Poison.
          /\beach (?:player|opponent|other player) sacrifices\b/i.test(c),
      ),
  },
  {
    key: 'massBounce',
    group: 'massDisruption',
    label: 'Mass bounce',
    matches: (f) =>
      anyClause(f, (c) =>
        /\breturn all (?:other )?(?:nonland )?(?:permanents|creatures|artifacts|enchantments)\b[^.]*\bto (?:their|its) owners?(?:'s?)? hands?\b/i.test(
          c,
        ),
      ),
  },
  {
    key: 'stax',
    group: 'massDisruption',
    label: 'Stax',
    // Restrictions on opponents or on everyone — never a card limiting only
    // itself ("This creature can't block").
    matches: (f) =>
      anyClause(
        f,
        (c) =>
          /\b(?:your opponents|each opponent|opponents|players|each player) can't\b/i.test(c) ||
          // "Activated abilities of artifacts can't be activated" (Null Rod) —
          // not a Pacifism aura shutting off one creature's abilities.
          /\bactivated abilities of (?:[\w-]+ )*?(?:artifacts|creatures|permanents|lands|planeswalkers)\b[^.]*\bcan't be activated\b/i.test(
            c,
          ) ||
          /\bspells? (?:your opponents cast |each opponent casts )?(?:cost|costs) \{[^}]+\} more\b/i.test(
            c,
          ) ||
          /\bdon't untap during (?:their|its controllers'?) untap steps?\b/i.test(c) ||
          /\b(?:creatures|permanents|artifacts) your opponents control enter (?:the battlefield )?tapped\b/i.test(
            c,
          ),
      ),
  },

  // ── Protection ────────────────────────────────────────────────────────
  {
    key: 'protection',
    group: 'protection',
    label: 'Protection',
    matches: (f) =>
      anyClause(
        f,
        (c) =>
          /\b(?:creatures|permanents|artifacts|commanders?) you control (?:gain|have|get|has)\b[^.]*\b(?:hexproof|indestructible|protection from|shroud|ward)\b/i.test(
            c,
          ) ||
          /\btarget (?:creature|permanent|artifact)(?: you control)?\b[^.]*\bgains? [^.]*\b(?:hexproof|indestructible|protection from|shroud)\b/i.test(
            c,
          ) ||
          // Snakeskin Veil: the grant sits in its own sentence after the target.
          /^\s*it gains (?:hexproof|indestructible|protection from|shroud)\b/i.test(c) ||
          /\b(?:equipped|enchanted) creature (?:has|gains|gets)\b[^.]*\b(?:hexproof|indestructible|protection from|shroud|ward)\b/i.test(
            c,
          ) ||
          /\byou have (?:hexproof|shroud|protection from)\b/i.test(c) ||
          /\b(?:permanents|creatures) you control phase out\b/i.test(c),
      ),
  },
  {
    key: 'pillowfort',
    group: 'protection',
    label: 'Pillowfort',
    // Ghostly Prison, Propaganda, Windborn Muse — the owner files these as
    // both protection and mass disruption, so a card can be both.
    matches: (f) => /\bcan't attack you\b/i.test(f.text),
  },
  {
    key: 'fog',
    group: 'protection',
    label: 'Fogs',
    matches: (f) => /\bprevent all combat damage\b/i.test(f.text),
  },

  // ── Tutors ────────────────────────────────────────────────────────────
  {
    key: 'tutor',
    group: 'tutor',
    label: 'Tutors',
    matches: (f) =>
      !f.isLand &&
      anyClause(
        f,
        (c) => /\bsearch your library for\b[^;]*\bcards?\b/i.test(c) && !LAND_SEARCH.test(c),
      ),
  },
];

/** Every function this card performs, in vocabulary order. */
export function detectFunctions(facts: CardFacts): FunctionKey[] {
  return FUNCTIONS.filter((def) => def.matches(facts)).map((def) => def.key);
}

export const FUNCTION_BY_KEY = new Map(FUNCTIONS.map((def) => [def.key, def]));
