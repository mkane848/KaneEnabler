/** @vitest-environment node */
import { describe, expect, it } from 'vitest';
import { DECK_SIZE, isPokemon, isTrainer } from '@ptcg/rules';
import { realCard, testCatalog } from '../test/catalog';
import {
  bestAttack,
  buildDeck,
  damageValue,
  energyTarget,
  splitEnergy,
  type BuiltDeck,
} from './build';
import { summarizeOwned } from './collection';
import { buildPool } from './pool';
import { attackerCandidates } from './recommend';

const total = (cards: { count: number }[]) => cards.reduce((n, c) => n + c.count, 0);

/** Pokémon / Trainer / basic Energy counts of a built list. */
function shape(deck: BuiltDeck) {
  const of = (pred: (c: BuiltDeck['cards'][number]) => boolean) => total(deck.cards.filter(pred));
  return {
    pokemon: of((c) => isPokemon(c.card)),
    trainers: of((c) => isTrainer(c.card)),
    energy: of((c) => c.slot === 'energy'),
  };
}

describe('damageValue', () => {
  it('reads the printed number', () => {
    expect(damageValue('30')).toBe(30);
    expect(damageValue('50+')).toBe(50);
    expect(damageValue('30×')).toBe(30);
    expect(damageValue(undefined)).toBe(0);
  });
});

describe('energyTarget', () => {
  const standard = testCatalog('standard');
  const expanded = testCatalog('expanded');
  const range = [8, 14] as const;

  it('runs more basic Energy for a costlier main attack', () => {
    expect(energyTarget(realCard(standard, 'svp-145'), range)).toBe(10); // Raging Bolt ex, {L}{F}
    expect(energyTarget(realCard(expanded, 'sv04-070'), range)).toBe(12); // Iron Hands ex, {L}{L}{C}
  });

  it("clamps to the shape's range", () => {
    expect(energyTarget(realCard(standard, 'me03-050'), range)).toBe(8); // Gengar, {D}
    expect(energyTarget(realCard(expanded, 'sv01-045'), range)).toBe(14); // Gyarados ex, 5 Energy
  });
});

describe('buildDeck — Standard', () => {
  const catalog = testCatalog('standard');
  const pool = buildPool(catalog, 'standard');
  const gengar = realCard(catalog, 'sv05-104'); // Gengar ex, Stage 2, Darkness
  const deck = buildDeck(gengar, pool)!;

  it('builds a legal 60-card list around a Stage 2 attacker', () => {
    expect(deck).not.toBeNull();
    expect(total(deck.cards)).toBe(DECK_SIZE);
    expect(deck.violations).toEqual([]);
  });

  it('runs the whole line, Basic first, plus Stage 2 shortcuts', () => {
    expect(deck.line.map((c) => c.name)).toEqual(['Gastly', 'Haunter', 'Gengar ex']);
    expect(deck.cards.filter((c) => c.slot === 'line').map((c) => c.count)).toEqual([4, 2, 3]);
    expect(deck.cards.some((c) => c.slot === 'skipStage' && c.card.name === 'Rare Candy')).toBe(
      true,
    );
  });

  it("matches the Energy to the attacker's costs", () => {
    expect(deck.energyTypes).toEqual(['Darkness']);
    expect(deck.cards.find((c) => c.slot === 'energy')?.card.name).toMatch(/Darkness Energy$/);
  });

  it('fills every Trainer role it can', () => {
    const slots = new Set(deck.cards.map((c) => c.slot));
    for (const role of ['draw', 'pokemonSearch', 'gust', 'switch', 'recovery']) {
      expect(slots.has(role as never), role).toBe(true);
    }
  });

  it('reports everything as missing when nothing is owned', () => {
    expect(deck.ownedCopies).toBe(0);
    expect(total(deck.missing.map((m) => ({ count: m.need })))).toBe(DECK_SIZE);
  });

  it('prefers owned cards for a role and counts them', () => {
    const owned = summarizeOwned(
      [
        { card: realCard(catalog, 'sv10.5w-082'), count: 2 }, // Energy Retrieval
        { card: realCard(catalog, 'sv05-104'), count: 1 },
      ],
      pool.energyTypes,
    );
    const mine = buildDeck(gengar, pool, { owned })!;
    expect(mine.cards.find((c) => c.slot === 'recovery')?.card.name).toBe('Energy Retrieval');
    expect(mine.ownedCopies).toBe(3);
    expect(mine.violations).toEqual([]);
  });
});

