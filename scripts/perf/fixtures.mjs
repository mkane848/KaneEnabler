// Deterministic test data for the performance scenarios. Generated rather than fetched (hard
// rule 1) and seeded, so every run and both builds in a comparison see exactly the same input.
import { readFileSync } from 'node:fs';

function prng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = 'Ancient Arcane Blazing Bright Captain Clockwork Crimson Doctor Ember Eternal Fading Gallifreyan Gilded Hollow Iron Lost Mirror Patient Quiet Radiant Silent Storm Temporal Timeless Vanishing Wandering'.split(' ');
const SECOND = 'Archive Beacon Chronicle Companion Echo Engine Familiar Gate Herald Keeper Lens Oracle Paradox Pilgrim Relic Rift Sentinel Spire Strider Time Traveler Vault Visions Ward Weaver'.split(' ');
const TYPES = ['Instant', 'Sorcery', 'Creature — Human Wizard', 'Artifact', 'Enchantment', 'Legendary Creature — Time Lord Doctor', 'Enchantment — Saga'];
const COLORS = [['W'], ['U'], ['R'], ['W', 'U'], ['U', 'R'], ['W', 'R'], ['W', 'U', 'R'], []];
const COSTS = ['{1}{W}', '{U}', '{2}{R}', '{1}{W}{U}', '{3}{U}{R}', '{X}{R}', '{4}', '{2}{W}{U}{R}'];

/**
 * A stand-in for time-counters' cards.json: the real one's size (~16k Jeskai cards, a few MB),
 * fields and alphabetical order, so loading, parsing and searching it costs what the real one does.
 */
export function syntheticCatalog(size = 16000) {
  const rand = prng(1963);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const seen = new Map();
  const cards = [];
  for (let i = 0; i < size; i++) {
    const base = `${pick(FIRST)} ${pick(SECOND)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const id = `${i.toString(16).padStart(8, '0')}-perf-${(i * 7919).toString(16).padStart(6, '0')}`;
    const card = {
      id,
      name: n === 1 ? base : `${base} ${n}`,
      typeLine: pick(TYPES),
      manaCost: pick(COSTS),
      colorIdentity: pick(COLORS),
      imageSmall: `https://cards.scryfall.io/small/front/${id[0]}/${id[1]}/${id}.jpg`,
      artist: `${pick(FIRST)} ${pick(SECOND)}`,
    };
    // About 1 card in 20 carries a time-counter mechanic, as in the real catalog.
    if (rand() < 0.05) card.oracleText = `Suspend ${1 + Math.floor(rand() * 6)}—${card.manaCost}`;
    cards.push(card);
  }
  return cards.sort((a, b) => a.name.localeCompare(b.name));
}

/** A mid-game board: `count` suspended cards at mixed counts, some about to resolve. */
export function savedGame(count = 40) {
  const rand = prng(2005);
  const cards = Array.from({ length: count }, (_, i) => {
    const start = 1 + Math.floor(rand() * 8);
    return {
      instanceId: `perf-${i}`,
      cardId: `perf-card-${i}`,
      name: `${FIRST[i % FIRST.length]} ${SECOND[(i * 7) % SECOND.length]}`,
      mechanic: 'suspend',
      count: Math.max(1, start - Math.floor(rand() * start)),
      startingCount: start,
      direction: 'decrement',
      autoAdjust: true,
      resolveNote: 'Cast it without paying its mana cost.',
      turnAdded: 1,
    };
  });
  return { turn: 6, cards, log: [], commanders: undefined };
}

/** A pasted collection of real card names from the committed TCGdex snapshot, one per line. */
export function pokemonCollection(seriesFile, lines = 120) {
  const cards = JSON.parse(readFileSync(seriesFile, 'utf8'));
  const names = [...new Set(cards.map((c) => c.name))];
  const rand = prng(1996);
  return Array.from({ length: Math.min(lines, names.length) }, (_, i) => {
    return `${1 + Math.floor(rand() * 4)} ${names[(i * 13) % names.length]}`;
  }).join('\n');
}
