/**
 * The signal model: what a card contributes to a deck's plan, and in what
 * capacity.
 *
 * This replaces the old flat "theme" model, in which a signal was a single
 * regex applied identically to your card and to the candidate commander, and
 * two cards "synergised" when the same words appeared in both. That measured
 * lexical co-occurrence rather than synergy: "Sacrifice a creature" and
 * "Sacrifice Arid Mesa" are the same word and completely different mechanics,
 * and a commander that pays off a plan (Craterhoof Behemoth pumping your
 * board) usually shares no vocabulary at all with the cards that set it up.
 *
 * Three ideas do the work here.
 *
 * 1. ROLES. A card doesn't just "have" a theme, it participates in one in a
 *    particular capacity — see `Role`. This is what lets one card carry
 *    several unrelated signals: Goblin Sharpshooter is Goblin kindred because
 *    of its creature *type*, and part of the creature-death cluster because of
 *    its *text*, and those two facts have nothing to do with each other.
 *
 * 2. TWO SIDES. Membership in a group is read off structured data wherever it
 *    exists (creature types, keywords, type line); qualifying as a *payoff*
 *    is read off rules text. A card's NAME is never evidence of anything —
 *    see `stripSelfReferences` for why that mattered.
 *
 * 3. QUALIFIERS. A payoff can be restricted to a subtype, and then it only
 *    pays off cards of that subtype. Sliver Gravemother cares about Slivers
 *    in the graveyard, so it feeds "Reanimator (Sliver)" — not generic
 *    Reanimator — and every non-Sliver creature in your bin is worth nothing
 *    to it.
 *
 * Extending this: adding an archetype means adding one entry to `ARCHETYPES`
 * with per-role matchers. `Role`, `QualifierKind` and the catalog are all
 * meant to grow; nothing here is closed.
 */
import { MINUS_ONE_MINUS_ONE_KEYWORDS, TIME_COUNTER_KEYWORDS } from '@mtg/rules';
import { parseJsonArray, type CardRow } from '../types';

/**
 * The capacity in which a card participates in an archetype.
 *
 * This vocabulary replaced an earlier "Outlet / Payoff" split that was
 * reported as "not quite right" — the two are almost never separable on a
 * real card: Lathril's activated ability *consumes* ten Elves and *rewards*
 * you in the same breath, and Viscera Seer is a sacrifice outlet whose whole
 * point is the scry it gives back. Splitting "consumes" from "rewards" lets
 * one ability be both, which Outlet/Payoff could not express.
 *
 * `enables` and `protects` were added once three decks made a real gap
 * expensive to leave unnamed: Obeka's whole deck is three cards that erase a
 * delayed sacrifice trigger 25 other cards carry; Kalamax runs six cards that
 * tap a creature for mana purely to turn him on at instant speed; and Bre's
 * Puresteel Paladin/Bruenor/Danitha (equip-cost reduction, free equip) read
 * as payoffs in every practical sense but fail every `rewards` matcher, and
 * correctly so — they don't reward you for anything, they make the engine
 * easier to run. Goblin Sharpshooter (`rewards` on creature-death here, since
 * it untaps when a creature dies) is the same shape read backwards: it's
 * often *described* as a sacrifice outlet, because it becomes a machine gun
 * with any real outlet, but it enables a loop it does not itself contain.
 *
 * `is` on a vanilla creature is deliberately not wired into Aristocrats, even
 * though a vanilla creature genuinely is sacrifice fodder — counting it
 * would make every creature deck read as Aristocrats.
 */
export type Role =
  /** The card *is* the resource: a Goblin, an Equipment, a land. Structured
   * data, never text. Passive — see `ACTIVE_ROLES`. */
  | 'is'
  /** The card *makes* the resource: Goblin tokens, extra land drops, cards
   * into your own graveyard. */
  | 'produces'
  /** The card *needs* the resource, as a cost or a requirement: "Sacrifice a
   * creature:", "Tap ten untapped Elves:". */
  | 'consumes'
  /** The card *benefits* from the resource existing or the event happening:
   * Blood Artist, Craterhoof Behemoth, Teysa buffing your tokens. */
  | 'rewards'
  /** The card *doubles or repeats* the resource or event: Doubling Season,
   * Teysa making death triggers fire twice. A card that only amplifies needs
   * something else to amplify — it generates no value alone. */
  | 'amplifies'
  /** The card *turns the engine on* without being it: cost reduction, free
   * casts/activations, erasing a delayed trigger. Obeka is a whole deck whose
   * thesis is three enablers; Puresteel Paladin's `equip {0}` is a Voltron
   * payoff in every practical sense but rewards nothing. */
  | 'enables'
  /** The card *keeps the engine running*. Must be archetype-scoped — Sliver
   * Hivelord protects Slivers specifically ("Sliver creatures you control
   * have indestructible"), never generic hexproof/protection, or every
   * Lightning Greaves becomes a candidate for everything. */
  | 'protects';

export const ROLES: Role[] = [
  'is',
  'produces',
  'consumes',
  'rewards',
  'amplifies',
  'enables',
  'protects',
];

/**
 * Roles that mean the card actually engages with the plan, as opposed to
 * merely being a member of a group.
 *
 * This is the generalisation of the old "cares, not shares" kindred rule: a
 * commander needs at least one active role to be suggested for an archetype.
 * Silas Renn *is* a Human (`is`) and never mentions Humans, so he is not a
 * Human commander. Krenko *produces* Goblins and *rewards* having them, so he
 * is. The same test now covers keywords for free — having Trample is `is`,
 * granting it to your team is `produces`.
 */
export const ACTIVE_ROLES: Role[] = [
  'produces',
  'consumes',
  'rewards',
  'amplifies',
  'enables',
  'protects',
];

export function hasActiveRole(roles: Role[]): boolean {
  return roles.some((r) => ACTIVE_ROLES.includes(r));
}

/**
 * What a qualifier narrows a signal to. `cardType` qualifies `copyEffects`
 * and `permanentSubtype` qualifies `artifacts`. `counterType` qualifies
 * `counters` — see `findCounterKind`. `gameState` qualifies `gameState`
 * itself — see `findGameState` — the Ring, the monarch, the initiative,
 * Max speed, and day/night, five persistent shared states with nothing
 * else in common, so each is its own named kind rather than a vocabulary
 * lookup. `color` qualifies `monoColorDevotion` — the five WUBRG names, the
 * same curated-word-lookup shape `cardType`/`permanentSubtype` already use,
 * since a devotion payoff always spells its color out by name in the same
 * clause ("your devotion to black").
 */
export type QualifierKind =
  | 'creatureType'
  | 'keyword'
  | 'cardType'
  | 'permanentSubtype'
  | 'counterType'
  | 'gameState'
  | 'color';

/** One archetype a card participates in, with the capacities it does so in. */
export interface SignalMatch {
  archetype: string;
  label: string;
  description: string;
  weight: number;
  /** Present when the signal is restricted — "Reanimator (Sliver)". */
  qualifier?: string;
  qualifierKind?: QualifierKind;
  /**
   * Set when `qualifier` was not read off this archetype's own text, but
   * borrowed from a creature type this same card's `kindred` signals show it
   * actually caring about — see `detectSignals`'s borrowing step. Absent for
   * every qualifier read directly off the archetype's own text, including
   * every case that predates this field (Sliver Gravemother, Wilhelt) —
   * `synergy.ts`'s `supporterMatches` keeps treating those exactly as before;
   * only a `'kindred'`-sourced qualifier gets the stricter citation rule.
   */
  qualifierSource?: 'kindred';
  roles: Role[];
  /**
   * The archetype's stable, unqualified display name — "Reanimator" whether
   * or not this particular match is qualified. Always set by `archetypeDisplay`
   * (the presentation layer for a signal read back out of `card_signals` —
   * db.ts's `findSignalsByOracleIds` is what actually populates a commander
   * candidate's own signals, which is what `synergy.ts`'s `themeSupport`
   * reads). Only the *live* `detectSignals` path leaves it unset for
   * `detectKindred`/`detectKeywordCare` matches — set by the `ARCHETYPES`
   * loop there, not by those two — but nothing reads it off that path either
   * (see `themeSupport`'s filter in synergy.ts), so this stays optional
   * rather than forcing every push site to fill in a value nothing needs.
   */
  archetypeLabel?: string;
}

/**
 * Identifies one archetype, including its qualifier where it has one.
 *
 * The minimal shape a `SignalMatch` satisfies structurally, so callers that
 * only want to *name* an archetype — "fetch me everything tagged
 * kindred:Goblin" — don't have to invent a whole match to do it.
 */
export interface SignalKey {
  archetype: string;
  qualifier?: string;
}

/** A signal's stable identity, so the same archetype at different qualifiers
 * counts as different signals. */
export function signalKey({ archetype, qualifier }: SignalKey): string {
  return qualifier ? `${archetype}:${qualifier}` : archetype;
}

/** One card that participates in a requested archetype, and how. */
export interface SignalCandidate {
  row: CardRow;
  roles: Role[];
}

// ---------------------------------------------------------------------------
// Card facts
// ---------------------------------------------------------------------------

/** Everything the matchers below are allowed to look at. */
export interface CardFacts {
  name: string;
  typeLine: string;
  /** Oracle text with the card's own name(s) removed. Match against this. */
  text: string;
  /** Oracle text as printed. Only for facts that need to see a self-reference,
   * like `sacrificesItself`. */
  rawText: string;
  creatureTypes: string[];
  keywords: string[];
  /** Changeling (CR 702.73a) — this card is every creature type. Stored as a
   * column (@mtg/rules' `hasChangeling`) rather than expanded into
   * `creatureTypes`; see `detectKindred`'s own comment for why. */
  isChangeling: boolean;
  /** Creature types this card creates tokens of, or grows via `amass`
   * (always including 'Army'). "Create two 1/1 red Goblin creature tokens"
   * makes Krenko's Command a Goblin card despite a Sorcery having no
   * creature types of its own; "amass Orcs 1" makes a card an Orc *and* an
   * Army card the same way. */
  producedTokenTypes: string[];
  /** The card sacrifices *itself* — a fetch land, a Blood Crypt-style cost.
   * Distinct from sacrificing an indefinite object, which is the Aristocrats
   * pattern. */
  sacrificesItself: boolean;
  /** Every +1/+1 counter clause on the card puts counters on itself — Kalamax
   * growing off its own copy trigger, Dragonsguard Elite's Magecraft. That is
   * bookkeeping for another ability, not evidence of a +1/+1 Counters deck. */
  growsItself: boolean;
  isLand: boolean;
  isEquipment: boolean;
  isAura: boolean;
  /** This face's own card types (Creature, Instant, Sorcery, Artifact,
   * Enchantment, Land, Planeswalker, Battle, Kindred) — the part of the type
   * line before the em dash. Feeds `qualifierKind: 'cardType'` — Kalamax
   * copies *instants*, not sorceries, and suggesting one for the other is
   * wrong. */
  cardTypes: string[];
  /** Permanent subtypes worth qualifying a signal by, from a curated list
   * (Vehicle, Equipment, Saga, Clue, Treasure, Food) rather than a full
   * Scryfall subtype catalog fetch — see `PERMANENT_SUBTYPES`. Miles's
   * fifteen Vehicles and Sophia's Food engine both ride this qualifier. */
  permanentSubtypes: string[];
  /** Every counter kind ("+1/+1", "-1/-1", "time", "stun", ...) this card's
   * own text cares about — see `findCounterKind`. Feeds
   * `qualifierKind: 'counterType'`. */
  counterKinds: string[];
  /** Every persistent shared game state ("theRing", "monarch", "initiative",
   * "maxSpeed", "dayNight") this card's own text produces or reads — see
   * `findGameState`. Feeds `qualifierKind: 'gameState'`. */
  gameStates: string[];
  /** Mana value, straight off the printed cost — a property, not a role, but
   * archetypes read it alongside `alternativeCost`: Y'shtola triggers on "a
   * noncreature spell with mana value 3 or greater" regardless of what was
   * actually paid, which is the whole reason `alternativeCost` matters. */
  cmc: number;
  /** The card can be cast for something other than its own mana cost:
   * Phyrexian mana pips, "rather than pay this spell's mana cost" (Snuff
   * Out), "without paying its mana cost" (Fierce Guardianship's commander
   * clause), or Evoke/Cleave/Delve/Convoke. Consumed by `freeSpells`. */
  alternativeCost: boolean;
  /** The card cares about a permanent being "modified" — CR's umbrella term
   * for having a counter on it, or an Equipment/Aura attached (Kodama of the
   * West Tree's own reminder text). Not itself a role yet — see
   * `alternativeCost`'s comment. */
  modified: boolean;
  /** The card's own text contains an actual "you win the game" outcome, not
   * a mere "can't lose/win" prevention effect (The Book of Exalted Deeds
   * grants the latter to an Angel, not the former, to itself). */
  alternateWin: boolean;
}

/**
 * Removes the card's own name from its oracle text.
 *
 * A card's rules text refers to itself by name, so any check that regexes a
 * word against oracle text will match that word for free when it appears in
 * the name. Goblin Sharpshooter's abilities are "doesn't untap", "whenever a
 * creature dies, untap" and a ping — it does not care about Goblins in the
 * slightest — yet it matched Goblin kindred purely because "Goblin" is in its
 * name. Names are not abilities, so they are removed before anything reads
 * the text.
 *
 * Both the full name and the pre-comma short form go, since rules text uses
 * the short form ("Lathril" for "Lathril, Blade of the Elves").
 */
export function stripSelfReferences(text: string, ...names: (string | null)[]): string {
  let out = text;
  const forms = new Set<string>();
  for (const name of names) {
    if (!name) continue;
    forms.add(name);
    // "Lathril, Blade of the Elves" -> also strip "Lathril".
    // .split() on any string always returns at least one element.
    const short = name.split(',')[0]!.trim();
    if (short && short !== name) forms.add(short);
  }
  // Longest first, so the full name goes before its own short form.
  for (const form of [...forms].sort((a, b) => b.length - a.length)) {
    out = out.split(form).join(' ');
  }
  return out;
}

/** Every word in a piece of text, lowercased. The unit of vocabulary
 * lookup — see `candidateTypes` for why looking up beats searching. */
function wordsIn(text: string): string[] {
  return text.toLowerCase().match(/[a-z][a-z'-]*/g) ?? [];
}

/**
 * Creature types of tokens this card creates.
 *
 * Read out of each "create ... token" clause, so a type mentioned elsewhere
 * in an unrelated sentence isn't credited as a token type.
 */
function findProducedTokenTypes(text: string, vocab: Vocabulary): string[] {
  const found = new Set<string>();
  for (const clause of text.match(/create[^.;]*token[^.;]*/gi) ?? []) {
    for (const word of wordsIn(clause)) {
      const type = vocab.typeByWord.get(word);
      if (type) found.add(type);
    }
  }
  return [...found];
}

/**
 * Creature types this card creates or grows via `amass` — "amass Orcs 1"
 * both grows (or creates) an Army token and turns it into the named type, so
 * it counts as producing both. The reminder explaining the mechanic is
 * stripped like any other, but the keyword's own printed name and type
 * argument survive.
 */
function findAmassedTypes(text: string, vocab: Vocabulary): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\bamass (\w+)/gi)) {
    found.add('Army');
    const type = vocab.typeByWord.get(match[1]!.toLowerCase());
    if (type) found.add(type);
  }
  return [...found];
}

/**
 * Lookup tables for the vocabulary signal detection recognises.
 *
 * Built once and reused across every card. The point is direction: with a
 * map, recognising a card's types costs one lookup per word it contains;
 * without one, it cost a regex per type in Magic. Across the card pool that
 * was the difference between ~8 seconds and ~82.
 */
export interface Vocabulary {
  /** Lowercased word, singular or plural, to its canonical creature type:
   * "elves" and "elf" both map to "Elf". */
  typeByWord: Map<string, string>;
  /** Lowercased single-word keyword to its canonical form. */
  keywordByWord: Map<string, string>;
  /** Keywords containing a space, which single-word lookup cannot find. */
  multiWordKeywords: string[];
}

export function buildVocabulary(creatureTypes: string[], keywords: string[]): Vocabulary {
  const typeByWord = new Map<string, string>();
  for (const type of creatureTypes) {
    typeByWord.set(type.toLowerCase(), type);
    typeByWord.set(pluralOfType(type).toLowerCase(), type);
  }

  const keywordByWord = new Map<string, string>();
  const multiWordKeywords: string[] = [];
  for (const keyword of keywords) {
    if (keyword.includes(' ')) multiWordKeywords.push(keyword);
    else keywordByWord.set(keyword.toLowerCase(), keyword);
  }

  return { typeByWord, keywordByWord, multiWordKeywords };
}

const wordPatternCache = new Map<string, RegExp>();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The English plural of a creature type, because cards refer to a type in the
 * aggregate — "Elves you control", not "Elf you control". Only the irregular
 * endings Magic's type list actually contains are handled.
 */
export function pluralOfType(type: string): string {
  // Elf -> Elves, Dwarf -> Dwarves. Lathril says "ten untapped Elves you
  // control", so missing this drops one of the format's best-known kindred
  // commanders.
  if (/f$/i.test(type)) return type.replace(/f$/i, 'ves');
  // Sphinx -> Sphinxes, Fungus -> Funguses, Leech -> Leeches.
  if (/(s|x|z|ch|sh)$/i.test(type)) return `${type}es`;
  return `${type}s`;
}

const tokenDescriptorCache = new Map<string, RegExp>();

