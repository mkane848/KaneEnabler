import { describe, expect, it } from 'vitest';
import type { CardRow } from '../types';
import type { FunctionKey } from './cardFunctions';
import { summarizeFunctions } from './deckFunctions';

function card(name: string): CardRow {
  return {
    oracle_id: name,
    name,
    name_lower: name.toLowerCase(),
    mana_cost: null,
    cmc: 2,
    type_line: 'Artifact',
    oracle_text: '',
    colors: '[]',
    color_identity: '[]',
    keywords: '[]',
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

describe('summarizeFunctions', () => {
  const owned = ['Sol Ring', 'Arcane Signet', 'Big Score', 'Dark Confidant', 'Forest'].map(
    (name) => ({ row: card(name), quantity: 1 }),
  );
  const functionsByCard = new Map<string, FunctionKey[]>([
    ['Sol Ring', ['manaRock']],
    ['Arcane Signet', ['manaRock']],
    // Two jobs in one group must still count as one card for the group.
    ['Big Score', ['ritual', 'treasure']],
    ['Dark Confidant', ['dig']],
  ]);
  const groups = summarizeFunctions(owned, functionsByCard);

  it('keeps every group, in template order, empty ones included', () => {
    expect(groups.map((g) => g.group)).toEqual([
      'ramp',
      'cardAdvantage',
      'targetedDisruption',
      'massDisruption',
      'protection',
      'tutor',
    ]);
    expect(groups.find((g) => g.group === 'massDisruption')).toMatchObject({
      count: 0,
      functions: [],
    });
  });

  it('counts distinct cards per group and lists only the functions present', () => {
    const ramp = groups.find((g) => g.group === 'ramp');
    expect(ramp?.count).toBe(3);
    expect(ramp?.functions.map((f) => [f.key, f.cards.map((c) => c.name)])).toEqual([
      ['manaRock', ['Arcane Signet', 'Sol Ring']],
      ['ritual', ['Big Score']],
      ['treasure', ['Big Score']],
    ]);
    expect(groups.find((g) => g.group === 'cardAdvantage')?.count).toBe(1);
  });
});