describe('buildDeck — deck shape', () => {
  // The engine's own target, not a rule: roughly a real list's proportions.
  // Expanded used to give Iron Hands ex ~27 Pokémon-search Trainers and 10
  // Energy; Standard gave Mega Lucario ex 23 Energy.
  const standard = testCatalog('standard');
  const standardPool = buildPool(standard, 'standard');
  const expanded = testCatalog('expanded');
  const expandedPool = buildPool(expanded, 'expanded');
  const cases = [
    ['Standard Gengar ex', standardPool, realCard(standard, 'sv05-104')],
    ['Standard Mega Lucario ex', standardPool, realCard(standard, 'me01-077')],
    ['Expanded Iron Hands ex', expandedPool, realCard(expanded, 'sv04-070')],
    ['Expanded Gengar ex', expandedPool, realCard(expanded, 'sv05-104')],
    ['Standard Raging Bolt ex', standardPool, realCard(standard, 'svp-145')], // a lone Basic
    ['Standard Mega Absol ex', standardPool, realCard(standard, 'me01-086')], // a lone Basic
  ] as const;

  it.each(cases)('%s: 12–20 Pokémon, 30–38 Trainers, 8–14 Energy, legal', (_name, pool, card) => {
    const deck = buildDeck(card, pool)!;
    const { pokemon, trainers, energy } = shape(deck);
    expect(total(deck.cards)).toBe(DECK_SIZE);
    expect(deck.violations).toEqual([]);
    expect(pokemon).toBeGreaterThanOrEqual(12);
    expect(pokemon).toBeLessThanOrEqual(20);
    expect(trainers).toBeGreaterThanOrEqual(30);
    expect(trainers).toBeLessThanOrEqual(38);
    expect(energy).toBeGreaterThanOrEqual(8);
    expect(energy).toBeLessThanOrEqual(14);
  });

  it('spreads leftover Trainer slots across roles', () => {
    const deck = buildDeck(realCard(expanded, 'sv04-070'), expandedPool)!; // Iron Hands ex
    const search = total(deck.cards.filter((c) => c.slot === 'pokemonSearch'));
    // Target 7, one overflow name (4), one top-up copy: not the old 27.
    expect(search).toBeLessThanOrEqual(12);
    for (const role of ['recovery', 'energySearch'] as const) {
      expect(
        deck.cards.some((c) => c.slot === role),
        role,
      ).toBe(true);
    }
  });

  it('gives a lone Basic attacker partner attackers of its Energy types', () => {
    // Raging Bolt ex alone is 4 cards; with 3 support picks the list had 7
    // Pokémon and ran 15 Energy to make up the rest.
    const deck = buildDeck(realCard(standard, 'svp-145'), standardPool)!;
    const partners = deck.cards.filter((c) => c.slot === 'partner');
    expect(partners.length).toBeGreaterThan(0);
    for (const c of partners) {
      expect(c.card.stage, c.card.name).toBe('Basic');
      expect(['Lightning', 'Fighting'], c.card.name).toContain(c.card.types?.[0]);
      expect(c.count, c.card.name).toBeGreaterThanOrEqual(2);
    }
    expect(shape(deck).pokemon).toBeGreaterThanOrEqual(12);
    expect(deck.violations).toEqual([]);
  });

  it('adds no partners to a list that already has a dozen Pokémon', () => {
    const deck = buildDeck(realCard(standard, 'sv05-104'), standardPool)!; // Gengar ex: 9-card line
    expect(deck.cards.some((c) => c.slot === 'partner')).toBe(false);
  });
});