/**
 * A token's printed type line inside a "create" clause — "Goblin creature
 * tokens", "Necron Warrior artifact creature tokens". Any number of
 * intervening words, since a token's full type line can carry several
 * subtypes and permanent types before "tokens" — one intervening word was
 * not enough to strip "Necron Warrior artifact creature tokens", and Their
 * Number Is Legion falsely read as a Necron payoff as a result.
 */
function tokenDescriptorPattern(type: string): RegExp {
  let pattern = tokenDescriptorCache.get(type);
  if (!pattern) {
    const forms = `(?:${escapeRegExp(type)}|${escapeRegExp(pluralOfType(type))})`;
    pattern = new RegExp(`\\b${forms}(?:\\s+\\w+)*\\s+(?:creature\\s+)?tokens?\\b`, 'gi');
    tokenDescriptorCache.set(type, pattern);
  }
  // Shared cached regex with /g — reset before each use.
  pattern.lastIndex = 0;
  return pattern;
}

/**
 * The card's own text with token-descriptor phrases ("Goblin creature
 * tokens") erased, but only *inside* a "create ... token" clause — the
 * Krenko's Command case the stripping exists for, mirroring
 * `findProducedTokenTypes`'s own clause-scoping. Stripping the same phrase
 * everywhere else is wrong: it erased Gleaming Overseer's "Zombie tokens you
 * control have hexproof and menace", Eternal Skylord's flying grant, and
 * Dreadhorde Invasion's attack trigger, none of which are inside a
 * token-creation clause.
 */
function withoutTokenDescriptors(text: string, type: string): string {
  return text.replace(/create[^.;]*token[^.;]*/gi, (clause) =>
    clause.replace(tokenDescriptorPattern(type), ' '),
  );
}

/** Matches a word or its plural, on a word boundary. Cached: this runs against
 * every candidate in a pool of thousands. */
function wordPattern(word: string): RegExp {
  let pattern = wordPatternCache.get(word);
  if (!pattern) {
    pattern = new RegExp(
      `\\b(?:${escapeRegExp(word)}|${escapeRegExp(pluralOfType(word))})\\b`,
      'i',
    );
    wordPatternCache.set(word, pattern);
  }
  return pattern;
}

/**
 * Whether the card sacrifices *itself*, as opposed to an indefinite object.
 *
 * Two spellings, because Scryfall changed theirs. Older text named the card
 * ("Sacrifice Arid Mesa:"); current text says "Sacrifice this land:" /
 * "Sacrifice this creature:". Both are read off the RAW text — the
 * name-stripped copy renders the first form as a bare "Sacrifice :".
 */
function detectsSelfSacrifice(rawText: string, names: string[]): boolean {
  if (/\bsacrifice this\b/i.test(rawText)) return true;
  return names.some((name) => {
    // .split() on any string always returns at least one element.
    const short = name.split(',')[0]!.trim();
    return short !== '' && new RegExp(`sacrifice ${escapeRegExp(short)}\\b`, 'i').test(rawText);
  });
}

/**
 * Whether every +1/+1 counter clause on the card targets only itself.
 *
 * Modeled on `detectsSelfSacrifice`: read off the RAW text, because
 * name-stripping destroys the evidence — "put a +1/+1 counter on Kalamax"
 * name-stripped is indistinguishable from a counter put on anything. A card
 * whose only counter clause grows itself (Kalamax's copy trigger,
 * Dragonsguard Elite's Magecraft) is not producing for a +1/+1 Counters
 * deck; a card with no counter clause at all trivially does not "grow only
 * itself" either.
 */
function detectsSelfGrowth(rawText: string, names: string[]): boolean {
  const counterClauses = clauses(rawText).filter((c) => /\+1\/\+1 counters?/i.test(c));
  if (counterClauses.length === 0) return false;
  const shortNames = names.map((name) => name.split(',')[0]!.trim()).filter((n) => n !== '');
  return counterClauses.every((clause) => {
    if (/\bon this (?:creature|permanent)\b/i.test(clause)) return true;
    return shortNames.some((short) =>
      new RegExp(`\\bon ${escapeRegExp(short)}\\b`, 'i').test(clause),
    );
  });
}

/** Quantifiers a sacrifice cost is phrased with, beyond the small set the
 * catalog used to test for — "one or more", "up to N", and "any number of"
 * all pay a real cost, and Plumb the Forbidden ("you may sacrifice one or
 * more creatures") matched none of the old set at all. */
const SACRIFICE_QUANTIFIER =
  'a|an|another|one or more|up to (?:one|two|three|four|five|six|seven|eight|nine|ten|\\d+)|' +
  'any number of|two|three|four|five|\\d+|x';

const sacrificeKindCache = new Map<string, RegExp>();

/**
 * The portion of a clause that actually describes what's being sacrificed.
 *
 * A `:` still wins outright and takes everything before it, unchanged from
 * the original cost/effect split this replaces (Nim Devourer's "{B}{B}:
 * Return this card from your graveyard to the battlefield, then sacrifice a
 * creature" must keep reading only "{B}{B}" as the cost — the "sacrifice"
 * there is the ability's *effect*, paid for by the loyalty-style colon, not
 * what's being spent to activate it; searching for "sacrifice" before
 * checking for a colon at all wrongly credited this, Polygraph Orb, and
 * Sorin, Imperious Bloodlord with a consumes role neither one has).
 *
 * Only once there's no colon at all does this anchor on the word
 * "sacrifice" and bound forward to the next comma — a triggered ability's
 * "Whenever/If you sacrifice X, [effect]" shape, where the comma separates
 * the condition from an unrelated effect rather than continuing a cost
 * list. Blood Hypnotist's "Whenever you sacrifice one or more Blood
 * tokens, target creature can't block this turn" must not read the
 * post-comma "target creature" as the sacrificed object — the old
 * unbounded scan (a plain "everything before the colon, or the whole
 * clause" cut) did exactly that. Anchoring on "sacrifice" first (rather
 * than cutting at the clause's first comma outright) keeps "As an
 * additional cost to cast this spell, sacrifice a Goblin" working, since
 * that comma sits *before* "sacrifice" and never enters the scan.
 */
function sacrificeObjectSpan(clause: string): string {
  const colon = clause.indexOf(':');
  if (colon !== -1) return clause.slice(0, colon);
  const from = clause.search(/\bsacrifice\b/i);
  if (from === -1) return clause;
  const rest = clause.slice(from);
  const comma = rest.indexOf(',');
  return comma === -1 ? rest : rest.slice(0, comma);
}

/**
 * Whether a clause's COST sacrifices an object of the given kind — "a
 * creature", "a Zombie", "an artifact", "a token" — not merely mentions it
 * somewhere else in the same ability.
 *
 * Shared by `aristocrats.consumes` and `detectKindred`'s own consumes test,
 * which used to disagree about the same sentence in both directions:
 * Wilhelt's "you may sacrifice a Zombie" is a Zombie consumer but wasn't
 * recognised as a sacrifice outlet at all, because the old aristocrats
 * regex required the literal word "creature"; Sophia's "{1}, Sacrifice an
 * artifact token: Put a +1/+1 counter on each Dog you control" registered
 * as *consuming Dogs*, which she does not, because the old check read the
 * whole clause instead of just the cost.
 *
 * Deliberately excludes "sacrifices" (third person) — "Each player
 * sacrifices a creature" is an edict, not an outlet, and must keep failing.
 */
function sacrificesKind(clause: string, kind: string): boolean {
  let pattern = sacrificeKindCache.get(kind);
  if (!pattern) {
    const forms = `(?:${escapeRegExp(kind)}|${escapeRegExp(pluralOfType(kind))})`;
    pattern = new RegExp(`\\bsacrifice (?:${SACRIFICE_QUANTIFIER})\\b.*\\b${forms}\\b`, 'i');
    sacrificeKindCache.set(kind, pattern);
  }
  return pattern.test(sacrificeObjectSpan(clause));
}

const SACRIFICE_OBJECT_PATTERN = new RegExp(
  `\\bsacrifice (?:${SACRIFICE_QUANTIFIER})\\s+([a-z][a-z'-]*)`,
  'i',
);

/**
 * Whether a clause's cost sacrifices a creature — either the bare word
 * "creature[s]", or a named creature type the card never spells out
 * generically. Krenko's own sacrifice outlets (Goblin Bombardment,
 * Siege-Gang Commander, Arms Dealer, Goblin Grenade) all say "Sacrifice a
 * Goblin", never the word "creature".
 */
function sacrificesACreature(clause: string, vocab: Vocabulary): boolean {
  if (sacrificesKind(clause, 'creature')) return true;
  const match = SACRIFICE_OBJECT_PATTERN.exec(sacrificeObjectSpan(clause));
  return !!match && vocab.typeByWord.has(match[1]!.toLowerCase());
}

/** The other resources a sacrifice cost can list alongside creature — when
 * it does, creature is one co-equal, fungible option rather than the
 * card's actual plan. Aristocrats' own description draws this line:
 * "sacrificing an artifact or a land is a different deck." */
const OTHER_SACRIFICEABLE_RESOURCES = /\b(?:artifact|land|permanent|enchantment|planeswalker)\b/i;

/**
 * Whether a clause's cost sacrifices a creature *specifically*, not
 * creature as one interchangeable choice in an "artifact, creature, or
 * land"-style list. Greater Gargadon's suspend-acceleration cost
 * ("Sacrifice an artifact, creature, or land: Remove a time counter...")
 * technically offers creature as a legal choice, but the card has no
 * preference toward it at all — functionally a ritual/free-spell cost, not
 * a sacrifice outlet a creature-focused deck is built around.
 */
function sacrificesCreatureSpecifically(clause: string, vocab: Vocabulary): boolean {
  if (!sacrificesACreature(clause, vocab)) return false;
  const cost = sacrificeObjectSpan(clause);
  return !(OTHER_SACRIFICEABLE_RESOURCES.test(cost) && /\bor\b/i.test(cost));
}

const TIME_COUNTER_PATTERN = new RegExp(`\\b(?:${TIME_COUNTER_KEYWORDS.join('|')})\\b`, 'i');
const MINUS_ONE_MINUS_ONE_PATTERN = new RegExp(
  `\\b(?:${MINUS_ONE_MINUS_ONE_KEYWORDS.map((k) => `${k}(?:s|ed|ing)?`).join('|')})\\b`,
  'i',
);

/**
 * Counter kinds named in the corpus beyond +1/+1 and -1/-1: stun (rule
 * 122.1d), lore (Sagas, rule 714), and the LOTR-set kinds — burden, oil,
 * corpse, supply, foreshadow, stash, eon, enlightened, loyalty. Each is
 * just a name from CR 122.1's glossary of counter types, recognised
 * generically ("<name> counter(s)") rather than as its own keyword ability.
 */
const NAMED_COUNTER_KINDS = [
  'stun',
  'lore',
  'burden',
  'oil',
  'corpse',
  'supply',
  'foreshadow',
  'stash',
  'eon',
  'enlightened',
  'loyalty',
];

/**
 * The specific kind of counter a clause cares about — "+1/+1", "-1/-1",
 * "time" (Suspend/Vanishing/Time Travel), "stun", "loyalty", or whatever
 * named counter the card itself prints. Counters are a family, not a
 * keyword — the corpus alone needs at least a dozen kinds beyond the
 * literal string "+1/+1", and most of them (Blight, Persist, Suspend,
 * Vanishing) only ever name their counter inside reminder text that's
 * already stripped by the time this runs.
 *
 * Deliberately does NOT fall back to "whatever word precedes 'counter(s)'"
 * generically — The Ozolith's "if it had counters on it" would wrongly
 * extract "had" as a counter kind. A card that only ever says bare
 * "counters" stays unqualified on purpose.
 */
function findCounterKind(clause: string): string | undefined {
  const plusMinus = clause.match(/([+-]\d*\/[+-]\d*)\s+counters?/i);
  if (plusMinus) return plusMinus[1];
  if (MINUS_ONE_MINUS_ONE_PATTERN.test(clause)) return '-1/-1';
  if (TIME_COUNTER_PATTERN.test(clause) || /\btime counters?\b/i.test(clause)) return 'time';
  for (const kind of NAMED_COUNTER_KINDS) {
    if (new RegExp(`\\b${kind} counters?\\b`, 'i').test(clause)) return kind;
  }
  return undefined;
}

/** Every counter kind a card's own text cares about, for `supporterMatches`
 * (synergy.ts) to narrow a `counterType`-qualified signal's citable
 * supporters the same way it narrows `creatureType`/`keyword`. */
function findAllCounterKinds(text: string): string[] {
  const found = new Set<string>();
  for (const clause of clauses(text)) {
    const kind = findCounterKind(clause);
    if (kind) found.add(kind);
  }
  return [...found];
}

/** Keywords whose card is itself Max speed's or day/night's own mechanic,
 * rather than merely reading a state someone else produced — Momentum
 * Breaker's "Start your engines!", Graveyard Trespasser's "Daybound". */
const GAME_STATE_KEYWORDS: ReadonlyArray<readonly [string, string]> = [
  ['maxSpeed', 'Max speed'],
  ['maxSpeed', 'Start your engines!'],
  ['dayNight', 'Daybound'],
  ['dayNight', 'Nightbound'],
];

/**
 * The persistent shared game state a clause produces or reads, if any — the
 * Ring, the monarch, the initiative, Max speed, and day/night. Unlike
 * `findCounterKind`'s vocabulary of counter kinds, these five have nothing
 * in common structurally, so each gets its own real-card-verified pattern
 * rather than one generic shape.
 *
 * Day/night is scoped to the actual templated phrases ("it's neither day
 * nor night", "it becomes day/night", "day becomes night") rather than the
 * bare words "day"/"night" — those appear in unrelated contexts too
 * (Replicating Ring's own "night counter", "Night Out in Vegas"'s mode
 * name), which the phrase-scoped pattern never matches.
 */
function findGameState(clause: string): string | undefined {
  if (/\bthe ring tempts you\b|\bring-bearer\b/i.test(clause)) return 'theRing';
  if (/\bthe monarch\b/i.test(clause)) return 'monarch';
  if (/\bthe initiative\b/i.test(clause)) return 'initiative';
  if (/\bmax speed\b|\byour engines\b/i.test(clause)) return 'maxSpeed';
  if (
    /\bit'?s (?:neither day nor night|day|night)\b|\bit becomes (?:day|night)\b|\bday becomes night\b|\bnight becomes day\b/i.test(
      clause,
    )
  ) {
    return 'dayNight';
  }
  return undefined;
}

/** Every game state a card's own keywords or text produce or read — see
 * `findGameState`. Feeds `qualifierKind: 'gameState'`. */
function findAllGameStates(text: string, keywords: string[]): string[] {
  const found = new Set<string>();
  for (const [state, keyword] of GAME_STATE_KEYWORDS) {
    if (keywords.includes(keyword)) found.add(state);
  }
  for (const clause of clauses(text)) {
    const state = findGameState(clause);
    if (state) found.add(state);
  }
  return [...found];
}

/**
 * Whether a clause makes `subject` cheaper or free — "Equipment spells you
 * cast cost {1} less", "equip {0}", "pay {0} rather than pay the equip
 * cost", "the second spell you cast each turn costs {2} less". Modelled once
 * and parameterised by what it reduces, rather than a bespoke regex per
 * archetype: Danitha (Aura and Equipment spells), Puresteel Paladin (equip
 * {0}), Bruenor Battlehammer (free equip), Bladehold War-Whip (other
 * Equipment's own equip cost), and Alisaie Leveilleur's Dualcast (the second
 * spell each turn) are all this same shape. Cost reduction is `enables`, not
 * `rewards` — it turns the engine on faster, it doesn't reward you for
 * having engaged with it.
 */
function reducesCostOf(text: string, subject: RegExp): boolean {
  return clauses(text).some(
    (clause) => subject.test(clause) && /costs? \{?\d|pay \{0\}|equip \{0\}/i.test(clause),
  );
}

/**
 * The individual face names inside a Scryfall-joined card name
 * ("Front // Back" -> ["Front", "Back"]). A single-faced card's name has no
 * " // " and splits into just itself.
 *
 * Needed because oracle text names only the face it belongs to ("Stomp
 * deals 2 damage...", never "Bonecrusher Giant // Stomp deals..."), but
 * `row.back_name` alone doesn't cover this — it's null for split, adventure,
 * and flip layouts (see @mtg/card-model's isTwoSidedLayout, which reserves
 * it for transform/modal_dfc only), even though those layouts join their
 * stored `name` with " // " the exact same way. Without this, a bare face
 * name in oracle text (Bonecrusher Giant's Adventure half, "Stomp") was
 * never recognised as a self-reference and so never stripped.
 */
function faceNamesIn(name: string): string[] {
  return name.split(' // ');
}

/**
 * Removes reminder text — the parenthetical restatement of a keyword.
 *
 * Reminder text explains a keyword the card already has; it is never an
 * ability of its own. Leaving it in produced real false positives: Sliver
 * Gravemother's Encore reminder text ends "They gain haste", which read as
 * the card *granting* haste to your team, i.e. an active Haste payoff.
 */
function stripReminderText(text: string): string {
  return text.replace(/\([^)]*\)/g, ' ');
}

/**
 * Normalises two "lord" templating variants onto the one shape the rest of
 * the catalog expects — "<Type> creatures you control get/gain/have" —
 * rather than adding a third regex for each archetype that cares.
 *
 * Older wording omits "you control" ("All Sliver creatures get +1/+1", Muscle
 * Sliver); other cards omit "creatures" ("Zombies you control get +1/+1",
 * Tomb Tyrant). Functionally identical lords, sorted by which decade the card
 * was printed in. Scoped to known creature-type words specifically, so it
 * can't misfire on "for each land you control" or similar unrelated phrasing.
 */
