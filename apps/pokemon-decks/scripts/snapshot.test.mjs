/** @vitest-environment node */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildSnapshot,
  imageBase,
  isoSeconds,
  trimCard,
  UNLISTED_IMAGE_SETS,
} from './snapshot.mjs';

const serie = { id: 'sv', name: { en: 'Scarlet & Violet' } };
const set = {
  id: 'sv10',
  name: { en: 'Destined Rivals' },
  serie,
  releaseDate: '2025-05-30',
  abbreviations: { official: 'DRI', fr: 'RVD' },
  cardCount: { official: 182 },
};

/** A trimmed-down copy of TCGdex's Yanmega ex (sv10). */
const yanmega = {
  name: { en: 'Yanmega ex', fr: 'Yanmega-ex' },
  suffix: 'ex',
  rarity: 'Double rare',
  category: 'Pokemon',
  hp: 280,
  types: ['Grass'],
  evolveFrom: { en: 'Yanma', fr: 'Yanma' },
  stage: 'Stage1',
  abilities: [
    {
      type: 'Ability',
      name: { en: 'Buzzing Boost' },
      effect: {
        en: 'Once during your turn, when this Pokémon moves from your Bench to the Active Spot, you may search your deck for up to 3 Basic {G} Energy cards and attach them to this Pokémon. Then, shuffle your deck.',
      },
    },
  ],
  illustrator: 'takuyoa',
  variants: [{ type: 'holo' }],
  regulationMark: 'I',
};

describe('trimCard', () => {
  it('keeps English text and the fields the app reads, and drops the rest', () => {
    expect(trimCard({ serie, set, localId: '003', card: yanmega })).toEqual({
      id: 'sv10-003',
      setId: 'sv10',
      localId: '003',
      name: 'Yanmega ex',
      category: 'Pokemon',
      weaknesses: [],
      resistances: [],
      rarity: 'Double rare',
      stage: 'Stage1',
      suffix: 'ex',
      hp: 280,
      types: ['Grass'],
      evolveFrom: 'Yanma',
      abilities: [
        {
          type: 'Ability',
          name: 'Buzzing Boost',
          effect: yanmega.abilities[0].effect.en,
        },
      ],
      regulationMark: 'I',
    });
  });

  it('skips cards with no English printing', () => {
    expect(trimCard({ serie, set, localId: '1', card: { name: { fr: 'Balignon' } } })).toBeNull();
  });

  it('normalises the stray lowercase and "None" regulation marks', () => {
    const mark = (regulationMark) =>
      trimCard({ serie, set, localId: '1', card: { name: { en: 'X' }, regulationMark } })
        ?.regulationMark;
    expect(mark('j')).toBe('J');
    expect(mark('None')).toBeUndefined();
  });

  it('keeps damage as printed text', () => {
    const card = {
      name: { en: 'X' },
      attacks: [
        { name: { en: 'A' }, cost: ['Fire'], damage: 30 },
        { name: { en: 'B' }, cost: [], damage: '30+', effect: { en: 'Flip a coin.' } },
      ],
    };
    expect(trimCard({ serie, set, localId: '1', card })?.attacks).toEqual([
      { name: 'A', cost: ['Fire'], damage: '30' },
      { name: 'B', cost: [], damage: '30+', effect: 'Flip a coin.' },
    ]);
  });
});

