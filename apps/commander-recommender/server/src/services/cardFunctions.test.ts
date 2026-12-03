/**
 * Tests for the card-function layer (what job a card does).
 *
 * Every oracle text below is copied verbatim from the imported Scryfall
 * database (root AGENTS.md hard rule 4) — regenerate rather than hand-edit.
 * Most cards come from the repo owner's own Archidekt-labelled decks, which
 * is the ground truth this layer is measured against.
 */
import { describe, expect, it } from 'vitest';
import type { CardRow } from '../types';
import { detectFunctions, FUNCTION_GROUPS, FUNCTIONS, type FunctionKey } from './cardFunctions';
import { buildCardFacts, buildVocabulary } from './signals';

function row(name: string, type_line: string, oracle_text: string, keywords: string): CardRow {
  return {
    oracle_id: name,
    name,
    name_lower: name.toLowerCase(),
    mana_cost: null,
    cmc: 0,
    type_line,
    oracle_text,
    colors: '[]',
    color_identity: '[]',
    keywords,
    creature_types: '[]',
    power: null,
    toughness: null,
    scryfall_uri: null,
    partner_ability: null,
    partner_target: null,
    is_background: 0,
    legality_commander: 'legal',
    game_changer: 0,
    is_legendary: 0,
    is_commander_eligible: 0,
    is_changeling: 0,
    image_uri: null,
    back_image_uri: null,
    back_name: null,
  };
}

const functionsOf = (card: CardRow): FunctionKey[] => {
  const vocab = buildVocabulary([], []);
  return detectFunctions(buildCardFacts(card, vocab));
};

interface Case {
  card: CardRow;
  includes: FunctionKey[];
  excludes: FunctionKey[];
  why: string;
}