function normalizeLordWording(text: string, vocab: Vocabulary): string {
  let out = text.replace(/\ball ([a-z][a-z'-]*) creatures\b/gi, (whole, word: string) =>
    vocab.typeByWord.has(word.toLowerCase()) ? `${word} creatures you control` : whole,
  );
  out = out.replace(
    /\b([a-z][a-z'-]*) you control (get|gain|have|gets|gains)\b/gi,
    (whole, word: string, verb: string) =>
      vocab.typeByWord.has(word.toLowerCase()) ? `${word} creatures you control ${verb}` : whole,
  );
  return out;
}

/** The card types a `cardType` qualifier can narrow to — the part of the
 * type line before the em dash, supertypes (Legendary, Basic, Snow, World,
 * Ongoing) excluded because they say nothing about what the card *is*. */
const CARD_TYPES = [
  'Creature',
  'Instant',
  'Sorcery',
  'Artifact',
  'Enchantment',
  'Land',
  'Planeswalker',
  'Battle',
  'Kindred',
];

function findCardTypes(typeLine: string): string[] {
  const beforeDash = typeLine.split('—')[0] ?? typeLine;
  return CARD_TYPES.filter((type) => new RegExp(`\\b${type}\\b`, 'i').test(beforeDash));
}

/**
 * Permanent subtypes a `permanentSubtype` qualifier can narrow to. A curated
 * constant rather than a full Scryfall subtype catalog fetch — that would be
 * an api-policy-gated change (see docs/api-policy.md) for a handful of
 * subtypes the corpus actually cares about.
 */
const PERMANENT_SUBTYPES = ['Vehicle', 'Equipment', 'Saga', 'Clue', 'Treasure', 'Food'];

/** The five WUBRG colors a `color` qualifier can narrow to. Devotion (CR
 * 700.6) is defined per color, and can be defined for a color pair too
 * ("devotion to blue and black") — `monoColorDevotion`'s own matcher
 * excludes that shape deliberately, so this list only ever needs to name
 * one color at a time. */
const COLORS = ['White', 'Blue', 'Black', 'Red', 'Green'];

function findPermanentSubtypes(typeLine: string): string[] {
  return PERMANENT_SUBTYPES.filter((subtype) => new RegExp(`\\b${subtype}\\b`, 'i').test(typeLine));
}

/** The subtypes the `artifacts` archetype's `is` role recognizes — Equipment
 * and Saga are `PERMANENT_SUBTYPES` too, but they're voltron's and counters'
 * territory respectively, not artifacts'. */
const ARTIFACT_ARCHETYPE_SUBTYPES = ['Vehicle', 'Food', 'Clue', 'Treasure'];

/** A `drain` clause whose *trigger* is "an opponent loses life" itself, by
 * any cause — Exquisite Blood, Bloodthirsty Conqueror. This is `rewards`
 * only: the clause doesn't cause the loss, it reads someone else's. Shared
 * so `produces` can exclude exactly this shape rather than double-counting
 * it, while still catching triggers that read a *different* resource and
 * cause the loss themselves (Sanguine Bond's "whenever you gain life"). */
const DRAIN_TRIGGER_READS_LOSS =
  /\bwhenever (?:an? )?(?:opponent|player)s? (?:loses?|lose) life\b/i;

/** A `cyclingDiscard` clause whose *trigger* is discarding/cycling itself
 * (Curator of Mysteries, Ivora, Rielle) — `rewards` only, the same
 * causes-vs-reads split as `DRAIN_TRIGGER_READS_LOSS`. */
const CYCLING_DISCARD_TRIGGER_READS_DISCARD = /\bwhenever you (?:cycle|discard)\b/i;

/** A `cardDraw` clause whose *trigger* is you drawing a card itself (Chasm
 * Skulker, Psychosis Crawler, Toothy, Ominous Seas, Homunculus Horde's own
 * "your second card each turn") — `rewards` only, the same causes-vs-reads
 * split as `DRAIN_TRIGGER_READS_LOSS`. Deliberately scoped to "you draw":
 * Consecrated Sphinx's "whenever an opponent draws a card, you may draw two
 * cards" reads someone *else's* draw and still causes its own — that stays
 * `produces`, not excluded by this. */
const CARD_DRAW_TRIGGER_READS_DRAW = /\bwhenever you draws? (?:a|an|your \w+) cards?\b/i;

/** Any `cardDraw` replacement effect — "if/when [someone] would draw a
 * card, [something else happens] instead". None of these cause a draw;
 * they redirect or modify one already happening from another source, so
 * none is `produces`. Broader than it needs to be for the three amplifies
 * cards below on purpose: found checking the full card pool, not assumed,
 * after the ungated `produces` pattern this excludes from also caught
 * Eruth, Tormented Prophet ("exile the top two cards ... instead" — no
 * draw at all, just a different form of card access) and Urabrask, Heretic
 * Praetor ("the next time *they* would draw a card this turn, instead they
 * exile..." — a tax on opponents, not a benefit to you either way). */
const CARD_DRAW_REPLACEMENT = /\bwould draws? an? cards?\b[^.]*\binstead\b/i;

/** The narrower "draw two/three/N cards instead" shape specifically
 * (Teferi's Ageless Insight, Thought Reflection, Alhammarret's Archive) —
 * this doubles a draw rather than merely redirecting or denying one, so
 * it's `amplifies`, the same reasoning `artifacts`' own replacement
 * effects (Academy Manufactor, Xorn) are `amplifies` only and never also
 * `produces`. */
const CARD_DRAW_REPLACEMENT_AMPLIFIES =
  /\bif you would draw a card\b[^.]*\bdraw (?:two|three|four|\d+) cards? instead\b/i;

/** A `burn` clause whose target is *only* its own controller — pain lands
 * (Adarkar Wastes, Karplusan Forest, Sulfurous Springs: "This land deals 1
 * damage to you.") pay a cost, they don't advance a damage plan. Checked
 * against the full clause, not just the "to you" phrase, so a spell that
 * also hits a real target in the same breath (Char: "deals 3 damage to any
 * target and 3 damage to you") is never excluded by its own downside. */
const BURN_SELF_ONLY_DAMAGE = /\bdeals? (?:\d+|that much) damage to (?:you|yourself)\b/i;

/** "If a source [you control] would deal damage ..., it deals
 * double/triple/that much plus N ... instead" — Furnace of Rath, Fiery
 * Emancipation, Gratuitous Violence, Torbran, Thane of Red Fell. Requires an
 * actual increase word after "it deals" rather than matching any
 * would-deal-damage replacement, so a same-amount *redirect* (Harsh
 * Judgment: "it deals that damage to its controller instead" — no increase,
 * just a new target) is never mistaken for an amplifier. */
const BURN_DAMAGE_DOUBLER =
  /\bwould deal damage\b[^.;]*\bit deals (?:double|triple|that much(?: damage)? plus|an amount of damage equal to|the result of)[^.;]*\binstead\b/i;

/** The doubler shape above, but redirected onto the controller or the
 * source itself (Goldnight Castigator: "if a source would deal damage to
 * you/this creature, it deals double that damage to you/this creature
 * instead") — a real downside some risk-reward creatures carry, not a burn
 * payoff. Checked against the same clause `BURN_DAMAGE_DOUBLER` matched, to
 * exclude exactly this shape rather than every doubler that happens to
 * mention "you". */
const BURN_DAMAGE_DOUBLER_SELF_ONLY =
  /\bit deals (?:double|triple|that much(?: damage)? plus)[^.;]*\bto (?:you|yourself|this (?:creature|permanent)|itself)\b/i;

/** Keyword abilities whose entire "at the beginning of the next end step"
 * cleanup lives inside their own reminder text (Unearth, Encore, Dash,
 * Blitz, Mobilize, Warp), which stripReminderText deletes — the same shape
 * Cascade/Suspend forced on `freeSpells`. `temporaryEffects.produces` reads
 * this list twice: once against `CardFacts.keywords` for a card that has
 * the keyword itself, and once as a granting clause (Grixis: "creature
 * cards in your graveyard have unearth") for a card that grants it to
 * others — that clause survives stripping, since it sits outside the
 * reminder parenthetical it's introducing. */
const TEMPORARY_EFFECT_KEYWORDS = ['Unearth', 'Encore', 'Dash', 'Blitz', 'Mobilize', 'Warp'];

/** Word lookups for `findQualifier`, mirroring `Vocabulary.typeByWord` for the
 * three qualifier kinds that narrow to a curated constant instead of a
 * creature-type vocabulary — Kalamax copies *instants*, not creatures. */
const CARD_TYPE_BY_WORD = new Map(CARD_TYPES.map((type) => [type.toLowerCase(), type]));
const PERMANENT_SUBTYPE_BY_WORD = new Map(
  PERMANENT_SUBTYPES.map((subtype) => [subtype.toLowerCase(), subtype]),
);
const COLOR_BY_WORD = new Map(COLORS.map((color) => [color.toLowerCase(), color]));

/** Keywords that are themselves an alternative cost, rather than text saying
 * so — Evoke (Walker of the Grove), Cleave (Lantern Flare), Delve (Empty the
 * Pits), Convoke (Vault Guardsman). */
const ALTERNATIVE_COST_KEYWORDS = ['Evoke', 'Cleave', 'Delve', 'Convoke'];

/** Keywords whose only "without paying its mana cost"-shaped text lives in
 * their own reminder text, which `stripReminderText` deletes — Cascade
 * (Maelstrom Colossus), Discover (Hurl into History, the same mechanic under
 * a newer name), Suspend (Lotus Bloom), Plot (Unscrupulous Contractor: pay
 * now, cast free later), Rebound (Staggershock: cast again free from
 * exile). Feeds `freeSpells`, since the bare keyword is all that survives
 * in `facts.text` for these. */
const FREE_CAST_KEYWORDS = ['Cascade', 'Discover', 'Suspend', 'Plot', 'Rebound'];

/**
 * The two self-referential templates Wizards uses for "you may cast this
 * spell for something other than its mana cost": Fierce Guardianship's
 * commander clause ("cast this spell without paying its mana cost") and the
 * pay-alternative template (Snuff Out, Thunderclap, Force of Despair,
 * "rather than pay this spell's mana cost"). Deliberately scoped to "this
 * spell" — Nissa, Worldsoul Speaker's "rather than pay the mana cost for
 * permanent spells you cast" reduces *other* spells' cost, which is
 * `enables` (`reducesCostOf`), not a property of Nissa herself.
 */
const SELF_ALTERNATIVE_COST_PATTERN =
  /\bcast this spell without paying its mana cost\b|\brather than pay(?:ing)? this spell'?s mana cost\b/i;

function hasAlternativeCost(text: string, manaCost: string | null, keywords: string[]): boolean {
  if (manaCost?.includes('/P')) return true;
  if (ALTERNATIVE_COST_KEYWORDS.some((keyword) => keywords.includes(keyword))) return true;
  return SELF_ALTERNATIVE_COST_PATTERN.test(text);
}

/** "Modified creature(s)/permanent(s)" and "is/was modified" — CR's umbrella
 * term for a permanent with a counter on it or an Equipment/Aura attached.
 * Excludes "these modified rules" (Booster Blitz's house-rule variant,
 * nothing to do with the Modified mechanic). */
const MODIFIED_PATTERN =
  /\bmodified (?:creatures?|permanents?)\b|\b(?:is|are|was|were|it'?s) modified\b/i;

/** An actual win condition ("you win the game"), not a mere prevention
 * effect. The Book of Exalted Deeds grants an Angel "you can't lose the game
 * and your opponents can't win the game" — a symmetric protection clause,
 * not a win condition for its own controller — so it correctly reads false
 * here despite archetypes.md naming it as an example. */
const ALTERNATE_WIN_PATTERN = /\byou win the game\b/i;

export function buildCardFacts(row: CardRow, vocab: Vocabulary): CardFacts {
  const rawText = row.oracle_text ?? '';
  const faceNames = faceNamesIn(row.name);
  const text = normalizeLordWording(
    stripReminderText(stripSelfReferences(rawText, ...faceNames, row.back_name ?? null)),
    vocab,
  );
  const typeLine = row.type_line ?? '';
  return {
    name: row.name,
    typeLine,
    text,
    rawText,
    creatureTypes: parseJsonArray(row.creature_types),
    keywords: parseJsonArray(row.keywords),
    isChangeling: !!row.is_changeling,
    producedTokenTypes: [
      ...new Set([...findProducedTokenTypes(text, vocab), ...findAmassedTypes(text, vocab)]),
    ],
    sacrificesItself: detectsSelfSacrifice(rawText, faceNames),
    growsItself: detectsSelfGrowth(rawText, faceNames),
    isLand: /\bLand\b/.test(typeLine),
    isEquipment: /\bEquipment\b/.test(typeLine),
    isAura: /\bAura\b/.test(typeLine),
    cardTypes: findCardTypes(typeLine),
    permanentSubtypes: findPermanentSubtypes(typeLine),
    counterKinds: findAllCounterKinds(text),
    gameStates: findAllGameStates(text, parseJsonArray(row.keywords)),
    cmc: row.cmc ?? 0,
    alternativeCost: hasAlternativeCost(text, row.mana_cost, parseJsonArray(row.keywords)),
    modified: MODIFIED_PATTERN.test(text),
    alternateWin: ALTERNATE_WIN_PATTERN.test(text),
  };
}

// ---------------------------------------------------------------------------
// The archetype catalog
// ---------------------------------------------------------------------------

type Matcher = RegExp | ((f: CardFacts, vocab: Vocabulary) => boolean);

export interface ArchetypeDef {
  key: string;
  label: string;
  description: string;
  weight: number;
  /** Per-role matchers. A card matching any matcher for a role gains it. */
  roles: Partial<Record<Role, Matcher[]>>;
  /**
   * When set, a match may be narrowed to a creature type the card's text
   * restricts it to — the Sliver Gravemother case. A qualified signal only
   * counts supporters of that type, and separately implies kindred for it.
   */
  qualifiable?: QualifierKind;
  /**
   * Which role is this archetype's identity, and how many citable cards must
   * show it for the archetype to be reported at all. Defaults to `rewards`
   * x1 — see `definingRequirement`. Membership (any role) still counts
   * *cards*, once this bar is cleared; it just cannot clear the bar alone.
   */
  definingRole?: Role;
  definingMinimum?: number;
}

function matches(matcher: Matcher, facts: CardFacts, vocab: Vocabulary): boolean {
  return typeof matcher === 'function' ? matcher(facts, vocab) : matcher.test(facts.text);
}

/**
 * Archetypes keyed by their real names, because that's what a player would
 * call them. Kindred and keyword-care are generated per qualifier rather than
 * listed here — see `detectKindred` / `detectKeywordCare`.
 *
 * Weights are a first pass and want tuning against real lists; they were set
 * before any measurement was possible.
 */
/**
 * Whether this card itself makes you draw — the shape `cardDraw`'s
 * `produces` role reads, shared with the card-function layer
 * (`cardFunctions.ts`) so "draws you cards" means one thing everywhere.
 * See that role's comment for the imperative-"draw" versus third-person-
 * "draws" split and the two exclusions.
 */
export function causesYouToDraw(f: CardFacts): boolean {
  return clauses(f.text).some((c) => {
    if (CARD_DRAW_TRIGGER_READS_DRAW.test(c) || CARD_DRAW_REPLACEMENT.test(c)) {
      return false;
    }
    if (
      /\bdraw (?:a|an|\d+|x|that many|two|three|four|five|six|additional|extra) cards?\b/i.test(c)
    ) {
      return true;
    }
    return /\b(?:each|all|every) players? draws? (?:a|an|\d+|x|that many|two|three|four|five|six|additional|extra) cards?\b/i.test(
      c,
    );
  });
}

/**
 * Untapping your own permanents — the tapForValue archetype's other named
 * ingredient besides tapping one as a cost. Real templates, checked against
 * the card database: "Untap another target artifact" (Manifold Key),
 * "Untap target creature" (Thousand-Year Elixir, Wirewood Symbiote), "tap or
 * untap target permanent" (Pestermite), "untap them" after naming your own
 * tapped creatures (Lulu, Loyal Hollyphant), and Seedborn Muse's "Untap all
 * permanents you control". A steal effect's untap serves the theft, not
 * you, so "Untap that creature" (Act of Treason) and "untap target creature
 * and gain control of it" (Bringer of the Red Dawn) both stay out, as does
 * untapping "target artifact an opponent controls" (Hyperion Blacksmith).
 */
const UNTAPPERS: Matcher[] = [
  /\buntap (?:target |all |each )?(?:permanents?|creatures?|artifacts?|lands?)\b[^.\n]*you control\b/i,
  /\b(?:tap or )?untap (?:up to (?:one|two|three) )?(?:another |other )?target (?:nonland )?(?:permanent|creature|artifact|land)s?(?:,? (?:or )?(?:creature|artifact|land)s?)*\b(?![^.\n]*\b(?:gain control|an opponent controls)\b)/i,
  /\btapped (?:creatures?|permanents?|artifacts?|lands?) you control\b[^.\n]*\buntap them\b/i,
];

/** Persist or undying given to several creatures at once — "creatures ...
 * have undying" (Mikaeus, the Unhallowed) or "each ... creature(s) ... has /
 * gains persist" (Isilu, Cauldron of Souls). See aristocrats' rewards. */
const MASS_PERSIST_GRANT =
  /\b(?:creatures\b[^.;]*?\b(?:have|gain)|each\b[^.;]*?\bcreatures?\b[^.;]*?\b(?:has|have|gains?))\s+(?:persist|undying)\b/i;

/** A creature dying, as a trigger — aristocrats' death payoffs, and a Death
 * Loop's per-lap payoff. The two exclusions are explained at aristocrats'
 * rewards. Plain regexes on purpose: findQualifier reads their match text. */
const DEATH_TRIGGERS: RegExp[] = [
  /(?:whenever|if)(?:(?!dealt damage by)[^.;])*(?<!would )\b(?:dies?|dying)\b/i,
  /(?:whenever|if)[^.;]*is put into (?:a|your) graveyard from the battlefield/i,
  /(?:whenever|if)[^.;]*is put into exile from the battlefield/i,
];

// ---------------------------------------------------------------------------
// Loops (owner decision, 2026-12-11). A loop is a cycle through four jobs:
// a repeater that turns the output back into input (`enables`), a
// limit-breaker that removes what stops the repeat (`amplifies`), a payoff
// that triggers every lap (`rewards`), and a finisher that turns the pile-up
// into a win (`consumes`). Each card is matched for the job it can do;
// whether the jobs close a cycle is a list-level question, answered by the
// lifecycle slots (lifecycle.ts) and, for mana, by `manaLoopCloses`.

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

/** A matcher anchored to the start of one ability. Role matchers test a
 * card's whole text, where `^` would only ever see its first line. */
function inClause(pattern: RegExp): Matcher {
  return (f) => clauses(f.text).some((clause) => pattern.test(clause));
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
  if (!m) return 0;
  // "Add {W} or {U}" and "Add {G}, {W}, or {U}" are one mana, chosen.
  const alternatives = m[1]!.split(/\s*,\s*(?:or\s+)?|\s+or\s+/);
  const symbols = Math.max(...alternatives.map((a) => a.match(/\{[wubrgc]\}/gi)?.length ?? 0));
  if (symbols > 0) return symbols;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5 };
  const word = /\b(one|two|three|four|five) mana\b/i.exec(m[1]!);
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

export const ARCHETYPES: ArchetypeDef[] = [
  {
    key: 'aristocrats',
    label: 'Aristocrats',
    description:
      'Sacrificing your own creatures for value — fodder, an outlet to sacrifice it to, and payoffs that ' +
      'trigger when a creature dies. Deliberately creature-specific: sacrificing an artifact or a land is a ' +
      'different deck.',
    weight: 20,
    // A death trigger restricted to a creature type — Ajani, Nacatl Pariah's
    // "Whenever one or more other Cats you control die..." — is a Cat
    // payoff, not evidence of a generic sacrifice-anything plan, the same
    // reasoning goWide/reanimator already apply to their own restricted
    // payoffs.
    qualifiable: 'creatureType',
    roles: {
      // "Sacrifice a creature:" or "Sacrifice a Goblin:" — an indefinite
      // creature (by name or by type), not itself. A fetch land sacrificing
      // itself for mana is not this synergy even though the word appears.
      // sacrificesCreatureSpecifically (not the broader sacrificesACreature)
      // — Greater Gargadon's "Sacrifice an artifact, creature, or land" is
      // not a creature-specific plan just because creature is one legal
      // choice among three fungible ones.
      consumes: [
        (f: CardFacts, vocab: Vocabulary) =>
          clauses(f.text).some((clause) => sacrificesCreatureSpecifically(clause, vocab)),
        // Exploit's own operative text ("you may sacrifice a creature") is
        // reminder-only; the keyword's printed name survives stripping.
        /\bexploit\b/i,
      ],
      // "dying" as well as "dies"/"die": Teysa Karlov reads "If a creature
      // dying causes a triggered ability ... to trigger", and a plural
      // subject reads "die" rather than "dies" — Ajani, Nacatl Pariah's own
      // transform trigger is "Whenever one or more other Cats you control
      // die...". CR 700.4 defines "dies" as put into a graveyard from the
      // battlefield — Psychomancer spells that definition out instead of
      // using the word, and exile-from-the-battlefield is the same shape
      // (Skullclamp-adjacent "sacrifice or exile" outlets included).
      //
      // Two exclusions, both real cards found reviewing a live citation
      // list rather than the grounding decks. This has to stay a plain
      // regex (not a function matcher) for both: findQualifier reads a
      // regex's own match text to find a restricting creature type (Ajani's
      // "Cats", Wilhelt's "Zombie") but always skips function matchers —
      // converting this to a function to add the exclusions would silently
      // make every aristocrats death-trigger unqualifiable again.
      //   - Flame-Blessed Bolt: "If that creature or planeswalker would die
      //     this turn, exile it instead." A replacement effect — nothing
      //     actually dies, so it is not a death payoff. Excluded via a
      //     lookbehind: "would " immediately before the death word.
      //   - Markov Enforcer: "Whenever a creature dealt damage by this
      //     creature this turn dies, create a Blood token." Only ever the
      //     *opponent's* creature this card just fought — combat/removal
      //     value, not your own board dying. Excluded via a lookahead
      //     repeated across the gap so "dealt damage by" can't appear
      //     anywhere between the trigger word and the death word.
      rewards: [
        ...DEATH_TRIGGERS,
        // Giving the team persist or undying makes every sacrifice come back
        // once, so it pays off deaths as surely as a death trigger does —
        // Isilu's "Each other nontoken creature you control has persist" is
        // what the owner's "And Yet I Persist" deck is built around (owner
        // decision, 2026-12-05). Only grants to several creatures: a self-grant
        // (Wingrattle Scarecrow, Endling) or one target (Rhys, Undying Evil)
        // saves one creature once. A function on purpose, so findQualifier
        // skips it — Mikaeus, the Unhallowed's "non-Human creatures" would
        // otherwise qualify as a *Human* payoff, the opposite of his text.
        (f: CardFacts) => clauses(f.text).some((clause) => MASS_PERSIST_GRANT.test(clause)),
      ],
      produces: [
        /create[^.;]*\bcreature token/i,
        // "Create a token that's a copy of ..." never says "creature token".
        /create a token that'?s a copy of/i,
        // Decayed and Evoke/Blitz creatures are guaranteed to sacrifice
        // themselves — fodder, the same shape as a fetch land feeding Lands
        // Matter. "For Mirrodin!"'s own token-creation text is
        // reminder-only.
        /\bdecayed\b/i,
        /\bevoke\b/i,
        /\bblitz\b/i,
        /\bfor mirrodin!/i,
      ],
      // Same "would die" replacement-effect exclusion as rewards above,
      // kept consistent even though no motivating card combined it with
      // amplification.
      amplifies: [/(?<!would )\b(?:dies?|dying)\b[^.]*triggers? an additional time/i],
    },
  },
  {
    key: 'goWide',
    label: 'Go-Wide Combat',
    description:
      'Winning through a board full of creatures rather than a combo — mass pumps, evasion granted to the ' +
      'team, and payoffs that scale with how many creatures you control.',
    weight: 18,
    // "Sliver creatures you control get +1/+1" is a Sliver lord, not evidence
    // of a generic go-wide plan — qualifying it means it cites and suggests
    // Slivers instead of forming a phantom unqualified theme.
    qualifiable: 'creatureType',
    roles: {
      produces: [
        /create[^.;]*\bcreature token/i,
        // "Create a token that's a copy of ..." never says "creature token".
        /create a token that'?s a copy of/i,
        // Amass and Myriad's own token-making text is reminder-only.
        /\bamass\b/i,
        /\bmyriad\b/i,
        /\bfor mirrodin!/i,
      ],
      rewards: [
        /where x is the number of creatures you control/i,
        /creatures you control (?:get|gain|have)/i,
        // Teysa Karlov buffs the tokens specifically, which is a go-wide
        // payoff even though it never says "creatures you control".
        /creature tokens you control (?:get|gain|have)/i,
        /whenever you attack/i,
        /whenever[^.;]*creatures? you control attacks?/i,
      ],
      amplifies: [
        /would create[^.]*tokens?[^.]*instead/i,
        /create twice (?:that many|as many) tokens/i,
      ],
    },
  },
  {
    key: 'voltron',
    label: 'Voltron',
    description:
      'Stacking Equipment and Auras onto one creature — often the commander — and winning through a single ' +
      'hard-to-answer threat.',
    weight: 20,
    roles: {
      is: [(f) => f.isEquipment || f.isAura],
      // "For Mirrodin!"'s own attach text is reminder-only.
      produces: [/\battach\b/i, /\benchant creature\b/i, /\bfor mirrodin!/i],
      consumes: [/\bequip \{/i],
      // Deliberately NOT "equipped creature gets/has/gains": that is every
      // Equipment describing its own effect, so it made each suit its own
      // payoff. A 20-card Equipment pile came back with "14 payoffs" and a
      // complete Voltron chain, when what it actually lacked was any reason
      // to be stacking Equipment at all. A payoff is a card that rewards you
      // for suiting up and is not itself the suit.
      rewards: [
        /whenever you (?:cast|play) an? (?:equipment|aura)/i,
        /whenever an? (?:equipment|aura)[^.;]*enters/i,
        /whenever[^.;]*becomes (?:attached|equipped|enchanted)/i,
        /for each (?:equipment|aura)/i,
        /equipped creatures you control/i,
        /enchanted creatures you control/i,
        /if it was (?:enchanted|equipped)/i,
      ],
      // Danitha (Aura/Equipment spells cost less), Puresteel Paladin (equip
      // {0}), Bruenor (free equip), and Bladehold War-Whip (other
      // Equipment's own equip cost) are real Voltron payoffs that fail every
      // `rewards` matcher, and correctly so — they don't reward suiting up,
      // they make it cheaper. That's `enables`.
      enables: [(f: CardFacts) => reducesCostOf(f.text, /\b(?:equip|equipment|aura)\b/i)],
    },
  },
  {
    key: 'landsMatter',
    label: 'Lands Matter',
    description:
      'Treating lands as a resource to be played, sacrificed, and recurred — extra land drops, landfall ' +
      'payoffs, and lands that put themselves into the graveyard.',
    weight: 20,
    roles: {
      // A fetch land sacrificing itself belongs here rather than in
      // Aristocrats: nothing about it triggers a creature-death ability, but
      // it genuinely feeds a deck that cares about lands hitting the bin.
      produces: [
        (f) => f.sacrificesItself && f.isLand,
        /\bsacrifice (?:a|an|another)\b[^.;]*\bland/i,
        /search your library for[^.;]*land[^.;]*(?:onto|into) the battlefield/i,
        /play an additional land/i,
        /put[^.;]*land[^.;]*from your (?:hand|graveyard)[^.;]*onto the battlefield/i,
      ],
      rewards: [
        /\blandfall\b/i,
        /whenever a land (?:you control )?enters/i,
        /for each land you control/i,
      ],
      consumes: [/\bsacrifice (?:a|an|another)\b[^.;]*\bland/i],
    },
    // Fetchlands sacrificing themselves are real evidence for a lands deck,
    // but must never constitute one alone — two lets a single fetchland pass
    // through without the deck having any actual landfall payoff.
    definingMinimum: 2,
  },
  {
    key: 'spellslinger',
    label: 'Spellslinger',
    description: 'Payoffs for chaining instants and sorceries rather than deploying creatures.',
    weight: 20,
    roles: {
      rewards: [
        /instant or sorcery spell/i,
        /whenever you cast an? (?:instant|sorcery)/i,
        /whenever you cast a noncreature spell/i,
        // "Whenever you cast your Nth [instant [or sorcery]] spell each
        // turn" — Kalamax, Double Vision, Arcane Bombardment ("first
        // instant [or sorcery] spell"), Alphinaud Leveilleur's Eukrasia
        // ("second spell", no instant/sorcery restriction at all).
        /cast your (?:first|second|third) (?:instant(?: or sorcery)? )?spell each turn/i,
        // Magecraft's own templating — Dragonsguard Elite, Storm-Kiln Artist,
        // Ral, Storm Conduit.
        /cast or copy an? instant or sorcery spell/i,
      ],
      // Demonstrate's own copy text ("you may copy it") is reminder-only.
      amplifies: [
        /copy (?:it\.|that spell|the (?:target|next) instant or sorcery)/i,
        /\bdemonstrate\b/i,
      ],
      // Cost reduction turns the engine on faster; it doesn't reward you for
      // having engaged with it. Alisaie Leveilleur's Dualcast ("the second
      // spell you cast each turn costs {2} less") and any "instant and
      // sorcery spells you cast cost {N} less" effect are both this shape.
      enables: [(f: CardFacts) => reducesCostOf(f.text, /\b(?:instant|sorcery|spell)s?\b/i)],
    },
  },
  {
    key: 'copyEffects',
    label: 'Copy Effects',
    description:
      'Copying spells, abilities, and permanents for extra value out of a single card — token ' +
      'copies, clones, and effects that copy a spell or ability as it resolves.',
    weight: 20,
    // Kalamax copies instants only; suggesting sorceries for him is wrong.
    qualifiable: 'cardType',
    roles: {
      rewards: [
        // Copying a spell — Kalamax's own trigger ("copy that spell"), and
        // the common activated-ability copy template ("Copy target ...
        // spell") shared by League Guildmage, Lithoform Engine, Geistblast.
        /\bcopy that (?:spell|ability)\b/i,
        /\bcopy target[^.;]*spell\b/i,
        // Copying an activated or triggered ability — Kirol, Lithoform
        // Engine, Abstruse Archaic, Agrus Kos, Eternal Soldier ("copy that
        // ability", above).
        /\bcopy target[^.;]*(?:activated|triggered) ability\b/i,
        // Copying a permanent, via a token (Rite of Replication,
        // Necroduality) or a clone/shapeshift effect — Sculpting Steel
        // ("enter as a copy of"), Mirrorweave ("becomes a copy of": no "as",
        // unlike "enter").
        /\btoken that'?s a copy of\b/i,
        /\benters? as a copy of\b/i,
        /\bbecomes? a copy of\b/i,
      ],
    },
  },
  {
    key: 'freeSpells',
    label: 'Free Spells',
    description:
      'Casting spells for less than their printed cost, or for free — Cascade, Suspend, cards with ' +
      'an alternative cost of their own, and effects that grant a free cast to something else.',
    weight: 20,
    // No separate payoff role: granting a free/reduced cast is the identity
    // itself, the same shape as selfMill/opponentMill.
    definingRole: 'produces',
    roles: {
      produces: [
        (f: CardFacts) => f.alternativeCost,
        (f: CardFacts) => FREE_CAST_KEYWORDS.some((keyword) => f.keywords.includes(keyword)),
        // Broader than alternativeCost's own self-referential pattern —
        // this also catches a card granting a free cast to *something
        // else* (Rashmi, Gandalf, Mindclaw Shaman, Discover, Impulsivity).
        /\bwithout paying its mana cost\b/i,
      ],
    },
  },
  {
    key: 'artifacts',
    label: 'Artifacts',
    description:
      'Building around artifacts as a category — the Vehicle, Food, Clue, and Treasure subtypes ' +
      'specifically — token production, payoffs that scale with artifact count, and effects that ' +
      'multiply the tokens themselves.',
    weight: 20,
    qualifiable: 'permanentSubtype',
    roles: {
      is: [
        (f: CardFacts) => f.permanentSubtypes.some((s) => ARTIFACT_ARCHETYPE_SUBTYPES.includes(s)),
      ],
      produces: [
        /create[^.;]*(?:clue|food|treasure) tokens?/i,
        // Investigate's own "create a Clue token" is reminder-only.
        /\binvestigate\b/i,
      ],
      rewards: [
        /\bfor each artifact you control\b/i,
        /number of artifacts (?:you|your opponents) control/i,
        /\bother artifact creatures you control\b/i,
        // "Sacrifice a Food/Clue/Treasure: <effect>" — the effect is the
        // payoff for having made one, not itself production.
        /\bsacrifice an? (?:food|clue|treasure)\b/i,
        /vehicles? you control (?:get|gain|have|gets|gains)\b/i,
        /whenever[^.;]*vehicles?[^.;]*(?:attacks?|enters?|becomes? crewed)/i,
      ],
      // Academy Manufactor (all three at once, so unqualified) and Xorn
      // (Treasure-specific) both replace token creation with more of it,
      // rather than rewarding you for having made one.
      amplifies: [
        /instead create one of each\b/i,
        /instead create[^.;]*additional[^.;]*tokens?\b/i,
      ],
    },
  },
  {
    key: 'gameState',
    label: 'Game State',
    description:
      'Persistent shared state that many cards read and write, regardless of who controls them — ' +
      'the Ring, the monarch, the initiative, Max speed, and day/night.',
    weight: 20,
    qualifiable: 'gameState',
    roles: {
      produces: [
        /\bthe ring tempts you\b/i,
        /\byou become the monarch\b/i,
        /\byou take the initiative\b/i,
        (f: CardFacts) => f.gameStates.includes('maxSpeed') || f.gameStates.includes('dayNight'),
      ],
      rewards: [
        /\bring-bearer\b/i,
        /\bif you('re| are) the monarch\b/i,
        /\b(?:has|have|'ve) the initiative\b/i,
        /\bmax speed\s*—/i,
        /\bit'?s (?:neither day nor night|day|night)\b/i,
        /\bday becomes night\b|\bnight becomes day\b/i,
      ],
    },
  },
  {
    key: 'lifegain',
    label: 'Lifegain',
    description:
      'Gaining life on purpose, and the payoffs that turn a life-gain event into more than padding — ' +
      'triggers off gaining life, thresholds on how much was gained this turn, and doublers. Granting ' +
      "lifelink (not merely having it structurally) is production here — the format's dominant way to " +
      "gain life passively, and this archetype's own keyword shadow (docs/archetypes.md).",
    weight: 20,
    roles: {
      produces: [
        // A creature's own printed Lifelink is production, not merely a
        // structural property — every attack is a gain-life event.
        (f: CardFacts) => f.keywords.includes('Lifelink'),
        /\byou (?:may )?gain (?:\d+|x) life\b/i,
        /\byou (?:may )?gain life equal to\b/i,
        // Granting lifelink to something else (equipment, auras, tokens,
        // animation) — never a bare "creature ... with lifelink" selection,
        // which cares about lifelink rather than granting it.
        /\b(?:has|have|gains?|gets?|grants?|creates?|becomes?)\b[^.\n]*\blifelink\b/i,
      ],
      rewards: [
        /\bwhenever you gain life\b/i,
        // "if/unless you('ve) gained ... life" covers both the exact-threshold
        // template (Book of Exalted Deeds, Valkyrie Harbinger: "gained 3 or
        // more life") and the bare-conditional one (Bre of Clan Stoutarm,
        // Crested Sunmare: "gained life this turn").
        /\b(?:if|unless) (?:you(?:'ve| have)?|your team) gained[^.\n]*\blife\b/i,
        // X-scaling payoffs that never say "if" at all (Accomplished
        // Alchemist, Willowdusk, Betor, Ancestor's Voice).
        /\bthe amount of life (?:you|your team)(?:'ve)? gained\b/i,
      ],
      amplifies: [
        // "you" only — an opponent's or "a player"'s life gain being
        // punished (Tainted Remedy, Sulfuric Vortex, Rain of Gore) is hate,
        // not an amplifier for this deck's own plan.
        /\bif you would gain life\b/i,
      ],
    },
  },
  {
    key: 'drain',
    label: 'Drain',
    description:
      'Life loss as a trigger, not damage — direct effects that make an opponent lose life (often ' +
      "alongside you gaining it), and the payoffs that read an opponent's life loss for more value. " +
      'Sanguine Bond and Vito, Thorn of the Dusk Rose are the bridge cards to Lifegain: they read a ' +
      "gain-life event and turn it straight into an opponent's loss.",
    weight: 20,
    // No separate payoff role, the same shape as freeSpells: causing the
    // life loss *is* the identity here, not a means to some other reward.
    definingRole: 'produces',
    roles: {
      produces: [
        // Covers the direct devotion/X-drain template (Gray Merchant of
        // Asphodel, Exsanguinate, Debt to the Deathless), aristocrats-style
        // death triggers (Zulaport Cutthroat, Blood Artist), and Sanguine
        // Bond/Vito's own "whenever you gain life, opponent loses that
        // much" — their trigger reads a *different* resource (lifegain),
        // so the life loss they cause is still this archetype's own
        // production, not a reward for something drain itself produced.
        // Excludes any clause DRAIN_TRIGGER_READS_LOSS already claims — a
        // card whose trigger IS "an opponent loses life" doesn't cause the
        // loss, it reads someone else's (Exquisite Blood).
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\b(?:opponent|player|controller)s?\b[^.\n]*\bloses?\b[^.\n]*\blife\b/i.test(c) &&
              !DRAIN_TRIGGER_READS_LOSS.test(c),
          ),
      ],
      rewards: [
        // Reads an opponent's life loss — this archetype's own resource —
        // as the trigger for a *different* payoff (Exquisite Blood,
        // Bloodthirsty Conqueror: life; Mindcrank: mill). Deliberately
        // excludes "whenever you lose life" self-referential triggers
        // (Vilis, Vampire Scrivener) — that's a life-as-a-resource theme
        // of its own, not this one.
        DRAIN_TRIGGER_READS_LOSS,
      ],
    },
  },
  {
    key: 'cyclingDiscard',
    label: 'Cycling / Discard',
    description:
      'Discarding cards on purpose as a resource — Cycling, "draw N then discard N" loot effects, and ' +
      'discard as an additional cost — plus the payoffs that trigger off cycling or discarding. A ' +
      "discarded card also fills the graveyard, but that overlap is Self-Mill's to make; this " +
      'archetype is about the card selection, not what lands in the yard.',
    weight: 20,
    // No separate payoff role, the same shape as freeSpells/drain: choosing
    // to discard for value *is* the identity here.
    definingRole: 'produces',
    roles: {
      produces: [
        // The keyword itself IS "discard this card for value" — Curator of
        // Mysteries, Tectonic Reformation, Hieroglyphic Illumination,
        // Yidaro, Marauding Mako.
        (f: CardFacts) => f.keywords.includes('Cycling'),
        // "Draw N, then discard N" loot templates (Faithless Looting,
        // Sorcerer Class), discard-as-additional-cost (Thrill of
        // Possibility, Cathartic Reunion, Demand Answers), activated
        // discard-to-draw (Glint-Horn Buccaneer), and "each player
        // discards their hand" (Windfall) — all a card choosing to
        // discard for its own benefit, not an opponent forced to.
        // Excludes any clause CYCLING_DISCARD_TRIGGER_READS_DISCARD
        // already claims — a card whose trigger IS discarding doesn't
        // itself cause a discard, it reads one already happening
        // (Ivora, Rielle).
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\bdiscards? (?:a|an|\d+|x|that many|two|three|your|their) (?:cards?|hand)\b/i.test(
                c,
              ) &&
              !CYCLING_DISCARD_TRIGGER_READS_DISCARD.test(c) &&
              !/(?:opponent|target player|defending player)s? discards?/i.test(c),
          ),
      ],
      rewards: [
        // Reads cycling/discarding — this archetype's own resource — as
        // the trigger for a payoff (Curator's scry, Drake Haven's token,
        // Ivora's counter, Rielle's card draw, Marauding Mako's counters,
        // Glint-Horn's damage).
        CYCLING_DISCARD_TRIGGER_READS_DISCARD,
      ],
    },
  },
  {
    key: 'temporaryEffects',
    label: 'Temporary Effects',
    description:
      'Delayed-cost effects — reanimating, blinking, or copying something with a built-in ' +
      '"sacrifice/exile/return it at the beginning of the next end step" cleanup — and the enablers ' +
      'that end the turn early to erase that cleanup before it ever fires, turning a loan into a ' +
      'keeper. Obeka herself is one of the enablers, not a payoff for the produces side — nothing in ' +
      'her text says "temporary," she just makes other cards\' temporary effects never end.',
    weight: 20,
    // The identity here is the erasers, not the (much more common, often
    // incidental) delayed-cost cards themselves — "three cards... are the
    // deck" per docs/archetypes.md's own framing of why `enables` exists.
    definingRole: 'enables',
    roles: {
      produces: [
        // Temporary reanimation (Sneak Attack, Puppeteer Clique, Gruesome
        // Encore), temporary token copies (Feldon of the Third Path,
        // Twinflame), and temporary blinks (Hide on the Ceiling) all share
        // this one cleanup template regardless of what they're temporarily
        // doing.
        /\bat the beginning of (?:your |the )?next end step\b/i,
        // A card that itself has Unearth/Encore/Dash/Blitz/Mobilize/Warp —
        // see TEMPORARY_EFFECT_KEYWORDS's own doc comment for why this
        // can't be the bare-text pattern above.
        (f: CardFacts) => TEMPORARY_EFFECT_KEYWORDS.some((k) => f.keywords.includes(k)),
        // A card that grants one of those keywords to others (Grixis,
        // Mishra, Tamer of Mak Fawa, Sedris, the Traitor King).
        /\b(?:has|have|gains?|gets?|grants?)\b[^.\n]*\b(?:unearth|encore|dash|blitz|mobilize|warp)\b/i,
      ],
      enables: [
        // Obeka, Sundial of the Infinite, Glorious End, Time Stop,
        // Discontinuity — CR's own "end the turn" rules action, distinct
        // from "until end of turn" (an unrelated duration, not this
        // ability). Ending the turn early jumps straight past the rest of
        // the turn to cleanup, so a delayed "at the beginning of the next
        // end step" trigger — this archetype's own produces side — never
        // gets the end step it was waiting for and simply never fires.
        // Sneak Attack's creature never gets sacrificed; it stays. A loan
        // with no due date.
        /\bend the turn\b/i,
      ],
    },
  },
  {
    key: 'recursion',
    label: 'Recursion',
    description:
      'The same body coming back from the graveyard, again and again — Persist/Undying, "you may ' +
      'cast this card from your graveyard" engines, and self-triggering "return this card to the ' +
      'battlefield" effects — distinct from Reanimator\'s one-shot cheat of something big into play. ' +
      "Also covers the loop's own enabler: a card that puts a +1/+1 counter on an entering creature " +
      'cancels the -1/-1 counter Persist leaves behind (CR 704.5q), letting the loop repeat instead ' +
      'of ending after one return.',
    weight: 20,
    // No separate payoff role, the same shape as drain/cyclingDiscard/
    // freeSpells — the body returning IS the identity.
    definingRole: 'produces',
    roles: {
      produces: [
        // A creature that itself has Persist or Undying.
        (f: CardFacts) => f.keywords.includes('Persist') || f.keywords.includes('Undying'),
        // A card that grants Persist/Undying to others (Isilu, Carrier of
        // Twilight: "Each other nontoken creature you control has
        // persist"; Mikaeus, the Unhallowed: "have undying").
        /\bhas (?:persist|undying)\b|\bhave (?:persist|undying)\b/i,
        // Gravecrawler's own repeatable-engine template — distinct from
        // Flashback/Escape's "cast from your graveyard ... then exile it",
        // which is a one-shot use of the card, not a repeatable loop.
        // Both live entirely inside their own reminder text and would
        // otherwise be indistinguishable after stripReminderText removes
        // the "then exile it" clause that's the only textual difference —
        // checked against the full card pool: this exact phrase never
        // appears on a real Flashback/Escape/Unearth card once reminder
        // text is stripped, only on genuine repeatable engines.
        /\byou may cast this card from your graveyard\b/i,
        // Prized Amalgam's own repeatable self-return template — same
        // reminder-text-survival reasoning excludes Unearth (which pairs
        // this exact phrase with an exile clause, also reminder-only).
        /\breturn this card from your graveyard to the battlefield\b/i,
      ],
      amplifies: [
        // The Persist/Undying loop enabler: a creature entering triggers a
        // +1/+1 counter onto the entering creature itself (Cathars'
        // Crusade: "on each creature you control") or another target
        // named by the trigger ("on that creature") — never a card that
        // only buffs itself ("on this creature"/a card's own name), which
        // doesn't touch the counter a *different* Persist creature just
        // returned with.
        /\bwhenever (?:a |another )?creature[^.\n]*enters\b[^.\n]*\+1\/\+1 counters? on (?:that creature|each creature you control)\b/i,
      ],
    },
  },
  {
    key: 'tapForValue',
    label: 'Tap for Value',
    description:
      "Tapping and untapping your own permanents as a resource, rather than a single card's own " +
      '{T} ability — a card that taps a *different* permanent you control as a cost (a "mana ' +
      'producer that taps"), and one that untaps your permanents for you. Combo ingredients, ' +
      'classified rather than detected — the engine flags the parts, not the loop (Commander ' +
      'Spellbook already answers "what does my list combo into").',
    weight: 20,
    // No separate payoff role, the same shape as drain/cyclingDiscard/
    // recursion — the tap or untap itself is the identity.
    definingRole: 'produces',
    // An untapper reaches only what its text lets it untap — Manifold Key
    // untaps artifacts, Thousand-Year Elixir creatures — and that is what it
    // synergizes with (owner review, 2026-12-01). "Permanent" names no type,
    // so Ioreth and Pestermite stay unqualified and support anything.
    qualifiable: 'cardType',
    roles: {
      produces: [
        // Tapping a *different* permanent you control as a cost for
        // something else — mana (Springleaf Drum, Holdout Settlement,
        // Survivors' Encampment, Gene Pollinator, Relic of Legends), or
        // any other value (Honor-Worn Shaku's own untap). This is what
        // turns Kalamax on at instant speed without attacking — the
        // motivating cards for this archetype and for `enables`' own
        // existence (docs/archetypes.md).
        /\btap an untapped (?:creature|permanent|legendary creature|legendary permanent) you control\b/i,
        ...UNTAPPERS,
      ],
      // The same untappers again: an untap "allows something ELSE that
      // provides value to do it again" (owner review, 2026-12-01), which is
      // what `amplifies` means. Listing them here is also what lets
      // findQualifier read the type an untapper reaches, since it never
      // scans `produces` (see its own comment on Gothmog).
      amplifies: UNTAPPERS,
    },
  },
  {
    key: 'cardDraw',
    label: 'Card Draw',
    description:
      'Repeatable card-advantage engines — not one big draw spell, but a card that keeps drawing you ' +
      'extra cards over time — plus the payoffs that trigger off any draw and the rare effects that ' +
      'double every draw outright.',
    weight: 20,
    // No separate payoff role required to register at all, the same shape as
    // drain/cyclingDiscard/tapForValue: a deck built entirely around draw
    // engines (Rhystic Study, Mystic Remora, Archmage Emeritus) is already a
    // Card Draw deck with zero Chasm-Skulker-style payoffs.
    definingRole: 'produces',
    roles: {
      produces: [
        // Two shapes, split on a real grammatical distinction. The bare
        // imperative/infinitive "draw" (no -s) always benefits the
        // controller — standard MTG templating leaves the subject implicit
        // for an effect that's yours (Rhystic Study's "you may draw a
        // card", Behold the Multiverse's imperative "draw two cards",
        // Nezahal's "whenever an opponent casts a noncreature spell, draw a
        // card" — the *trigger* names an opponent, the effect doesn't).
        // Third-person "draws" (WITH the -s) grammatically needs an
        // explicit subject, and that subject decides who benefits: "each
        // player draws a card" (Scrawling Crawler) includes you, but "that
        // player... draws a card" (Vendilion Clique, replacing a card it
        // just made you discard) or "each opponent draws a card" (Mathas,
        // a downside its own bounty hands opponents) never do — caught
        // once, checking the full pool rather than assumed, after an
        // ungated `draws?` pattern rescued 124 previously zero-signal
        // commanders and both of those false positives were in the sample.
        // Excludes any clause CARD_DRAW_TRIGGER_READS_DRAW already claims —
        // a card whose trigger IS you drawing doesn't cause the draw, it
        // reads one already happening (Chasm Skulker) — and any clause
        // CARD_DRAW_REPLACEMENT already claims — a replacement effect never
        // causes a draw either, it redirects or doubles one already
        // happening (Teferi's Ageless Insight, Eruth, Urabrask).
        causesYouToDraw,
      ],
      rewards: [
        // Reads you drawing a card — this archetype's own resource — as the
        // trigger for a *different* payoff (Chasm Skulker's counter,
        // Psychosis Crawler's drain, Toothy's counter, Ominous Seas'
        // foreshadow counter, Homunculus Horde's token copy).
        CARD_DRAW_TRIGGER_READS_DRAW,
      ],
      amplifies: [
        // Teferi's Ageless Insight, Thought Reflection, Alhammarret's
        // Archive — the last one is also lifegain's own amplifier (it
        // doubles both), one card correctly earning both signals.
        CARD_DRAW_REPLACEMENT_AMPLIFIES,
      ],
    },
  },
  {
    key: 'burn',
    label: 'Burn',
    description:
      "Damage dealt directly rather than through combat — a fixed or variable amount, or a creature's " +
      "power converted straight into damage (Fling, Soul's Fire) — plus the rare effect that doubles " +
      'or increases every instance of it outright.',
    weight: 20,
    // No separate payoff role required to register at all, the same shape as
    // drain/cyclingDiscard: dealing the damage *is* the identity here, not a
    // means to some other reward. kalamax.txt's own confirmed axes name this
    // plan explicitly ("Copy, burn, power-into-damage, go-wide").
    definingRole: 'produces',
    roles: {
      produces: [
        (f: CardFacts) =>
          clauses(f.text).some((c) => {
            // A doubler clause (Torbran, Furnace of Rath) never produces
            // damage of its own — it modifies an amount some *other* source
            // is already dealing, which is what makes it amplifies-only.
            // Checked first because its own "it deals that much damage
            // plus 2" wording would otherwise satisfy the "that much
            // damage" branch below.
            if (BURN_DAMAGE_DOUBLER.test(c)) return false;
            // Requires a quantifier right after "deals" — a fixed number
            // (Guttersnipe's "deals 2 damage"), X (Comet Storm), "that much
            // damage" (Donna Noble, Justice: a genuine new instance of
            // damage to a new target, sized off an unrelated damage event —
            // distinct from a doubler's redirect, already excluded above),
            // or "damage equal to" (Fling, Soul's Fire, Chandra's Ignition's
            // power-into-damage template) — so a bare "deals damage" trigger
            // with no amount of its own (a *read* of damage, not a cause of
            // it) never matches.
            if (!/\bdeals? (?:\d+ damage|x damage|that much damage|damage equal to)\b/i.test(c)) {
              return false;
            }
            // "Not through combat" is this archetype's own boundary —
            // combat-damage triggers are voltron/aggro's territory, not
            // this one's, even when they go on to deal more damage besides.
            if (/\bcombat damage\b/i.test(c)) return false;
            // A clause whose only target is the controller (a pain land)
            // isn't a damage plan; one that also names a real target in the
            // same breath (Char) still is.
            if (BURN_SELF_ONLY_DAMAGE.test(c) && !/\b(?:target|opponent)\b/i.test(c)) {
              return false;
            }
            return true;
          }),
      ],
      amplifies: [
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) => BURN_DAMAGE_DOUBLER.test(c) && !BURN_DAMAGE_DOUBLER_SELF_ONLY.test(c),
          ),
      ],
    },
  },
  {
    key: 'bigMana',
    label: 'Big Mana',
    description:
      'Ramping toward an X spell or another huge-cost payoff — mana sources that produce a lot at ' +
      'once, not land count for its own sake (see Lands Matter for that plan).',
    weight: 18,
    // No separate payoff role required to register at all, the same shape as
    // freeSpells: producing a lot of mana at once *is* the identity here.
    // trazyn.txt's own confirmed axes name this plan directly ("big mana
    // into X", with a real X spell, Exsanguinate, sitting in the list).
    definingRole: 'produces',
    roles: {
      produces: [
        // Three or more mana symbols back to back — Basalt Monolith and
        // Thran Dynamo's "Add {C}{C}{C}", Dark Ritual's burst "Add
        // {B}{B}{B}". Deliberately excludes Sol Ring/Arcane Signet/Mind
        // Stone-shaped one- or two-mana rocks: those are format-wide
        // staples present in nearly every deck, not evidence of a big-mana
        // plan specifically.
        /\badd (?:\{[wubrgc]\}){3,}/i,
        // The word-count shape for the same thing — Gilded Lotus and
        // Sceptre of Eternal Glory's "Add three mana of any one color".
        /\badd (?:x|three|four|five|six|seven|eight|nine|ten) mana\b/i,
      ],
    },
  },
  {
    key: 'graveyardToolbox',
    label: 'Graveyard Toolbox',
    description:
      'Flexible retrieval from the graveyard as a resource — cards or abilities pulled back for reuse ' +
      '— rather than one big reanimation target (see Reanimator for that plan).',
    weight: 18,
    // No separate payoff role, the same shape as bigMana: retrieving the
    // card *is* the identity. Same source deck as bigMana (trazyn.txt),
    // a distinct half of its own confirmed axes ("graveyard toolbox, big
    // mana into X").
    definingRole: 'produces',
    roles: {
      produces: [
        // Back to your hand, not the battlefield — Reanimator's own
        // "return ... to the battlefield" pattern is deliberately a
        // different regex, so a card can't satisfy both by accident.
        // Codex Shredder ("Return target card from your graveyard to your
        // hand"), Takenuma, Abandoned Mire's Channel ability (restricted
        // to creature/planeswalker, still flexible rather than one fixed
        // target). Excludes "return this card" — Squee, Goblin Nabob and
        // Adéwalé, Breaker of Chains only ever retrieve themselves, which
        // is repeatable self-recursion, not the flexible, many-different-
        // cards resource this archetype means — found checking the full
        // card pool, not just the grounding deck.
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\breturn[^.;]*card[^.;]*from your graveyard to your hand\b/i.test(c) &&
              !/\breturn this card\b/i.test(c),
          ),
        // Reading a whole graveyard's worth of activated abilities without
        // moving anything — Trazyn's own commander ability, and the same
        // template Mirran Safehouse uses for lands. This is the deck's own
        // centerpiece expression of the archetype, not an edge case.
        /\bhas (?:all )?activated abilities of all [a-z]+ cards? in (?:your|all) graveyards?\b/i,
      ],
    },
  },
  {
    key: 'powerMatters',
    label: 'Power Matters',
    description:
      'Payoffs that scale with how big a creature is, not how many there are — a threshold gate on ' +
      "power, or reading a creature's own power as a resource (see Go-Wide Combat for the count plan).",
    weight: 20,
    // radagast.txt's own corpus note names four cards by hand: Ghalta,
    // Goreclaw, Outcaster Trailblazer, Return of the Wildspeaker.
    roles: {
      // Cost reduction scaled by power turns the engine on rather than
      // rewarding you for having already engaged with it — the same split
      // spellslinger's own cost-reduction clause draws.
      enables: [
        // Ghalta, Primal Hunger: "This spell costs {X} less to cast, where
        // X is the total power of creatures you control."
        /\bcosts? [^.;]*less to cast[^.;]*\btotal power\b/i,
        // Goreclaw, Terror of Qal Sisma's first ability: "Creature spells
        // you cast with power 4 or greater cost {2} less to cast."
        /\bwith power \d+ or greater cost\b[^.;]*less to cast\b/i,
      ],
      rewards: [
        // Goreclaw's second ability ("each creature you control with power
        // 4 or greater gets +1/+1 and gains trample") and Outcaster
        // Trailblazer ("another creature you control with power 4 or
        // greater enters, draw a card") share this exact phrase. Excludes
        // "can't be blocked by creatures with power N or greater" — Delney,
        // Streetwise Lookout and April O'Neil, Kunoichi Trainee both use
        // the identical phrase to describe a threat to *opponents'*
        // blockers, not a payoff for the controller's own big creatures —
        // found checking the full card pool, not just the grounding deck.
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\bwith power \d+ or greater\b/i.test(c) &&
              !/\bblocked by creatures? with power \d+ or greater\b/i.test(c),
          ),
        // Return of the Wildspeaker: "Draw cards equal to the greatest
        // power among non-Human creatures you control."
        /\b(?:greatest|highest) power\b/i,
        // Mosswort Bridge: "you may play the exiled card without paying
        // its mana cost if creatures you control have total power 10 or
        // greater."
        /\btotal power \d+ or greater\b/i,
      ],
    },
  },
  {
    key: 'creatureVariety',
    label: 'Creature Variety',
    description:
      'Creatures of many different types, for a payoff that only hits a creature sharing no type ' +
      'with ones you already control — the opposite of Kindred, where every new type is a miss.',
    weight: 18,
    // Only the payoff is detected from text. The resource is simply the
    // list's creatures, measured per request by how many different types
    // they bring (synergy.ts's typeDisjointCreatures) — storing a row for
    // every creature in the game would say nothing a type line doesn't.
    // Vetted: radagast.txt; the owner's own reading of Radagast's text,
    // 2026-12-05. Only Radagast and Volo, Guide to Monsters carry it in the
    // legal pool — Rivals' Duel and Winnowing name shared types as a
    // removal condition, not a payoff.
    roles: {
      rewards: [/\b(?:doesn't|don't) share a creature type with a creature you control\b/i],
    },
  },
  {
    key: 'deathLoop',
    label: 'Death Loop',
    description:
      'Sacrifice a creature that comes back — persist or undying — and break the counter that stops ' +
      'it returning twice, so every lap pays a death or enters trigger again.',
    weight: 20,
    definingRole: 'enables',
    roles: {
      enables: [repeatsDeaths],
      amplifies: DEATH_LOOP_BREAKERS,
      rewards: [...DEATH_TRIGGERS, ENTERS_TRIGGER],
      consumes: [FREE_SACRIFICE_OUTLET],
    },
  },
  {
    key: 'copyLoop',
    label: 'Copy Chain',
    description:
      'Copy spells copying copy spells — "a copy of a copy" — with something that makes each copy ' +
      "produce more than it costs, so a copy trigger like Kalamax's fires without limit.",
    weight: 20,
    definingRole: 'enables',
    roles: {
      enables: [COPIES_TARGET_SPELL],
      amplifies: [
        ...EXTRA_COPIES,
        // Buyback puts the copier back in hand to cast again; Storm-Kiln
        // Artist's Treasure per copy pays for it.
        (f: CardFacts) => f.keywords.includes('Buyback') && COPIES_TARGET_SPELL.test(f.text),
        /\bwhenever you (?:cast or )?copy[^.;]*\b(?:add|treasure)\b/i,
      ],
      rewards: [COPY_TRIGGER],
      consumes: [POWER_TO_PLAYER_DAMAGE],
    },
  },
  {
    key: 'manaLoop',
    label: 'Untap Mana Engine',
    description:
      'Untapping a mana rock for less than it makes — Basalt Monolith with a cheaper untap — for as ' +
      'much mana as you like, spent on an X spell or a mana sink.',
    weight: 20,
    definingRole: 'enables',
    roles: {
      enables: [...UNTAPS_ROCK, HOSTS_ARTIFACT_ABILITIES],
      amplifies: [tapsForTwoOrMore],
      consumes: MANA_SINKS,
    },
  },
  {
    key: 'pillowfort',
    label: 'Pillowfort',
    description:
      'Taxing or deterring attacks aimed at you — the classic "creatures can\'t attack you unless ' +
      'their controller pays" shape, and the outright "creatures can\'t attack you" it sometimes ' +
      'narrows down to.',
    weight: 18,
    // No separate payoff role, the same shape as bigMana/graveyardToolbox:
    // deterring the attack *is* the identity. yshtola.txt's own confirmed
    // axes name this plan directly, and the deck plays Ghostly Prison and
    // Propaganda outright.
    definingRole: 'produces',
    roles: {
      produces: [
        // Ghostly Prison, Propaganda ("Creatures can't attack you unless
        // their controller pays {2} for each creature they control that's
        // attacking you") and Norn's Annex ("...or planeswalkers you
        // control unless their controller pays {W/P}..."). Excludes the
        // Vow-cycle/Assault Suit shape ("Enchanted/Equipped creature ...
        // can't attack you") — those neutralize one specific creature,
        // usually stolen with a Threaten effect, not a board-wide
        // deterrent; a deck running any one of that common cycle isn't
        // thereby a pillowfort deck. Found checking the full card pool,
        // not just the grounding deck.
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\bcan'?t attack you\b/i.test(c) &&
              !/\b(?:enchanted|equipped) creature\b[^.;]*\bcan'?t attack you\b/i.test(c),
          ),
      ],
    },
  },
  {
    // Inferred, not Vetted — see docs/archetypes.md's "Grounding: vetted vs
    // inferred" section. No deck in the twenty-deck corpus is confirmed to
    // build around this, confirmed by directly searching every fixture for
    // "devotion" rather than assumed absent. Built from CR 700.6 alone —
    // a precise, well-defined mechanic, which is what makes it safe to
    // build ahead of a real example — and checked against the full legal
    // card pool rather than a grounding deck's own cards.
    key: 'monoColorDevotion',
    label: 'Mono-Color Devotion',
    description:
      'Payoffs that read your devotion to a single color (CR 700.6: the number of mana symbols of ' +
      'that color among the mana costs of permanents you control) — token counts, damage, life ' +
      "gain, or a God's own threshold for being a creature at all, all scaled by one color's pip " +
      'count.',
    weight: 18,
    qualifiable: 'color',
    roles: {
      rewards: [
        // "Your devotion to black" (Gray Merchant of Asphodel, Erebos,
        // God of the Dead), always this exact phrase — CR 700.6 is
        // reprinted as reminder text on every card that uses it, so the
        // mechanic never hides behind different wording the way some
        // others do. Requires a single named color, not a color pair
        // ("devotion to blue and black" — Phenax, Keranos, Ephara, Iroas,
        // Karametra, Athreos, all real Theros gods) — a genuinely
        // different, dual-color payoff shape this archetype's own name
        // deliberately excludes.
        /\bdevotion to (?:white|blue|black|red|green)\b(?! and)/i,
      ],
    },
  },
  {
    // Vetted — shadow.txt's own corpus note names Knuckles the Echidna's
    // "thirty or more artifacts, you win the game" directly as an alternate
    // win condition. Phase C4's first archetype.
    key: 'alternateWin',
    label: 'Alternate Win Condition',
    description:
      'A genuine "you win the game" outcome from the card\'s own text, not merely a symmetric ' +
      'prevention effect ("can\'t lose"/"can\'t win") granted to something else.',
    weight: 20,
    // No separate payoff role — the win condition itself is the identity,
    // the same shape as freeSpells/drain: there is no separate "reward"
    // for a card that already just wins the game outright.
    definingRole: 'produces',
    roles: {
      // Reads the precomputed CardFacts.alternateWin fact (Phase B)
      // rather than re-deriving the pattern here — already verified
      // against The Book of Exalted Deeds, which only ever *grants* an
      // Angel a symmetric "can't lose/win" clause and correctly reads
      // false; see archetypes.md's "Behaviours verified as correct".
      produces: [(f: CardFacts) => f.alternateWin],
    },
  },
  {
    // Vetted — yshtola.txt's own confirmed axes name it directly
    // ("Drain, pillowfort, spellslinger, politics, MV-vs-cost"). Phase
    // C4's second archetype, and the one flagged as the fuzziest concept
    // in the catalog — kept crisp here by unifying three textually
    // different but real, well-defined social tools rather than reaching
    // for one broad "affects other players" scan, which would sweep in
    // board wipes and group draw spells that have nothing to do with
    // politics.
    key: 'politics',
    label: 'Politics',
    description:
      'Multiplayer social tools that direct threat elsewhere or make another player choose — ' +
      "goading a creature into someone else's combat, giving away a permanent, and symmetric " +
      'effects that force two players to interact.',
    weight: 18,
    // No separate payoff role — taking the political action *is* the
    // identity, the same shape as pillowfort/alternateWin.
    definingRole: 'produces',
    roles: {
      produces: [
        // Goad — a real Scryfall keyword (Eye of Nidhogg's own "is
        // goaded"), read directly off CardFacts.keywords rather than
        // re-deriving the text pattern.
        (f: CardFacts) => f.keywords.includes('Goad'),
        // Giving away a permanent as a political tool — Donate's own
        // "Target player gains control of target permanent you control",
        // Crown of Doom's self-referential "Target player other than this
        // artifact's owner gains control of it", Bazaar Trader, and
        // Domineering Will (handing an opponent's creature to a third
        // player and forcing it to block — a real EDH political staple
        // for exactly that reason). Scoped to "target player" specifically,
        // not "target opponent" — Humble Defector/Yes Man-style
        // self-sacrifice-for-value engines and Chaos Lord/Jinxed
        // Ring-style always-an-opponent effects are a different plan, not
        // a political choice among several players; checked against the
        // full card pool, which found exactly these four and no others.
        (f: CardFacts) =>
          clauses(f.text).some((c) => /\btarget player[^.;]*gains control of\b/i.test(c)),
        // The reveal-and-exchange shape Parker Luck and Keen Duelist share
        // verbatim: each of two players reveals a card and loses life
        // based on what the *other* one revealed. Deliberately narrow —
        // this exact phrase appears nowhere else in the legal card pool —
        // rather than a broad "each player"/"each opponent" scan.
        /\brevealed by the other player\b/i,
      ],
    },
  },
  {
    // Inferred, not Vetted — see docs/archetypes.md's "Grounding: vetted
    // vs inferred" section. No deck in the corpus is confirmed to build
    // around this. Real Storm-keyword cards do appear incidentally
    // (krenko.txt's Empty the Warrens and Haze of Rage; tenth-doctor-
    // rose-tyler.txt's All of History, All at Once), but neither deck's
    // own note claims Storm as an intentional plan — they're there for
    // other reasons. Phase C4's third and final archetype, built from CR
    // 702.39 (the Storm keyword itself) and the real, recurring
    // "spells you've cast this turn" payoff template, and checked against
    // the full legal card pool rather than a grounding deck's own cards.
    key: 'storm',
    label: 'Storm',
    description:
      'Casting many spells in a single turn as its own payoff — the Storm keyword itself, and ' +
      "effects that scale directly with the number of spells you've cast this turn.",
    weight: 18,
    // definingRole stays produces (the Storm keyword) rather than
    // rewards' own default: Storm is this archetype's namesake mechanic,
    // the same way freeSpells/drain/bigMana treat their own defining
    // action as identity. A deck with only spell-count payoffs and no
    // real Storm-keyword card won't surface this theme by name — the
    // same accepted scoping cardDraw's own engines-gate-the-theme design
    // already lives with.
    definingRole: 'produces',
    roles: {
      // Storm — a real Scryfall keyword (CR 702.39: copy this spell for
      // each spell cast before it this turn), read directly off
      // CardFacts.keywords rather than re-deriving the reminder text.
      produces: [(f: CardFacts) => f.keywords.includes('Storm')],
      // A payoff scaled directly by spell count this turn — Aetherflux
      // Reservoir's own "gain 1 life for each spell you've cast this
      // turn", Gnostro's "X is the number of spells you've cast this
      // turn", Volcanic Torrent's damage, Rionya's token count. Excludes
      // any clause mentioning "cost(s)" — Demilich and Urza's own cost
      // reduction scaled by the same count is a different mechanism
      // entirely (spellslinger's enables territory, not a storm payoff) —
      // and "can't" — Domri's flat "can't be countered" protection for
      // the turn doesn't scale by anything. Checked against the full card
      // pool: 19 real cards matched after both exclusions, all genuine
      // count-scaled payoffs, none of them cost reduction.
      rewards: [
        (f: CardFacts) =>
          clauses(f.text).some(
            (c) =>
              /\bspells? you'?ve cast this turn\b/i.test(c) &&
              !/\bcosts?\b/i.test(c) &&
              !/\bcan'?t\b/i.test(c),
          ),
      ],
    },
  },
  {
    key: 'counters',
    label: 'Counters',
    description:
      'Growing permanents with counters — +1/+1, -1/-1, time, stun, and other kinds — and the payoffs ' +
      'that read how many are out there. Counters are a family, not a keyword: qualified by the specific ' +
      'kind, the same way Kindred is qualified by creature type.',
    weight: 20,
    qualifiable: 'counterType',
    roles: {
      produces: [
        // Excludes Kalamax and Dragonsguard Elite: a card whose only +1/+1
        // clause targets itself is bookkeeping for another ability (a copy
        // trigger, Magecraft), not production for a Counters deck.
        (f) =>
          !f.growsItself &&
          /put (?:a|an|one|two|three|x|\d+)[^.;]*\+1\/\+1 counters?/i.test(f.text),
        // "Enters with N +1/+1 counters" never says "put" — Faithful
        // Watchdog, Wildwood Scourge, District Mascot, Giada.
        (f) => !f.growsItself && /enters with[^.;]*\+1\/\+1 counters?/i.test(f.text),
        /\b(?:adapt|evolve|bolster|outlast)\b/i,
        // Amass's own counter-placing text is reminder-only.
        /\bamass\b/i,
        // Distribute (Ajani, Mentor of Heroes). Proliferate cares about any
        // counter kind already present.
        /distribute[^.;]*\+1\/\+1 counters?/i,
        /\bproliferate\b/i,
        // Blight and Persist put -1/-1 counters; both only ever name the
        // counter inside reminder text, which is already stripped.
        (f) => MINUS_ONE_MINUS_ONE_PATTERN.test(f.text),
        // The Watcher in the Water enters with nine stun counters.
        /\bstun counters?\b/i,
      ],
      rewards: [
        /whenever[^.;]*\+1\/\+1 counter/i,
        /for each \+1\/\+1 counter/i,
        // The dominant payoff templating — Herald of Secret Streams, Ainok
        // Bond-Kin, Inspiring Call.
        /with (?:a |one or more )?\+1\/\+1 counters? on (?:it|them|this creature)/i,
        // The Ozolith never says "+1/+1" — it moves whatever counters are
        // already there.
        /\bcounters on (?:it|them|this (?:creature|permanent|card))\b/i,
      ],
      amplifies: [
        /would (?:put|distribute) one or more[^.]*counters[^.]*instead/i,
        // Hardened Scales' own passive-voice templating — the format's most
        // iconic counters amplifier used the active-voice-only version of
        // this regex and never matched it.
        /one or more[^.]*counters[^.]*would be (?:put|distributed)[^.]*instead/i,
        /twice that many[^.]*counters/i,
      ],
    },
  },
  {
    key: 'reanimator',
    label: 'Reanimator',
    description:
      'Cheating creatures out of the graveyard onto the battlefield for less than they would cost to cast.',
    weight: 22,
    // Sliver Gravemother cares specifically about Slivers being in the
    // graveyard, so it feeds Reanimator (Sliver) rather than generic
    // Reanimator, and non-Sliver creatures in your bin do not support it.
    qualifiable: 'creatureType',
    roles: {
      rewards: [
        // "Creature" widened to accept "permanent" — Sun Titan's own
        // wording ("return target permanent card with mana value 3 or
        // less") missed entirely on the old, creature-only wording. Also
        // widened past "your"/"a" graveyard to "an opponent's" — Gruesome
        // Encore, Puppeteer Clique.
        /return[^.;]*(?:creature|permanent)[^.;]*from (?:your|a|an opponent's) graveyard to the battlefield/i,
        /put[^.;]*(?:creature|permanent) card[^.;]*from (?:your|a|an opponent's) graveyard onto the battlefield/i,
        /\bencore\b/i,
        /\bunearth\b/i,
        /\beternalize\b/i,
        /\bembalm\b/i,
      ],
      consumes: [/\bexile[^.;]*from your graveyard\b/i],
    },
  },
  {
    key: 'selfMill',
    label: 'Self-Mill',
    description:
      'Filling your own graveyard on purpose, as setup for reanimation or for payoffs that read your ' +
      'graveyard. Distinct from milling an opponent, which is an attack rather than a resource.',
    weight: 18,
    roles: {
      produces: [
        /you mill \w+/i,
        // Accepts a comma as well as a period after "cards" — "Mill five
        // cards, then return a creature card..." otherwise matches nothing.
        /mill \w+ cards?[.,]/i,
        /put the top \w+ cards? of your library into your graveyard/i,
        /\bsurveil\b/i,
        /\bdredge\b/i,
        // Search-and-bin (Buried Alive, Unmarked Grave, Disciples of Gix)
        // and reveal-and-split (Fact or Fiction) both end with this phrase
        // without necessarily saying "mill" or "put the top N cards".
        /into your graveyard\b/i,
        // Discarding is filling your own graveyard by another name —
        // Faithless Looting, Thrill of Possibility, Windfall, Fact or
        // Fiction, Ideas Unbound. Excludes making an OPPONENT discard,
        // which is an attack, not a resource — opponentMill's territory.
        (f: CardFacts) =>
          /\bdiscards?\b/i.test(f.text) &&
          !/(?:opponent|target player|defending player)s? discards?/i.test(f.text),
      ],
      rewards: [/for each creature card in your graveyard/i, /cards? in your graveyard/i],
    },
  },
  {
    key: 'opponentMill',
    label: 'Mill (Opponents)',
    description:
      "Emptying opponents' libraries as a route to winning. Separate from self-mill: the cards go to a " +
      'graveyard you cannot use.',
    weight: 16,
    roles: {
      produces: [
        /each opponent mills/i,
        /target (?:player|opponent) mills/i,
        /defending player mills/i,
        /each other player mills/i,
      ],
      rewards: [/cards? in (?:their|an opponent's) graveyard/i],
    },
  },
];

// ---------------------------------------------------------------------------
// Detection
// ---------------------------------------------------------------------------

/** Splits text into clauses, so a qualifier is only picked up from the same
 * sentence as the payoff it restricts. */
export function clauses(text: string): string[] {
  return text.split(/[.;\n]/).filter((c) => c.trim().length > 0);
}

/**
 * The creature type a qualifiable archetype's payoff is restricted to, if any.
 *
 * Only a type mentioned in the same clause as the payoff counts — a commander
 * that reanimates anything and separately happens to mention Goblins is not a
 * Goblin-restricted reanimator.
 */
function findQualifier(facts: CardFacts, def: ArchetypeDef, vocab: Vocabulary): string | undefined {
  // Counters' qualifying evidence usually lives in the PRODUCES clause
  // itself ("enters with three +1/+1 counters" has no separate payoff
  // clause to restrict from), not just rewards/consumes — so every clause
  // is a candidate, and findCounterKind is precise enough on its own not to
  // need pre-filtering by which role matched.
  if (def.qualifiable === 'counterType') {
    for (const clause of clauses(facts.text)) {
      const kind = findCounterKind(clause);
      if (kind) return kind;
    }
    return undefined;
  }

  // gameState's five named states already come precomputed, keyword-aware,
  // onto CardFacts — see findAllGameStates.
  if (def.qualifiable === 'gameState') {
    return facts.gameStates[0];
  }

  // A permanentSubtype archetype's own structural type is its qualifier
  // when the card itself is one of the subtypes *that archetype's `is`
  // role recognizes* — Smuggler's Copter's own text never needs to say
  // "Vehicle" for it to be a Vehicle. Scoped to `ARTIFACT_ARCHETYPE_SUBTYPES`
  // specifically, not every `PERMANENT_SUBTYPES` entry: Cranial Plating is
  // structurally an Equipment, but "gets +1/+0 for each artifact you
  // control" doesn't restrict to Equipment at all — it was voltron's
  // territory before `artifacts` existed and must not become
  // `artifacts:Equipment` just because it happens to be one. Falls through
  // to the text-based scan below for a card that isn't itself a qualifying
  // subtype but restricts its payoff to one (Xorn: "If you would create
  // one or more Treasure tokens...").
  if (def.qualifiable === 'permanentSubtype') {
    const structural = facts.permanentSubtypes.find((s) => ARTIFACT_ARCHETYPE_SUBTYPES.includes(s));
    if (structural) return structural;
  }

  // cardType/permanentSubtype/color narrow to a curated constant rather
  // than the creature-type vocabulary — Kalamax copies *instants*, not
  // creatures; a devotion payoff names a WUBRG color, not a creature type.
  const typeByWord =
    def.qualifiable === 'cardType'
      ? CARD_TYPE_BY_WORD
      : def.qualifiable === 'permanentSubtype'
        ? PERMANENT_SUBTYPE_BY_WORD
        : def.qualifiable === 'color'
          ? COLOR_BY_WORD
          : vocab.typeByWord;

  // rewards/consumes checked first, same order as always — Angel of Glory's
  // Rise depends on rewards being tried before a broader-matching consumes
  // clause could swallow the wrong type first. amplifies is appended for
  // Xorn's sake: its Treasure restriction lives in "If you would create one
  // or more Treasure tokens, instead create..." (amplifies), not a
  // rewards/consumes clause. produces is deliberately excluded — Gothmog's
  // "amass Orcs 1" is genuine go-wide production regardless of the type it
  // happens to create, not a restriction to it.
  const payoffMatchers = [
    ...(def.roles.rewards ?? []),
    ...(def.roles.consumes ?? []),
    ...(def.roles.amplifies ?? []),
  ];
  for (const clause of clauses(facts.text)) {
    // "One of each" means every option equally, not a single restriction —
    // Academy Manufactor replaces creating a Clue, Food, *or* Treasure
    // token with creating all three, so this clause must not qualify as
    // whichever type word it happens to mention first (which the type
    // list before "instead" would do even from a matcher's own match text).
    if (/\bone of each\b/i.test(clause)) continue;
    let hit = false;
    for (const matcher of payoffMatchers) {
      if (typeof matcher === 'function') continue;
      const match = matcher.exec(clause);
      if (!match) continue;
      hit = true;
      // "Permanent" is every card type at once, so a payoff whose own match
      // names it is explicitly unrestricted — Pestermite's "tap or untap
      // target permanent" must not fall back to the "this creature" its
      // clause opens with and become a creature-only untapper.
      if (def.qualifiable === 'cardType' && /\bpermanents?\b/i.test(match[0])) return undefined;
      // An untapper's reach is exactly what its own match names, never a
      // word elsewhere in the clause — Quest for Renewal's "untap all
      // creatures you control" sits beside "this enchantment". One type
      // qualifies; none ("permanent") or several (Twitch's "artifact,
      // creature, or land") restrict to nothing. Plurals count: "untap all
      // creatures" is a creature untapper.
      if (UNTAPPERS.includes(matcher)) {
        const reached = new Set(
          wordsIn(match[0]).flatMap((w) => CARD_TYPE_BY_WORD.get(w.replace(/s$/, '')) ?? []),
        );
        return reached.size === 1 ? [...reached][0] : undefined;
      }
      // Prefer a type word from the matcher's own match text — Angel of
      // Glory's Rise's "exile all Zombies, then return all Human creature
      // cards from your graveyard to the battlefield" must qualify Human,
      // the thing actually returned, not Zombies, which is merely exiled
      // earlier in the same clause and never part of this match.
      for (const word of wordsIn(match[0])) {
        const type = typeByWord.get(word);
        if (type) return type;
      }
    }
    if (!hit) continue;
    // An ability is never itself a card type, so any type word near an
    // ability-copy clause describes something else entirely — Agrus Kos,
    // Eternal Soldier's "copy that ability for each other creature you
    // control" (the copies' targets) and Echo, Perceptive Prodigy's "...
    // ability you control from a creature source" (what the ability's
    // source is) are not restrictions on what's copied. Coherent only for
    // cardType qualifying, so scoped to it.
    if (def.qualifiable === 'cardType' && /\bability\b/i.test(clause)) continue;
    // No matcher's own match text named a type — Sliver Gravemother's
    // restriction ("Each Sliver creature card ... has encore") sits
    // structurally apart from the bare keyword its matcher hits, so fall
    // back to the whole clause.
    for (const word of wordsIn(clause)) {
      const type = typeByWord.get(word);
      if (type) return type;
    }
  }
  return undefined;
}

function rolesFor(def: ArchetypeDef, facts: CardFacts, vocab: Vocabulary): Role[] {
  const found: Role[] = [];
  for (const role of ROLES) {
    const matchers = def.roles[role];
    if (matchers?.some((m) => matches(m, facts, vocab))) found.push(role);
  }
  return found;
}

/**
 * The creature types a card could possibly relate to.
 *
 * Derived from the card outward rather than by testing every type in the
 * game against it. That is not just an optimisation: looping the full
 * vocabulary meant 647 types x 884 keywords of regex per card, which took
 * 82 seconds across the card pool and made precomputing signals impractical.
 * Scanning the card's own words and intersecting with the known-type set is
 * proportional to the card, not to Magic's type list.
 */
function candidateTypes(facts: CardFacts, vocab: Vocabulary): string[] {
  const found = new Set<string>();
  // Structured, and free.
  for (const type of facts.creatureTypes) found.add(type);
  for (const type of facts.producedTokenTypes) found.add(type);
  // Textual: every word the card uses, looked up rather than searched for.
  for (const word of wordsIn(facts.text)) {
    const type = vocab.typeByWord.get(word);
    if (type) found.add(type);
  }
  return [...found];
}

/** Kindred, one signal per creature type. Membership is structural (the card's
 * own type, or a token type it makes); caring about the type is textual. */
function detectKindred(facts: CardFacts, vocab: Vocabulary): SignalMatch[] {
  const out: SignalMatch[] = [];
  for (const type of candidateTypes(facts, vocab)) {
    const roles: Role[] = [];
    // Structured data only — never the name. Goblin Sharpshooter is a Goblin
    // because its type line says so.
    if (facts.creatureTypes.includes(type)) roles.push('is');
    // "Create two 1/1 red Goblin creature tokens" makes Krenko's Command a
    // Goblin card even though a Sorcery has no creature type.
    if (facts.producedTokenTypes.includes(type)) roles.push('produces');

    // Naming the token's type is not caring about the type — "create two 1/1
    // red Goblin creature tokens" already counted as `produces` above, and
    // must not also read as a payoff. Krenko's Command says "Goblin" exactly
    // once, in the token's name, and is a producer only; Krenko, Mob Boss
    // says it twice — once naming the token, once counting "the number of
    // Goblins you control" — and that second mention is the payoff.
    const caringText = withoutTokenDescriptors(facts.text, type);

    for (const clause of clauses(caringText)) {
      if (!wordPattern(type).test(clause)) continue;
      // Sacrifice reads the COST side only — Sophia's "Sacrifice an
      // artifact token: Put a +1/+1 counter on each Dog you control" must
      // not register as consuming Dogs merely because "Dog" appears in the
      // effect. Tap/discard/exile aren't restricted the same way; nothing
      // in the corpus needed it and widening them isn't this fix's job.
      const consumesType =
        sacrificesKind(clause, type) || /\btap\b|\bdiscard\b|\bexile\b/i.test(clause);
      if (consumesType) {
        roles.push('consumes');
        // An activated ability is "cost: effect", so a clause that spends the
        // type also hands something back. Lathril's "Tap ten untapped Elves
        // you control: Each opponent loses 10 life" consumes Elves *and*
        // rewards you for having had them.
        if (clause.includes(':')) roles.push('rewards');
      }
      if (
        /\bget\b|\bgains?\b|\bhas\b|\bhave\b|whenever|for each|number of|search|\blose\b|\bloses\b/i.test(
          clause,
        )
      ) {
        roles.push('rewards');
      }
      // A mass effect that spares named types is built around them —
      // Whelming Wave's "Return all creatures to their owners' hands except
      // for Krakens, Leviathans, Octopuses, and Serpents" is a sea-monster
      // card (owner review, 2026-12-01). Only the spared list counts, so the
      // generic "creatures" being bounced never reads as caring.
      // "except for" plus a list of capitalised words — never a token copy's
      // "except it's a 1/1 Golem", which names what the token *is*.
      const spared =
        /\bexcept for ((?:[A-Z][\w'-]*(?:,\s+(?:and\s+|or\s+)?|\s+(?:and|or)\s+)?)+)/.exec(clause);
      if (spared?.[1] && wordPattern(type).test(spared[1])) roles.push('protects');
      // Archetype-scoped, not generic hexproof: this clause already had to
      // name the type to reach this point (the `wordPattern(type)` guard
      // above), so "Sliver creatures you control have indestructible" earns
      // `protects` for kindred:Sliver specifically — a card that just grants
      // hexproof to "target creature" never reaches this branch at all.
      if (/\b(?:indestructible|hexproof|protection from|shroud|ward)\b/i.test(clause)) {
        roles.push('protects');
      }
      // Tribal mana and cost reduction (docs/signals-rework.md Phase E,
      // kindred's own lifecycle) — the named-type counterpart of the
      // wildcard branch's own tribal-mana patterns above, plus the one
      // cost-reduction shape the corpus actually has: Gemhide Sliver and
      // Manaweft Sliver grant a mana ability to the type ("Sliver creatures
      // you control have '{T}: Add one mana of any color.'"), Sliver Hive
      // restricts spending to it, and Thrumming Hivepool's Affinity for
      // Slivers is a keyword ability, not a "costs less to cast" text
      // pattern — so it needs its own check rather than reusing the
      // wildcard's, which never fires on a named type.
      if (
        /\bhave\s*["“]?\{T\}:\s*Add\b/i.test(clause) ||
        /\bspend this mana only to (?:cast|activate)\b/i.test(clause) ||
        /\baffinity for\b/i.test(clause)
      ) {
        roles.push('enables');
      }
      // Tutors (kindred's own lifecycle): "search your library for a
      // Sliver card" — Sliver Overlord. Card-selection scoped to a *named*
      // type (rather than the wildcard's own "chosen type") wasn't found
      // anywhere in the corpus, so it's left uncovered here rather than
      // invented — see docs/archetypes.md's "Known tensions".
      if (/\bsearch your library\b/i.test(clause)) {
        roles.push('produces');
      }
    }

    if (roles.length === 0) continue;
    out.push({
      archetype: 'kindred',
      label: `${type} Kindred`,
      description: `${pluralOfType(type)}, and cards that care about having them.`,
      weight: 15,
      qualifier: type,
      qualifierKind: 'creatureType',
      roles: [...new Set(roles)],
    });
  }

  // Wildcard kindred: "choose a creature type" (Herald's Horn, Vanquisher's
  // Banner, Realmwalker) supports EVERY kindred theme in the deck, not one
  // of its own — docs/archetypes.md and docs/signals-rework.md Phase E.
  // Path of Ancestry reads its commander's type dynamically rather than
  // asking the player to choose one, but is the same shape: it helps
  // whichever kindred theme the deck actually has.
  const isWildcardKindred =
    /\bchoose a creature type\b/i.test(facts.text) ||
    /\bshares? a creature type with your commander\b/i.test(facts.text);
  if (isWildcardKindred) {
    const wildcardRoles: Role[] = [];
    // Cost reduction and mana restricted to the chosen type turns the
    // tribal engine on, the same shape `enables` already covers elsewhere
    // — Herald's Horn, Gathering Stone, Secluded Courtyard, Unclaimed
    // Territory, Three Tree City.
    if (
      /of the chosen type cost \{?\d+\}? less to cast\b/i.test(facts.text) ||
      /spend this mana only to (?:cast|activate)\b/i.test(facts.text) ||
      /equal to the number of creatures you control of the chosen type\b/i.test(facts.text)
    ) {
      wildcardRoles.push('enables');
    }
    // Card selection scoped to the chosen type — Herald's Horn, Gathering
    // Stone, Realmwalker.
    if (
      /\blook at the top card of your library\b/i.test(facts.text) ||
      /cast creature spells of the chosen type from\b/i.test(facts.text)
    ) {
      wildcardRoles.push('produces');
    }
    // Lords/anthems and cast-triggered payoffs scoped to the chosen type —
    // Vanquisher's Banner; Path of Ancestry's scry on casting a creature
    // that shares its type with the commander.
    if (
      /of the chosen type get \+\d+\/\+\d+\b/i.test(facts.text) ||
      /whenever you cast a creature spell of the chosen type\b/i.test(facts.text) ||
      /shares? a creature type with your commander\b/i.test(facts.text)
    ) {
      wildcardRoles.push('rewards');
    }
    if (wildcardRoles.length > 0) {
      out.push({
        archetype: 'kindred',
        label: 'Kindred (any type)',
        description:
          'Reads whichever creature type you choose — supports every tribal theme in the deck at ' +
          'once, rather than forming one of its own.',
        weight: 15,
        qualifier: '*',
        qualifierKind: 'creatureType',
        roles: [...new Set(wildcardRoles)],
      });
    }
  }

  // Changeling (CR 702.73a, docs/signals-rework.md Phase E): "This card is
  // every creature type" — unconditionally, not a deck-building choice like
  // the wildcard above. Realmwalker, Chomping Changeling, Flock Impostor and
  // Crib Swap none mention a specific type anywhere in their own text
  // (`candidateTypes` above finds nothing to loop for any of them), so the
  // per-type loop never sees them for anything but their own printed type —
  // Realmwalker registers only as `kindred:Shapeshifter[is]`, understating a
  // card that is, as a rules fact, equally a Sliver, a Goblin, and everything
  // else.
  //
  // Pushed unqualified rather than enumerating every type in scope: that
  // reuses Phase B's existing "unqualified supports qualified" fold
  // (`groupByTheme`) and `ownSignalContains`'s existing undefined-qualifier
  // check (synergy.ts) for free — the exact mechanism Wilhelt's unqualified
  // reanimation spell already relies on — rather than looping Magic's
  // ~300-type catalog per changeling card, which is what `is_changeling`
  // being a stored flag instead of an expanded `creatureTypes` list exists to
  // avoid (see `candidateTypes`'s own doc comment on why that loop is scoped
  // to a card's own text in the first place).
  //
  // `is` only, deliberately never `rewards`: Changeling is structural — the
  // card IS every type — not a claim that it CARES about any of them. That
  // keeps kindred's own definingRequirement (`rewards` x2) doing its job
  // unchanged: a deck full of changelings and nothing else still reports no
  // kindred theme, the same as a deck full of plain, passive tribe members
  // does today. It is also why this needs no depth-gate the way the wildcard
  // fold above does — crediting a changeling to a specific type is not an
  // assumption about a future player choice, it is already, unconditionally,
  // true of the printed card.
  if (facts.isChangeling) {
    out.push({
      archetype: 'kindred',
      label: 'Kindred (every type)',
      description:
        'Changeling: this card is every creature type, and supports every kindred theme in the deck.',
      weight: 15,
      qualifier: undefined,
      qualifierKind: undefined,
      roles: ['is'],
    });
  }

  return out;
}

/**
 * Keyword care, one signal per keyword.
 *
 * A keyword on its own is not a synergy — Trample is a good thing to have,
 * not a deck. What matters is a commander that *cares* about the keyword
 * (grants it, or triggers off it), which is the same active-role test kindred
 * uses. Having the keyword is `is` and never qualifies a commander on its own.
 */
function detectKeywordCare(facts: CardFacts, vocab: Vocabulary): SignalMatch[] {
  const out: SignalMatch[] = [];
  for (const keyword of candidateKeywords(facts, vocab)) {
    if (IGNORED_KEYWORDS.has(keyword.toLowerCase())) continue;
    const roles: Role[] = [];
    if (facts.keywords.includes(keyword)) roles.push('is');
    // Reuses detectKindred's own word-or-plural matcher — "Foods", "Clues"
    // and "Treasures" never matched a bare, unpluralised keyword before.
    const pattern = wordPattern(keyword);
    for (const clause of clauses(facts.text)) {
      if (!pattern.test(clause)) continue;
      // "Creatures you control gain trample" / "have flying" — granting it to
      // others, which is the Craterhoof shape.
      if (/\b(?:gains?|have|has|gets?)\b/i.test(clause)) roles.push('produces');
      if (/whenever|for each|number of/i.test(clause)) roles.push('rewards');
    }
    if (roles.length === 0) continue;
    out.push({
      archetype: 'keywordCare',
      label: keyword,
      description: `Cards with ${keyword}, where the commander actually cares about it.`,
      weight: 8,
      qualifier: keyword,
      qualifierKind: 'keyword',
      roles: [...new Set(roles)],
    });
  }
  return out;
}

/**
 * Keywords kept out of `keywordCare` entirely — Phase D
 * (docs/signals-rework.md), replacing the original single `EXCLUDED_KEYWORDS`
 * set once C1-C4 shipped.
 *
 * Deliberately short. The original design sketch for this phase assumed that
 * once a dedicated archetype reads a keyword by name (`f.keywords.includes`),
 * a parallel `keywordCare` theme for the same keyword is pure duplication —
 * but `f.keywords` only ever reflects a card's *own* printed keyword, and
 * most of those checks are function matchers that read exactly that array,
 * never `keywordCare`'s own text-scanning "grants this to something else"
 * pattern (`/\b(?:has|have|gains?|gets?)\b[^.\n]*\bKEYWORD\b/i`-shaped). A
 * card that *grants* Cascade/Storm/Suspend/Convoke to spells it casts, or
 * that grants Persist/Undying to creatures it doesn't itself have, never
 * shows up in the "owns the keyword" check at all. Building the full
 * three-bucket split and then re-measuring against the real card pool (not
 * just spot checks) caught this directly: an early version of this set
 * included every keyword `freeSpells`/`storm`/`cyclingDiscard`/`politics`
 * read by name, and re-importing against the real Scryfall snapshot dropped
 * 14 real commanders (Jhoira of the Ghitu, Kang Prime — grant Suspend;
 * Prismari, the Inspiration — grants Storm; Peri Brown — grants Convoke;
 * Wildsear/Yidris/Zhulodok — grant Cascade; Glorfindel/Kenessos/Alrund —
 * care about Scry, never covered by any dedicated archetype at all; Okaun/
 * Tanazir Quandrix/The Thing/Vorel — the generic cross-resource "Double" tag,
 * likewise never covered elsewhere) to zero active signals, a real
 * regression the "zero commanders" coverage report (Phase F) exists
 * specifically to catch. Only two kinds of keyword survive that check:
 *  - **The Partner family**, unchanged from before this phase — it says who
 *    can be your commander, not what your deck wants to do, and it isn't a
 *    grantable ability at all.
 *  - **A keyword whose "grants this to something else" shape is positively,
 *    separately covered**, checked line by line rather than assumed:
 *    Lifelink (`lifegain`'s own granting regex, not just its
 *    `f.keywords.includes` check), Persist/Undying (`recursion`'s own
 *    `/\bhas (?:persist|undying)\b|\bhave (?:persist|undying)\b/i` grant
 *    pattern, verified against Isilu, Carrier of Twilight and Mikaeus, the
 *    Unhallowed), and Crew/Treasure (`artifacts`'s `is` role reads the type
 *    line's own printed subtype directly — a structural fact, not a
 *    "granted" one, so there is no missing shape to begin with).
 * Everything else stays in `keywordCare` under its own name, same as before
 * this phase — including every keyword this phase's own original plan named
 * as an "ability word" candidate for this set (Double, Scry among them):
 * re-measurement found real, uncovered commanders behind both.
 */
const IGNORED_KEYWORDS = new Set([
  'partner',
  'partner with',
  'friends forever',
  'choose a background',
  "doctor's companion",
  'lifelink',
  'persist',
  'undying',
  'crew',
  'treasure',
]);

/**
 * Keywords real enough to build a deck around that mere possession — no
 * separate card that explicitly "cares" — is itself real evidence, the same
 * way Kindred's own "bodies" lifecycle slot counts membership rather than
 * requiring a lord. `definingRequirement` reads this to relax `keywordCare`'s
 * usual "needs a card that actively cares" bar to "needs a card that has it"
 * for exactly these keywords.
 *
 * Flashback and Escape are genuine "cast from the graveyard as a resource,
 * without returning it to hand" mechanics, deliberately excluded from
 * `recursion`'s own pattern as "a different plan" (docs/archetypes.md) that
 * was never actually built — real, well-known, uncovered mechanics rather
 * than an ability word. `IGNORED_KEYWORDS`'s own doc comment covers why this
 * set stayed short rather than absorbing more of the catalog: most keywords
 * that looked redundant with a dedicated archetype turned out not to be,
 * once the "grants this to something else" shape was checked and not just
 * the "has this itself" shape.
 */
const MECHANIC_KEYWORDS = new Set(['flashback', 'escape']);

/** The keywords a card could possibly relate to. Same inversion as
 * `candidateTypes` — look up the card's own words instead of testing all 884
 * keywords against it. Multi-word keywords ("first strike") can't be found by
 * single-word lookup, so those few are still tested directly. */
function candidateKeywords(facts: CardFacts, vocab: Vocabulary): string[] {
  const found = new Set<string>();
  for (const keyword of facts.keywords) found.add(keyword);
  for (const word of wordsIn(facts.text)) {
    const keyword = vocab.keywordByWord.get(word);
    if (keyword) found.add(keyword);
  }
  const lowerText = facts.text.toLowerCase();
  for (const keyword of vocab.multiWordKeywords) {
    if (lowerText.includes(keyword.toLowerCase())) found.add(keyword);
  }
  return [...found];
}

/**
 * Which role is an archetype's identity, and how many citable cards must
 * show it before the archetype is reported at all.
 *
 * Membership (any role) still counts cards once this bar is cleared — a
 * theme's card count is not limited to the defining-role cards — but
 * membership alone cannot clear it. `kindred` is generated per creature type
 * rather than listed in `ARCHETYPES`, so it is special-cased here rather than
 * carrying its own `ArchetypeDef`. `keywordCare` is likewise absent from
 * `ARCHETYPES` and so falls through to the default (`rewards` x1) — granting
 * a keyword is `produces`, not `rewards`, so this is what stops a commander
 * that merely hands out Flying from reading as a Flying deck — *except* for
 * `MECHANIC_KEYWORDS` (Phase D, docs/signals-rework.md), where mere
 * possession is real evidence on its own; `qualifier` is only ever read for
 * that one carve-out, and only `keywordCare` signals set it to a keyword name.
 */
export function definingRequirement(
  archetype: string,
  qualifier?: string,
): { role: Role; minimum: number } {
  if (archetype === 'kindred') {
    // "Ten Wizards plus one incidental pump is not a Wizard deck" — see
    // archetypes.md. Membership is structural and free to claim, so kindred
    // needs more than one card that actually cares.
    return { role: 'rewards', minimum: 2 };
  }
  if (archetype === 'keywordCare' && qualifier && MECHANIC_KEYWORDS.has(qualifier.toLowerCase())) {
    return { role: 'is', minimum: 1 };
  }
  const def = ARCHETYPES.find((a) => a.key === archetype);
  return { role: def?.definingRole ?? 'rewards', minimum: def?.definingMinimum ?? 1 };
}

/** Whether a kindred signal's roles show the card actually caring about the
 * type, not merely making tokens of it — the same "produces alone doesn't
 * count" line `findQualifier`'s own comment draws for Gothmog/amass,
 * generalised so `detectSignals` can borrow across archetypes with it. */
function caresBeyondProduction(roles: Role[]): boolean {
  return roles.some((r) => r !== 'produces' && ACTIVE_ROLES.includes(r));
}

/**
 * A creature-type qualifier borrowed from this same card's own kindred
 * signals, for a `creatureType`-qualifiable archetype match whose own
 * `findQualifier` scan came back empty.
 *
 * Only tried when the archetype's *own* match on this card is `produces`
 * alone (see the caller) — a card whose match also carries a `consumes` or
 * `rewards` role of its own already has a real, if generic, identity in that
 * archetype, and an unrelated type mentioned elsewhere on the same card must
 * not hijack it. A commander that generically "Sacrifice a creature: Draw a
 * card" and, completely separately, buffs a tribe it doesn't otherwise
 * interact with must not read as Aristocrats (that tribe) — that outlet
 * really does take any creature. `produces` alone is different: it is never
 * itself a restriction (Gothmog's "amass Orcs 1" is genuine go-wide
 * production regardless of the type it happens to create — see
 * `findQualifier`'s own comment above), so a produces-only match has no
 * identity of its own to protect, and a card can independently earn an
 * *active*, non-produces kindred signal for that exact type from a
 * *different* clause. Ajani, Nacatl Pariah only ever matches `goWide` via
 * `produces` (his token-making clause) — `findQualifier` correctly leaves
 * him unqualified — but his "Whenever one or more other Cats you control
 * die..." clause independently earns `kindred:Cat` an active `rewards`
 * role, which is real evidence `goWide` can borrow.
 *
 * Exactly one qualifying type, never more, never the kindred wildcard ('*')
 * — two or more real candidates, or zero, and this stays unqualified rather
 * than guessing, the same conservative posture `findQualifier` itself takes
 * for "one of each" and ability-copy clauses.
 */
function borrowedCreatureTypeQualifier(kindredSignals: SignalMatch[]): string | undefined {
  const types = new Set(
    kindredSignals
      .filter((s) => s.qualifier && s.qualifier !== '*' && caresBeyondProduction(s.roles))
      .map((s) => s.qualifier!),
  );
  return types.size === 1 ? [...types][0] : undefined;
}

/** Every archetype this card participates in, and how. */
export function detectSignals(facts: CardFacts, vocab: Vocabulary): SignalMatch[] {
  const out: SignalMatch[] = [];
  const kindredSignals = detectKindred(facts, vocab);

  for (const def of ARCHETYPES) {
    const roles = rolesFor(def, facts, vocab);
    if (roles.length === 0) continue;
    let qualifier = def.qualifiable ? findQualifier(facts, def, vocab) : undefined;
    let qualifierSource: SignalMatch['qualifierSource'];
    // Only a produces-only match is eligible to borrow — see
    // borrowedCreatureTypeQualifier's own comment for why a match that also
    // carries a role of its own (Siege-Gang Commander's "Sacrifice a
    // Goblin", generic though findQualifier can't read it — or a fully
    // untyped "Sacrifice a creature: Draw a card") must not be hijacked by
    // an unrelated type mentioned elsewhere on the card.
    if (def.qualifiable === 'creatureType' && !qualifier && roles.every((r) => r === 'produces')) {
      const borrowed = borrowedCreatureTypeQualifier(kindredSignals);
      if (borrowed) {
        qualifier = borrowed;
        qualifierSource = 'kindred';
      }
    }
    out.push({
      archetype: def.key,
      label: qualifier ? `${def.label} (${qualifier})` : def.label,
      description: def.description,
      weight: def.weight,
      qualifier,
      qualifierKind: qualifier ? def.qualifiable : undefined,
      qualifierSource,
      roles,
      archetypeLabel: def.label,
    });
  }

  out.push(...kindredSignals);
  out.push(...detectKeywordCare(facts, vocab));
  return out;
}

/**
 * Presentation details for a signal read back out of storage.
 *
 * The `card_signals` table records what a card *is* — archetype, qualifier,
 * roles — and deliberately not how to label it. Labels and weights are
 * presentation, and storing them would mean a reworded description needed a
 * full re-import to take effect. This rebuilds them from the catalog instead.
 */
export function archetypeDisplay(
  archetype: string,
  qualifier: string | null,
): { label: string; description: string; weight: number; archetypeLabel: string } {
  if (archetype === 'kindred' && qualifier) {
    return {
      label: `${qualifier} Kindred`,
      description: `${pluralOfType(qualifier)}, and cards that care about having them.`,
      weight: 15,
      archetypeLabel: 'Kindred',
    };
  }
  if (archetype === 'keywordCare' && qualifier) {
    return {
      label: qualifier,
      description: `Cards with ${qualifier}, where the commander actually cares about it.`,
      weight: 8,
      archetypeLabel: qualifier,
    };
  }

  const def = ARCHETYPES.find((a) => a.key === archetype);
  if (!def) {
    // An archetype in the database that the catalog no longer defines — the
    // shape of things after a rename without a re-import. Degrade to the raw
    // key rather than crashing; the next import drops the row.
    return { label: archetype, description: '', weight: 10, archetypeLabel: archetype };
  }
  return {
    label: qualifier ? `${def.label} (${qualifier})` : def.label,
    description: def.description,
    weight: def.weight,
    archetypeLabel: def.label,
  };
}
