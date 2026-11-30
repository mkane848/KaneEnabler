/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { realCard, testCatalog } from '../test/catalog';
import { abilityTypes, ENERGY_SYMBOLS, rolesOf } from './roles';

const catalog = testCatalog('standard');
const roles = (id: string) => rolesOf(realCard(catalog, id));

// Each pattern in roles.ts names the card it was written against; these pin them.
describe('rolesOf', () => {
  it.each([
    ['sv01-189', "Professor's Research", ['draw']],
    ['svp-124', 'Iono', ['draw']],
    ['me01-119', "Lillie's Determination", ['draw']],
    ['me01-131', 'Ultra Ball', ['pokemonSearch']],
    ['sv01-181', 'Nest Ball', ['pokemonSearch']],
    ['sv05-144', 'Buddy-Buddy Poffin', ['pokemonSearch']],
    ['sv08-185', 'Precious Trolley', ['pokemonSearch']],
    ['sv04-163', 'Earthen Vessel', ['energySearch']],
    ['me03-072', 'Energy Search', ['energySearch']],
    ['sv01-166', 'Arven', ['trainerSearch']],
    ['me01-114', "Boss's Orders", ['gust']],
    ['sv04-160', 'Counter Catcher', ['gust']],
    ['sv05-157', 'Prime Catcher', ['gust', 'switch']],
    ['me01-130', 'Switch', ['switch']],
    ['sv02-188', 'Super Rod', ['recovery']],
    ['sv06.5-061', 'Night Stretcher', ['recovery']],
    ['sv10.5w-082', 'Energy Retrieval', ['recovery']],
    ['me01-125', 'Rare Candy', ['skipStage']],
    ['sv10-003', 'Yanmega ex (Buzzing Boost: "Basic {G} Energy")', ['energyAccel']],
  ])('%s %s', (id, _name, expected) => {
    expect(roles(id)).toEqual(expected);
  });

  it('reads "whenever you attach" as an ordinary attachment, not acceleration', () => {
    const blissey = realCard(testCatalog('unlimited'), 'swsh6-119'); // Blissey V
    expect(rolesOf({ ...blissey, attacks: [] })).toEqual([]);
  });

  it('gives basic Energy no roles', () => {
    expect(roles('sve-001')).toEqual([]);
  });
});

describe('ENERGY_SYMBOLS', () => {
  const unlimited = testCatalog('unlimited');
  const symbols = Object.values(ENERGY_SYMBOLS);

  // Written against the data, not memory: among the abilities of a type's own
  // Pokémon, that type's symbol is the one named most (Pawmot's {L}).
  it.each(Object.entries(ENERGY_SYMBOLS))('%s is written %s', (type, symbol) => {
    const tally = new Map<string, number>();
    for (const card of unlimited.cards) {
      if (!(card.types ?? []).includes(type)) continue;
      const text = (card.abilities ?? []).map((a) => a.effect).join('\n');
      for (const s of symbols) if (text.includes(s)) tally.set(s, (tally.get(s) ?? 0) + 1);
    }
    const [top] = [...tally].sort((a, b) => b[1] - a[1]);
    expect(top?.[0]).toBe(symbol);
  });

  it('reads the typed symbols an ability names', () => {
    expect(abilityTypes(realCard(unlimited, 'sv01-076'))).toEqual(['Lightning']); // Pawmot
    expect(abilityTypes(realCard(unlimited, 'sv01-189'))).toEqual([]); // Professor's Research: no abilities
  });
});