const CASES: Case[] = [
  {
    card: row(
      'Arcane Signet',
      'Artifact',
      "{T}: Add one mana of any color in your commander's color identity.",
      '[]',
    ),
    includes: ['manaRock'],
    excludes: [],
    why: '',
  },
  {
    card: row("Ashnod's Altar", 'Artifact', 'Sacrifice a creature: Add {C}{C}.', '[]'),
    includes: ['manaRock'],
    excludes: [],
    why: 'mana for a sacrifice, no {T}',
  },
  {
    card: row('Llanowar Elves', 'Creature — Elf Druid', '{T}: Add {G}.', '[]'),
    includes: ['manaDork'],
    excludes: [],
    why: '',
  },
  {
    card: row('Dark Ritual', 'Instant', 'Add {B}{B}{B}.', '[]'),
    includes: ['ritual'],
    excludes: ['manaRock'],
    why: '',
  },
  {
    card: row(
      'Big Score',
      'Instant',
      'As an additional cost to cast this spell, discard a card.\nDraw two cards and create two Treasure tokens. (They\'re artifacts with "{T}, Sacrifice this token: Add one mana of any color.")',
      '["Treasure"]',
    ),
    includes: ['treasure'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Cultivate',
      'Sorcery',
      'Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.',
      '[]',
    ),
    includes: ['landRamp'],
    excludes: ['tutor'],
    why: 'a land search is ramp, not a tutor',
  },
  {
    card: row(
      "Nature's Lore",
      'Sorcery',
      'Search your library for a Forest card, put that card onto the battlefield, then shuffle.',
      '[]',
    ),
    includes: ['landRamp'],
    excludes: ['tutor'],
    why: 'a basic land type, not the word "land"',
  },
  {
    card: row(
      'Evolving Wilds',
      'Land',
      '{T}, Sacrifice this land: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.',
      '[]',
    ),
    includes: [],
    excludes: ['landRamp', 'tutor'],
    why: 'a fetch land only replaces itself',
  },
  {
    card: row(
      'Myriad Landscape',
      'Land',
      'This land enters tapped.\n{T}: Add {C}.\n{2}, {T}, Sacrifice this land: Search your library for up to two basic land cards that share a land type, put them onto the battlefield tapped, then shuffle.',
      '[]',
    ),
    includes: ['landRamp'],
    excludes: [],
    why: 'a land that fetches two is ramp',
  },
  {
    card: row(
      'Goblin Electromancer',
      'Creature — Goblin Wizard',
      'Instant and sorcery spells you cast cost {1} less to cast.',
      '[]',
    ),
    includes: ['costReduction'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Ghalta, Primal Hunger',
      'Legendary Creature — Elder Dinosaur',
      "This spell costs {X} less to cast, where X is the total power of creatures you control.\nTrample (This creature can deal excess combat damage to the player or planeswalker it's attacking.)",
      '["Trample"]',
    ),
    includes: [],
    excludes: ['costReduction'],
    why: 'discounting itself is not ramp',
  },
  {
    card: row(
      'Rhystic Study',
      'Enchantment',
      'Whenever an opponent casts a spell, you may draw a card unless that player pays {1}.',
      '[]',
    ),
    includes: ['draw'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Tireless Tracker',
      'Creature — Human Scout',
      'Landfall — Whenever a land you control enters, investigate. (Create a Clue token. It\'s an artifact with "{2}, Sacrifice this token: Draw a card.")\nWhenever you sacrifice a Clue, put a +1/+1 counter on this creature.',
      '["Investigate","Landfall"]',
    ),
    includes: ['draw'],
    excludes: [],
    why: 'Clues are deferred draws',
  },
  {
    card: row(
      'Light Up the Stage',
      'Sorcery',
      'Spectacle {R} (You may cast this spell for its spectacle cost rather than its mana cost if an opponent lost life this turn.)\nExile the top two cards of your library. Until the end of your next turn, you may play those cards.',
      '["Spectacle"]',
    ),
    includes: ['impulseDraw'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Dark Confidant',
      'Creature — Human Wizard',
      'At the beginning of your upkeep, reveal the top card of your library and put that card into your hand. You lose life equal to its mana value.',
      '[]',
    ),
    includes: ['dig'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Eternal Witness',
      'Creature — Human Shaman',
      'When this creature enters, you may return target card from your graveyard to your hand.',
      '[]',
    ),
    includes: ['regrowth'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Swords to Plowshares',
      'Instant',
      'Exile target creature. Its controller gains life equal to its power.',
      '[]',
    ),
    includes: ['removal'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Shriekmaw',
      'Creature — Elemental',
      "Fear (This creature can't be blocked except by artifact creatures and/or black creatures.)\nWhen this creature enters, destroy target nonartifact, nonblack creature.\nEvoke {1}{B} (You may cast this spell for its evoke cost. If you do, it's sacrificed when it enters.)",
      '["Evoke","Fear"]',
    ),
    includes: ['removal'],
    excludes: [],
    why: 'comma\'d adjectives before "creature"',
  },
  {
    card: row(
      "Soul's Fire",
      'Instant',
      'Target creature you control deals damage equal to its power to any target.',
      '[]',
    ),
    includes: ['removal'],
    excludes: [],
    why: '"you control" names the source, not the target',
  },
  {
    card: row(
      'Chaos Warp',
      'Instant',
      "The owner of target permanent shuffles it into their library, then reveals the top card of their library. If it's a permanent card, they put it onto the battlefield.",
      '[]',
    ),
    includes: ['removal'],
    excludes: [],
    why: 'a tuck',
  },
  {
    card: row(
      'Cloudshift',
      'Instant',
      'Exile target creature you control, then return that card to the battlefield under your control.',
      '[]',
    ),
    includes: [],
    excludes: ['removal'],
    why: 'exiling your own creature is a blink',
  },
  {
    card: row('Counterspell', 'Instant', 'Counter target spell.', '[]'),
    includes: ['counterspell'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Act of Treason',
      'Sorcery',
      'Gain control of target creature until end of turn. Untap that creature. It gains haste until end of turn. (It can attack and {T} this turn.)',
      '[]',
    ),
    includes: ['theft'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Into the Roil',
      'Instant',
      "Kicker {1}{U} (You may pay an additional {1}{U} as you cast this spell.)\nReturn target nonland permanent to its owner's hand. If this spell was kicked, draw a card.",
      '["Kicker"]',
    ),
    includes: ['bounce'],
    excludes: [],
    why: '',
  },
  {
    card: row('Wrath of God', 'Sorcery', "Destroy all creatures. They can't be regenerated.", '[]'),
    includes: ['boardWipe'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Blasphemous Act',
      'Sorcery',
      'This spell costs {1} less to cast for each creature on the battlefield.\nBlasphemous Act deals 13 damage to each creature.',
      '[]',
    ),
    includes: ['boardWipe'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Battle-Scarred Goblin',
      'Creature — Goblin Warrior',
      'Whenever this creature becomes blocked, it deals 1 damage to each creature blocking it.',
      '[]',
    ),
    includes: [],
    excludes: ['boardWipe'],
    why: 'damage to its blockers is not a wipe',
  },
  {
    card: row('Evacuation', 'Instant', "Return all creatures to their owners' hands.", '[]'),
    includes: ['massBounce'],
    excludes: [],
    why: '',
  },
  {
    card: row('Null Rod', 'Artifact', "Activated abilities of artifacts can't be activated.", '[]'),
    includes: ['stax'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Prison Sentence',
      'Enchantment — Aura',
      "Enchant creature\nWhen this Aura enters, scry 2.\nEnchanted creature can't attack or block, and its activated abilities can't be activated.",
      '["Enchant","Scry"]',
    ),
    includes: ['removal'],
    excludes: ['stax'],
    why: 'Pacifism is removal, not stax',
  },
  {
    card: row(
      'Heroic Intervention',
      'Instant',
      'Permanents you control gain hexproof and indestructible until end of turn.',
      '[]',
    ),
    includes: ['protection'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Snakeskin Veil',
      'Instant',
      "Put a +1/+1 counter on target creature you control. It gains hexproof until end of turn. (It can't be the target of spells or abilities your opponents control.)",
      '[]',
    ),
    includes: ['protection'],
    excludes: [],
    why: 'the grant sits in its own sentence',
  },
  {
    card: row(
      'Swiftfoot Boots',
      'Artifact — Equipment',
      "Equipped creature has hexproof and haste. (It can't be the target of spells or abilities your opponents control. It can attack and {T} no matter when it came under your control.)\nEquip {1} ({1}: Attach to target creature you control. Equip only as a sorcery.)",
      '["Equip"]',
    ),
    includes: ['protection'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Ghostly Prison',
      'Enchantment',
      "Creatures can't attack you unless their controller pays {2} for each creature they control that's attacking you.",
      '[]',
    ),
    includes: ['pillowfort'],
    excludes: [],
    why: '',
  },
  {
    card: row('Fog', 'Instant', 'Prevent all combat damage that would be dealt this turn.', '[]'),
    includes: ['fog'],
    excludes: [],
    why: '',
  },
  {
    card: row(
      'Demonic Tutor',
      'Sorcery',
      'Search your library for a card, put that card into your hand, then shuffle.',
      '[]',
    ),
    includes: ['tutor'],
    excludes: [],
    why: '',
  },
];

describe('detectFunctions on real cards', () => {
  for (const { card, includes, excludes, why } of CASES) {
    it(`${card.name}${why ? ` — ${why}` : ''}`, () => {
      const found = functionsOf(card);
      for (const fn of includes) expect(found).toContain(fn);
      for (const fn of excludes) expect(found).not.toContain(fn);
    });
  }
});

describe('the vocabulary', () => {
  it('puts every function in a declared group', () => {
    const groups = new Set(FUNCTION_GROUPS.map((g) => g.key));
    for (const def of FUNCTIONS) expect(groups.has(def.group)).toBe(true);
  });

  it('covers every group with at least one function', () => {
    for (const { key } of FUNCTION_GROUPS) {
      expect(FUNCTIONS.some((def) => def.group === key)).toBe(true);
    }
  });
});