// TCGdex's raw English text for these cards, as committed before the snapshot
// stripped its markup (tcgdex@f4c5c75).
describe('trimCard markup', () => {
  const attack = (effect) =>
    trimCard({
      serie,
      set,
      localId: '1',
      card: { name: { en: 'X' }, attacks: [{ name: { en: 'A' }, effect: { en: effect } }] },
    })?.attacks?.[0]?.effect;

  it('unwraps a <p> around a whole ability (me06-115 Azurill, Bouncy-Bounce Charge)', () => {
    const card = {
      name: { en: 'Azurill' },
      abilities: [
        {
          type: 'Ability',
          name: { en: 'Bouncy-Bounce Charge' },
          effect: {
            en: '<p>Search your deck for an Energy card and attach it to 1 of your Benched Pokémon. Then, shuffle your deck.</p>',
          },
        },
      ],
    };
    expect(trimCard({ serie, set, localId: '1', card })?.abilities?.[0]?.effect).toBe(
      'Search your deck for an Energy card and attach it to 1 of your Benched Pokémon. Then, shuffle your deck.',
    );
  });

  it('unwraps <em> (mep-113 Enamorus, Rising Heart)', () => {
    expect(
      attack(
        "If your opponent's Active Pokémon is a Pokémon <em>ex</em>, this attack does 100 more damage.",
      ),
    ).toBe("If your opponent's Active Pokémon is a Pokémon ex, this attack does 100 more damage.");
  });

  it('unwraps nested <em> (30th-c-008 Pikachu & Zekrom GX, Tag Bolt GX)', () => {
    expect(
      attack(
        'If this Pokémon has at least 3 extra <span class="energy-symbol Lightning" title="Lightning">Lightning</span> Energy attached to it <em>(in addition to this attack\'s cost)</em>, this attack does 170 damage to 1 of your opponent\'s Benched Pokémon. <em>(Don\'t apply Weakness and Resistance for Benched Pokémon.) (You can\'t use more than 1 <em>GX</em> attack in a game.)</em>',
      ),
    ).toBe(
      "If this Pokémon has at least 3 extra Lightning Energy attached to it (in addition to this attack's cost), this attack does 170 damage to 1 of your opponent's Benched Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.) (You can't use more than 1 GX attack in a game.)",
    );
  });

  it("turns an energy-symbol span into the type's word, as the same sets spell it untagged (30th-014 Reshiram, 30th-121 Lugia)", () => {
    expect(
      attack(
        'If this Pokémon has any <span class="energy-symbol Lightning" title="Lightning">Lightning</span> Energy attached, this attack does 80 more damage.',
      ),
    ).toBe('If this Pokémon has any Lightning Energy attached, this attack does 80 more damage.');
    expect(
      attack(
        'Discard a <span class="energy-symbol Fire" title="Fire">Fire</span> Energy, a <span class="energy-symbol Water" title="Water">Water</span> Energy, and a <span class="energy-symbol Lightning" title="Lightning">Lightning</span> Energy from this Pokémon.',
      ),
    ).toBe('Discard a Fire Energy, a Water Energy, and a Lightning Energy from this Pokémon.');
  });

  it('collapses whitespace inside marked-up text as HTML would (30th-c-004 Genesect EX, Megalo Cannon)', () => {
    expect(
      attack(
        "Does 20 damage to 1 of your opponent's Benched Pokémon. <em>\t   (Don't apply Weakness and Resistance for Benched Pokémon.)</em>",
      ),
    ).toBe(
      "Does 20 damage to 1 of your opponent's Benched Pokémon. (Don't apply Weakness and Resistance for Benched Pokémon.)",
    );
  });

  it('leaves text without markup exactly as TCGdex wrote it', () => {
    const text = 'Flip a coin.\tIf heads,  this attack does 30 more damage.\n\nThen, shuffle.';
    expect(attack(text)).toBe(text);
  });

  it('converts a Trainer effect too, and leaves an unknown tag for the committed-data check', () => {
    const card = {
      name: { en: 'X' },
      category: 'Trainer',
      effect: { en: '<p>Draw <b>3</b> cards.</p>' },
    };
    expect(trimCard({ serie, set, localId: '1', card })?.effect).toBe('Draw <b>3</b> cards.');
  });
});

describe('the committed snapshot', () => {
  const dir = fileURLToPath(new URL('../public/data/series/', import.meta.url));

  it('has no markup left in any effect text', () => {
    const marked = [];
    for (const file of readdirSync(dir)) {
      for (const card of JSON.parse(readFileSync(path.join(dir, file), 'utf8'))) {
        const effects = [
          card.effect,
          ...(card.abilities ?? []).map((a) => a.effect),
          ...(card.attacks ?? []).map((a) => a.effect),
        ];
        if (effects.some((e) => e?.includes('<'))) marked.push(card.id);
      }
    }
    expect(marked).toEqual([]);
  });
});

