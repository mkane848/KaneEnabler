/**
 * Regression suite over the hand-traced corpus in __fixtures__/decks/ — the
 * "intended end state" its README names, planned in docs/signals-rework.md
 * (Verification, item 4).
 *
 * Every assertion here is one the engine meets today, checked against the
 * seeded database before it was written down (owner decision, 2026-12-04:
 * encode only what passes). The expectations it does *not* yet meet are
 * listed as open follow-ups in signals-rework.md rather than pinned as
 * failures — promote one into this file when the engine earns it.
 *
 * Needs a seeded data/cards.sqlite, so it skips itself elsewhere, like the
 * other *.integration.test.ts suites; scryfall-fetch-check.yml runs it after
 * prepare-data.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findCardsByNames, findSignalsByOracleIds, isSeeded } from '../db';
import { analyzeDeck, type DeckTheme } from './deckAnalysis';
import { partitionSubmittedCards } from './legality';
import { parseCardList } from './parseList';
import { loadCommanderPool, rankCommanders, type CommanderPool } from './rankCommanders';
import type { Role, SignalMatch } from './signals';
import { applySingletonLimits } from './singleton';
import type { OwnedCard } from './synergy';

const DECKS = path.join(__dirname, '__fixtures__', 'decks');
const FILES = readdirSync(DECKS)
  .filter((f) => f.endsWith('.txt'))
  .map((f) => f.replace(/\.txt$/, ''))
  .sort();

interface LoadedDeck {
  owned: OwnedCard[];
  notFound: string[];
  signals: Map<string, SignalMatch[]>;
  themes: DeckTheme[];
}

const cache = new Map<string, LoadedDeck>();

/** The same parse → resolve → singleton → analyze path POST /api/recommend takes. */
function load(deck: string): LoadedDeck {
  const hit = cache.get(deck);
  if (hit) return hit;
  const parsed = parseCardList(readFileSync(path.join(DECKS, `${deck}.txt`), 'utf8'));
  const { submitted, notFound } = partitionSubmittedCards(
    parsed,
    findCardsByNames(parsed.map((p) => p.name)),
  );
  const { owned } = applySingletonLimits(submitted);
  const signals = findSignalsByOracleIds(owned.map((e) => e.row.oracle_id));
  const loaded = { owned, notFound, signals, themes: analyzeDeck(owned, signals).themes };
  cache.set(deck, loaded);
  return loaded;
}

const themeKey = (t: DeckTheme) => (t.qualifier ? `${t.archetype}:${t.qualifier}` : t.archetype);
const themes = (deck: string) => load(deck).themes.map(themeKey);
const topTheme = (deck: string) => themes(deck)[0];

/** Roles a named card plays in one archetype (any qualifier unless given). */
function rolesOf(deck: string, cardName: string, archetype: string, qualifier?: string): Role[] {
  const d = load(deck);
  const matches = d.owned.filter((e) => e.row.name.startsWith(cardName));
  // A prefix that matched nothing, or two different cards, is a broken test
  // rather than a finding about the engine.
  expect(
    matches.map((e) => e.row.name),
    `${cardName} in ${deck}`,
  ).toHaveLength(1);
  const [entry] = matches;
  return (d.signals.get(entry!.row.oracle_id) ?? [])
    .filter(
      (s) => s.archetype === archetype && (qualifier === undefined || s.qualifier === qualifier),
    )
    .flatMap((s) => s.roles);
}

let pool: CommanderPool | undefined;
function suggestedFor99(deck: string, commander: string): boolean {
  pool ??= loadCommanderPool();
  const ninetyNine = load(deck).owned.filter((e) => e.row.name !== commander);
  return rankCommanders(ninetyNine, pool).selected.some((s) =>
    s.cards.some((c) => c.name === commander),
  );
}