describe('splitEnergy', () => {
  it("shares by the attack's cost, the most needed type first", () => {
    const cost = new Map([
      ['Fighting', 2],
      ['Fire', 1],
    ]);
    expect(splitEnergy(12, ['Fighting', 'Fire'], cost)).toEqual([8, 4]);
    expect(splitEnergy(10, ['Fighting', 'Fire'], cost)).toEqual([7, 3]);
    expect(splitEnergy(10, ['Lightning'], new Map())).toEqual([10]); // a Colorless-only attack
  });
});

describe('buildDeck — Energy types', () => {
  const catalog = testCatalog('standard');
  const pool = buildPool(catalog, 'standard');
  const energy = (id: string) => {
    const deck = buildDeck(realCard(catalog, id), pool)!;
    expect(total(deck.cards)).toBe(DECK_SIZE);
    expect(deck.violations).toEqual([]);
    return deck.cards
      .filter((c) => c.slot === 'energy')
      .map((c) => `${c.count} ${c.card.name.replace(/^Basic /, '')}`);
  };

  it.each([
    ['Dragapult ex, {R}{P}', 'sv06-130', ['5 Fire Energy', '5 Psychic Energy']],
    [
      // {L} pays for its other attack too, so it comes first.
      'Jolteon ex, {R}{W}{L}',
      'sv08.5-030',
      ['4 Lightning Energy', '4 Fire Energy', '4 Water Energy'],
    ],
  ])('runs every type the best attack costs: %s', (_name, id, expected) => {
    expect(energy(id)).toEqual(expected);
  });

  it('gives every Standard attacker the types its best attack costs', () => {
    const short: string[] = [];
    for (const card of attackerCandidates(pool)) {
      const deck = buildDeck(card, pool);
      if (!deck) continue;
      const cost = new Set(bestAttack(card)!.cost.filter((t) => pool.basicEnergy.has(t)));
      const run = new Set(deck.cards.filter((c) => c.slot === 'energy').map((c) => c.card));
      if ([...cost].some((t) => !run.has(pool.basicEnergy.get(t)!))) short.push(card.name);
    }
    expect(short).toEqual([]);
  });
});