describe('imageBase', () => {
  // Shape of assets.tcgdex.net/datas.json: language → series → set → localId → hash.
  const manifest = { en: { sv: { sv10: { '003': 'a1b2' } } } };

  it("builds TCGdex's image base URL for a card the manifest lists", () => {
    expect(imageBase({ serie, set, localId: '003', card: {} }, manifest)).toBe(
      'https://assets.tcgdex.net/en/sv/sv10/003',
    );
  });

  it('gives no image for a card the manifest leaves out, or without a manifest', () => {
    expect(imageBase({ serie, set, localId: '004', card: {} }, manifest)).toBeUndefined();
    expect(imageBase({ serie, set, localId: '003', card: {} }, undefined)).toBeUndefined();
  });

  it("follows TCGdex's compiler for the sets it exempts from the manifest", () => {
    expect([...UNLISTED_IMAGE_SETS].sort()).toEqual(['30th', 'me06']);
    const me06 = { id: 'me06', name: { en: 'Delta Reign' }, serie: { id: 'me' } };
    expect(imageBase({ serie: { id: 'me' }, set: me06, localId: '001', card: {} }, {})).toBe(
      'https://assets.tcgdex.net/en/me/me06/001',
    );
  });

  it('carries through trimCard', () => {
    expect(trimCard({ serie, set, localId: '003', card: yanmega }, manifest)?.image).toBe(
      'https://assets.tcgdex.net/en/sv/sv10/003',
    );
  });
});

describe('buildSnapshot', () => {
  const raw = (localId, extra = {}) => ({
    serie,
    set,
    localId,
    card: { name: { en: `Card ${localId}` }, category: 'Trainer', ...extra },
  });
  const legals = {
    standard: {
      includes: { series: [], sets: [], regulationMark: ['H', 'I', 'J'] },
      excludes: { sets: [], cards: [] },
    },
    expanded: {
      includes: { series: ['bw', 'sv'], sets: [], regulationMark: [] },
      excludes: { sets: [], cards: ['bw3-67'] },
    },
  };
  const source = { repo: 'r', commit: 'abc', committedAt: '2026-11-24T15:01:10Z' };

  it('groups by series in numeric localId order, with the PTCGL set code and marks per series', () => {
    const { index, series } = buildSnapshot(
      [
        raw('10', { regulationMark: 'I' }),
        raw('9'),
        raw('TG01'),
        raw('2', { regulationMark: 'H' }),
      ],
      legals,
      source,
    );
    expect(series.get('sv')?.map((c) => c.localId)).toEqual(['2', '9', '10', 'TG01']);
    expect(index.cardCount).toBe(4);
    expect(index.sets).toEqual([
      {
        id: 'sv10',
        name: 'Destined Rivals',
        serieId: 'sv',
        code: 'DRI',
        releaseDate: '2025-05-30',
        official: 182,
      },
    ]);
    expect(index.series).toEqual([
      { id: 'sv', name: 'Scarlet & Violet', cardCount: 4, regulationMarks: ['H', 'I'] },
    ]);
    expect(index.legality.standard.includes.regulationMarks).toEqual(['H', 'I', 'J']);
    expect(index.legality.expanded.excludes.cards).toEqual(['bw3-67']);
  });

  it('is deterministic: the same input always produces the same output', () => {
    const cards = [raw('3'), raw('1'), raw('2')];
    const a = buildSnapshot(cards, legals, source);
    const b = buildSnapshot([...cards].reverse(), legals, source);
    expect(JSON.stringify([a.index, [...a.series]])).toBe(JSON.stringify([b.index, [...b.series]]));
  });
});

describe('isoSeconds', () => {
  it('renders a commit time the same way on every machine', () => {
    // 1795532470 is TCGdex f4c5c75's %ct — the vendored snapshot's commit.
    expect(isoSeconds(1795532470)).toBe('2026-11-24T15:01:10Z');
  });
});

it('keeps printed modifiers and distinguishes missing information from no resistance', () => {
  const weaknesses = [{ type: 'Fire', value: '×2' }];
  const project = (values) =>
    trimCard({ serie, set, localId: '003', card: { ...yanmega, weaknesses: values } });
  expect(project(weaknesses)).toMatchObject({ weaknesses, resistances: [] });
  expect(project([{ type: 'Fire' }])?.weaknesses).toBeUndefined();
});