describe.skipIf(!isSeeded)('hand-traced corpus — real seeded database', () => {
  describe('every deck', () => {
    it.each(FILES)('%s resolves every card and forms at least one theme', (deck) => {
      const d = load(deck);
      // Diacritic-free spellings ("Troll of Khazad-dum") used to fall
      // through here — see cardNames.ts's nameAliasEntries.
      expect(d.notFound).toEqual([]);
      expect(d.themes.length).toBeGreaterThan(0);
    });
  });

  it('obeka produces signals, leads with Temporary Effects, and is suggested for her own 99', () => {
    expect(topTheme('obeka')).toBe('temporaryEffects');
    for (const card of ['Obeka, Brute Chronologist', 'Sundial of the Infinite', 'Glorious End']) {
      expect(rolesOf('obeka', card, 'temporaryEffects')).toContain('enables');
    }
    expect(suggestedFor99('obeka', 'Obeka, Brute Chronologist')).toBe(true);
  });

  it('trazyn has no phantom Aristocrats, Voltron or Necron Kindred theme', () => {
    const t = themes('trazyn');
    expect(t).not.toContain('aristocrats');
    expect(t).not.toContain('voltron');
    expect(t).not.toContain('kindred:Necron');
    expect(rolesOf('trazyn', 'Psychomancer', 'aristocrats')).toContain('rewards');
    for (const card of ['Buried Alive', 'Unmarked Grave', 'Disciples of Gix']) {
      expect(rolesOf('trazyn', card, 'selfMill')).toContain('produces');
    }
  });

  it('kalamax reports Copy and Burn, not Lands Matter or +1/+1 Counters', () => {
    const t = themes('kalamax');
    expect(t).toContain('copyEffects:Instant');
    expect(t).toContain('burn');
    expect(t).not.toContain('landsMatter');
    expect(t).not.toContain('counters:+1/+1');
  });

  it('miles leads with Vehicles', () => {
    expect(topTheme('miles')).toBe('artifacts:Vehicle');
  });

  it("first-sliver's Sliver theme has slots, cites Herald's Horn and Realmwalker, and no phantom Go-Wide", () => {
    const sliver = load('first-sliver').themes.find(
      (t) => t.archetype === 'kindred' && t.qualifier === 'Sliver',
    );
    expect(sliver?.slots.length).toBeGreaterThan(0);
    const cited = sliver?.cards.map((c) => c.name) ?? [];
    expect(cited).toContain("Herald's Horn");
    expect(cited).toContain('Realmwalker');
    expect(themes('first-sliver')).not.toContain('goWide');
  });

  it('wilhelt: the commander and the real outlets consume; edicts do not', () => {
    for (const card of ['Wilhelt, the Rotcleaver', 'Plumb the Forbidden', 'Overcharged Amalgam']) {
      expect(rolesOf('wilhelt', card, 'aristocrats')).toContain('consumes');
    }
    for (const card of ['Fleshbag Marauder', 'Accursed Marauder']) {
      expect(rolesOf('wilhelt', card, 'aristocrats')).toEqual([]);
    }
    for (const card of ['Gleaming Overseer', 'Eternal Skylord']) {
      expect(rolesOf('wilhelt', card, 'kindred', 'Zombie')).toContain('rewards');
    }
  });

  it('sophia: Hardened Scales amplifies, the counter payoffs reward, Sophia does not consume Dogs', () => {
    expect(rolesOf('sophia', 'Hardened Scales', 'counters')).toContain('amplifies');
    for (const card of ['The Ozolith', 'Herald of Secret Streams', 'Inspiring Call']) {
      expect(rolesOf('sophia', card, 'counters')).toContain('rewards');
    }
    expect(rolesOf('sophia', 'Sophia, Dogged Detective', 'kindred', 'Dog')).not.toContain(
      'consumes',
    );
    expect(themes('sophia')).not.toContain('landsMatter');
  });

  it('bre leads with Lifegain, with real Voltron support', () => {
    expect(topTheme('bre')).toBe('lifegain');
    for (const card of ['Danitha', 'Puresteel Paladin', 'Bruenor', 'Bladehold War-Whip']) {
      expect(rolesOf('bre', card, 'voltron').length).toBeGreaterThan(0);
    }
  });

  it('yshtola has Drain and no Voltron despite four Auras', () => {
    expect(themes('yshtola')).toContain('drain');
    expect(themes('yshtola')).not.toContain('voltron');
  });

  it('krenko counts Goblin sacrifice cards as outlets', () => {
    for (const card of [
      'Goblin Bombardment',
      'Siege-Gang Commander',
      'Arms Dealer',
      'Goblin Grenade',
    ]) {
      expect(rolesOf('krenko', card, 'aristocrats')).toContain('consumes');
    }
  });

  it('sauron shows Amass, and detects The Ring as a game state', () => {
    expect(themes('sauron')).toContain('keywordCare:Amass');
    // Detected on a dozen cards, but since the deck's diacritic names
    // started resolving, stronger Orc/Army/Wraith themes push it past
    // MAX_THEMES — so this pins detection, not a top-eight theme.
    const d = load('sauron');
    const ring = d.owned.filter((e) =>
      (d.signals.get(e.row.oracle_id) ?? []).some(
        (s) => s.archetype === 'gameState' && s.qualifier === 'theRing',
      ),
    );
    expect(ring.length).toBeGreaterThan(0);
  });

  it('morcant registers proliferate and detects -1/-1 counters', () => {
    const d = load('morcant');
    const proliferators = d.owned.filter((e) => /\bproliferate\b/i.test(e.row.oracle_text ?? ''));
    expect(proliferators.length).toBeGreaterThan(0);
    for (const e of proliferators) {
      expect((d.signals.get(e.row.oracle_id) ?? []).some((s) => s.archetype === 'counters')).toBe(
        true,
      );
    }
    const minusOne = d.owned.filter((e) =>
      (d.signals.get(e.row.oracle_id) ?? []).some((s) => s.qualifier === '-1/-1'),
    );
    expect(minusOne.length).toBeGreaterThan(0);
  });

  it('giada has Angel Kindred and Lifegain, and her extra counter is production', () => {
    expect(themes('giada')).toContain('kindred:Angel');
    expect(themes('giada')).toContain('lifegain');
    expect(rolesOf('giada', 'Giada, Font of Hope', 'counters', '+1/+1')).toContain('produces');
  });

  it('shadow has a Treasure theme, with Xorn as an amplifier', () => {
    expect(themes('shadow')).toContain('artifacts:Treasure');
    expect(rolesOf('shadow', 'Xorn', 'artifacts', 'Treasure')).toContain('amplifies');
  });

  it('tenth-doctor-rose-tyler is one commander unit with time counters', () => {
    pool ??= loadCommanderPool();
    const pair = pool.units.find(
      (u) =>
        u.cards.length === 2 &&
        u.cards.some((c) => c.name === 'The Tenth Doctor') &&
        u.cards.some((c) => c.name === 'Rose Tyler'),
    );
    expect(pair).toBeDefined();
    expect(themes('tenth-doctor-rose-tyler')).toContain('counters:time');
  });

  it('radagast is suggested for his own 99, on Creature Variety', () => {
    // Owner's reading of his text (2026-12-05): the deck needs creatures of
    // different types so his dig keeps hitting.
    expect(suggestedFor99('radagast', 'Radagast the Brown')).toBe(true);
  });

  it('trazyn is suggested for his own 99 now that he counts as his own self-mill payoff', () => {
    expect(suggestedFor99('trazyn', 'Trazyn the Infinite')).toBe(true);
  });

  describe('loops (owner, 2026-12-11)', () => {
    const loop = (deck: string, archetype: string) =>
      load(deck).themes.find((t) => t.archetype === archetype);

    it('eirdu assembles a Death Loop: persist and undying, Vizier, free outlets, drains', () => {
      expect(loop('eirdu', 'deathLoop')?.complete).toBe(true);
    });

    it("kalamax assembles a Copy Chain, with Fling and Chandra's Ignition as finishers", () => {
      const chain = loop('kalamax', 'copyLoop');
      expect(chain?.complete).toBe(true);
      expect(chain?.slots.find((s) => s.key === 'finisher')?.cards.map((c) => c.name)).toEqual(
        expect.arrayContaining(['Fling', "Chandra's Ignition"]),
      );
    });

    it('trazyn assembles an Untap Mana Engine through his own Prismatic Gallery', () => {
      const engine = loop('trazyn', 'manaLoop');
      expect(engine?.complete).toBe(true);
      expect(engine?.slots.find((s) => s.key === 'repeater')?.cards.map((c) => c.name)).toEqual(
        expect.arrayContaining(['Trazyn the Infinite', 'Basalt Monolith', 'Staff of Domination']),
      );
    });

    it('wilhelt assembles a Recast Loop: Gravecrawler with Phyrexian Altar', () => {
      // Owner, 2026-12-12. Ashnod's Altar is in the list too, but its
      // colourless mana can't recast Gravecrawler; the loop closes on
      // Phyrexian Altar.
      const recast = loop('wilhelt', 'recastLoop');
      expect(recast?.complete).toBe(true);
      expect(recast?.slots.find((s) => s.key === 'repeater')?.cards.map((c) => c.name)).toContain(
        'Gravecrawler',
      );
      expect(recast?.slots.find((s) => s.key === 'breaker')?.cards.map((c) => c.name)).toContain(
        'Phyrexian Altar',
      );
    });

    it('kalamax is suggested for his own 99', () => {
      expect(suggestedFor99('kalamax', 'Kalamax, the Stormsire')).toBe(true);
    });

    it('eirdu is suggested for her own 99', () => {
      expect(suggestedFor99('eirdu', 'Eirdu, Carrier of Dawn // Isilu, Carrier of Twilight')).toBe(
        true,
      );
    });
  });

  it('captain-howler has a Cycling / Discard theme', () => {
    expect(themes('captain-howler')).toContain('cyclingDiscard');
  });
});