describe('buildDeck — support Pokémon outside GLC', () => {
  const standard = testCatalog('standard');
  const standardPool = buildPool(standard, 'standard');
  const support = (deck: NonNullable<ReturnType<typeof buildDeck>>) =>
    deck.cards.filter((c) => c.slot === 'support');

  it('adds single copies of Basic Pokémon whose abilities do a job', () => {
    const deck = buildDeck(realCard(standard, 'sv05-104'), standardPool)!; // Gengar ex
    const picked = support(deck);
    expect(picked.length).toBeGreaterThan(0);
    for (const c of picked) {
      expect(c.count, c.card.name).toBe(1);
      expect(c.card.stage, c.card.name).toBe('Basic');
      expect(c.card.abilities?.length, c.card.name).toBeGreaterThan(0);
    }
    // Flip the Script: "…you may draw 3 cards."
    expect(picked.map((c) => c.card.name)).toContain('Fezandipiti ex');
    expect(total(deck.cards)).toBe(DECK_SIZE);
    expect(deck.violations).toEqual([]);
  });

  it('skips abilities that need named partners or power only themselves', () => {
    const lucario = standardPool.pokemonByName.get('Mega Lucario ex')!.at(-1)!; // a Fighting deck
    const names = support(buildDeck(lucario, standardPool)!).map((c) => c.card.name);
    expect(names).not.toContain('Lunatone'); // "if you have Solrock in play"
    expect(names).not.toContain('Bloodmoon Ursaluna'); // attaches "to this Pokémon"
    expect(names).not.toContain("Team Rocket's Koffing"); // only finds "Koffing"
  });

  const expanded = testCatalog('expanded');
  const expandedPool = buildPool(expanded, 'expanded');

  it('keeps an ability tied to one Energy type to decks that run it', () => {
    const koko = 'Tapu Koko ◇'; // "attach a Lightning Energy card…" (sm9-51)
    const lightning = buildDeck(realCard(expanded, 'sv04-070'), expandedPool)!; // Iron Hands ex
    const darkness = buildDeck(realCard(expanded, 'sv05-104'), expandedPool)!; // Gengar ex
    expect(lightning.energyTypes).toEqual(['Lightning']);
    expect(support(lightning).map((c) => c.card.name)).toContain(koko);
    expect(support(darkness).map((c) => c.card.name)).not.toContain(koko);
    expect(lightning.violations).toEqual([]);
  });

  it('runs one Radiant Pokémon even when the player owns two', () => {
    const owned = summarizeOwned(
      [
        { card: realCard(expanded, 'swsh10-046'), count: 1 }, // Radiant Greninja
        { card: realCard(expanded, 'swsh10.5-004'), count: 1 }, // Radiant Venusaur
      ],
      expandedPool.energyTypes,
    );
    const deck = buildDeck(realCard(expanded, 'sv05-104'), expandedPool, { owned })!;
    const radiants = support(deck).filter((c) => c.card.name.startsWith('Radiant '));
    expect(radiants).toHaveLength(1);
    expect(radiants[0]!.owned).toBe(1); // the owned one comes first
    expect(deck.violations).toEqual([]);
  });
});

describe('buildDeck — Gym Leader Challenge', () => {
  const catalog = testCatalog('glc');
  const pool = buildPool(catalog, 'glc');

  it('builds a singleton, single-type list', () => {
    const deck = buildDeck(realCard(catalog, 'svp-089'), pool)!; // Feraligatr
    expect(deck.violations).toEqual([]);
    expect(total(deck.cards)).toBe(DECK_SIZE);
    for (const c of deck.cards) if (c.slot !== 'energy') expect(c.count, c.card.name).toBe(1);
  });

  it('refuses a rule-box attacker', () => {
    expect(buildDeck(realCard(catalog, 'sv05-104'), pool)).toBeNull(); // Gengar ex
  });
});

// buildDeck works out each pool's card-only facts once and reuses them for every
// attacker (recommendDecks builds hundreds of decks per collection). A build must
// come out the same whatever the pool built before it, owned cards or not.
describe('buildDeck — reused pool work', () => {
  it.each(['standard', 'glc'] as const)('builds the same list in a used pool (%s)', (format) => {
    const catalog = testCatalog(format);
    // Feraligatr in GLC, Gengar ex in Standard.
    const attacker = realCard(catalog, format === 'glc' ? 'svp-089' : 'sv05-104');
    const owned = summarizeOwned(
      [
        { card: realCard(catalog, 'sv05-104'), count: 2 }, // Gengar ex
        { card: realCard(catalog, 'svp-089'), count: 1 }, // Feraligatr
        { card: realCard(catalog, 'sv05-144'), count: 4 }, // Buddy-Buddy Poffin
      ],
      buildPool(catalog, format).energyTypes,
    );
    const fresh = (options = {}) => buildDeck(attacker, buildPool(catalog, format), options);

    const used = buildPool(catalog, format);
    const others = [...used.pokemonByName.values()].map((prints) => prints.at(-1)!).slice(0, 150);
    for (const card of others) {
      buildDeck(card, used, { owned });
      buildDeck(card, used);
    }
    expect(buildDeck(attacker, used)).toEqual(fresh());
    expect(buildDeck(attacker, used, { owned })).toEqual(fresh({ owned }));
  });
});
