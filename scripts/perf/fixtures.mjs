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

const THEMES = ['tokens', 'counters', 'spellslinger', 'artifacts', 'graveyard', 'lifegain', 'blink', 'voltron'];
const KINDRED = ['Human', 'Wizard', 'Elf', 'Goblin', 'Dragon', 'Zombie', 'Soldier', 'Spirit'];
const KEYWORDS = ['Flying', 'Lifelink', 'Haste', 'Trample', 'Deathtouch', 'Ward'];
const WUBRG = ['W', 'U', 'B', 'R', 'G'];

const card = (name, i) => ({
  name,
  quantity: 1,
  typeLine: TYPES[i % TYPES.length],
  isGameChanger: i % 17 === 0,
  manaValue: i % 7,
  manaCost: COSTS[i % COSTS.length],
  imageUri: null,
  backImageUri: null,
  backName: null,
  scryfallUri: null,
});

/**
 * A stand-in for POST /api/recommend's reply, in its wire shape (`cardIndex` plus positions), sized
 * like the measured list that client/src/types/index.ts cites: ~26k citations of the pasted cards
 * spread over a few hundred commanders. Built here because the real one needs the Scryfall database.
 */
export function recommenderResponse({ listSize = 60, commanders = 400, alsoPlayable = 24 } = {}) {
  const rand = prng(1993);
  const names = Array.from(
    { length: listSize },
    (_, i) => `${FIRST[i % FIRST.length]} ${SECOND[(i * 7 + 3) % SECOND.length]} ${i}`,
  );
  const cardIndex = names.map(card);
  const cite = (n) => Array.from({ length: n }, () => Math.floor(rand() * listSize));
  const suggestion = (i) => {
    const colors = WUBRG.filter(() => rand() < 0.45);
    const themes = [0, 1, 2].map((k) => THEMES[(i + k * 3) % THEMES.length]);
    const commander = {
      ...card(`${FIRST[(i * 5) % FIRST.length]} ${SECOND[(i * 11) % SECOND.length]}, the ${i}th`, i),
      oracleId: `perf-commander-${i}`,
      colorIdentity: colors,
      typeLine: 'Legendary Creature — Human Wizard',
      oracleText: 'Whenever you cast a noncreature spell, create a 1/1 token.',
      power: '2',
      toughness: '3',
    };
    return {
      unitId: commander.oracleId,
      cards: [commander],
      colorIdentity: colors,
      score: Math.round(1000 - i * 2 - rand() * 2),
      evidence: i < 200 ? 'strong' : 'moderate',
      matchedThemes: themes,
      matchedCreatureTypes: [KINDRED[i % KINDRED.length]],
      matchedKeywords: [KEYWORDS[i % KEYWORDS.length]],
      includedCardCount: 30 + (i % 25),
      poolSize: 30 + (i % 25),
      themeSupport: themes.map((key) => ({
        key,
        label: key,
        description: `Plays into ${key}.`,
        cards: cite(15),
        archetype: key,
        archetypeLabel: key,
        points: 10,
      })),
      kindredSupport: [{ type: KINDRED[i % KINDRED.length], cards: cite(10), points: 5 }],
      keywordSupport: [{ keyword: KEYWORDS[i % KEYWORDS.length], cards: cite(10), points: 3 }],
      gameChangerCards: cite(i % 3),
      gameChangerCount: i % 3,
      bracket: { label: 'Upgraded', range: 'Bracket 3', note: '' },
    };
  };
  const slotCard = (i) => ({ ...card(names[i % listSize], i), roles: ['is'] });
  return {
    totalParsed: listSize,
    totalMatched: listSize,
    ignoredCopies: 0,
    notFound: [],
    banned: [],
    weakMatchesOnly: false,
    deck: {
      themes: THEMES.slice(0, 6).map((key, t) => ({
        archetype: key,
        label: key,
        description: `Plays into ${key}.`,
        cardCount: 12,
        cards: Array.from({ length: 12 }, (_, i) => slotCard(t * 7 + i)),
        slots: [0, 1, 2].map((s) => ({
          key: `${key}-${s}`,
          label: `Step ${s + 1}`,
          description: '',
          cards: Array.from({ length: 4 }, (_, i) => slotCard(t + s * 4 + i)),
          suggestions: [],
          minimum: 2,
          filled: s < 2,
          commonlyMissing: s === 2,
          optional: false,
        })),
        complete: t % 2 === 0,
      })),
      functions: ['ramp', 'draw', 'removal'].map((group, g) => ({
        group,
        label: group,
        count: 8,
        functions: [
          {
            key: group,
            label: group,
            cards: Array.from({ length: 8 }, (_, i) => card(names[(g * 8 + i) % listSize], i)),
          },
        ],
      })),
    },
    cardIndex,
    suggestions: Array.from({ length: commanders }, (_, i) => suggestion(i)),
    alsoPlayable: Array.from({ length: alsoPlayable }, (_, i) => ({
      ...suggestion(commanders + i),
      evidence: 'thin',
      coverageReason: i % 2 ? 'owned' : 'covers',
      coveredCards: cite(4),
    })),
    names,
  };
}

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/**
 * A signed-in visitor of the perf build's placeholder Supabase project (build.mjs): the session
 * supabase-js keeps in localStorage, and the rows and resolved cards their profile page reads. The
 * session is a day from expiry, so the client never tries to refresh it, and the token is never
 * checked by anything but the page's own route handler.
 */
export function signedInProfile({ cards = 40, combos = 8, pokemon = 12 } = {}) {
  const rand = prng(2005);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const userId = '00000000-0000-4000-8000-000000000001';
  const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'perf@example.invalid' };
  const expiresAt = Math.floor(Date.now() / 1000) + 86400;
  const session = {
    access_token: `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: userId, exp: expiresAt, role: 'authenticated' })}.perf`,
    refresh_token: 'perf-refresh',
    token_type: 'bearer',
    expires_in: 86400,
    expires_at: expiresAt,
    user,
  };
  const created = '2026-12-01T00:00:00Z';
  const sentiment = (i) => (i % 4 === 3 ? 'dislike' : 'like');
  const oracleIds = Array.from({ length: cards }, (_, i) => `${i.toString(16).padStart(8, '0')}-perf-oracle`);
  return {
    // supabase-js names its storage key after the project host's first label: 127.0.0.1 -> "127".
    session: ['sb-127-auth-token', JSON.stringify(session)],
    tables: {
      card_preferences: oracleIds.map((oracleId, i) => ({
        id: `card-${i}`, user_id: userId, oracle_id: oracleId, sentiment: sentiment(i),
        tags: i % 5 === 0 ? ['jank'] : [], note: null, created_at: created,
      })),
      combo_preferences: Array.from({ length: combos }, (_, i) => ({
        id: `combo-${i}`, user_id: userId, combo_key: `perf-combo-${i}`, sentiment: sentiment(i), spellbook_id: null,
        snapshot: { permalink: null, cards: [`${pick(FIRST)} ${pick(SECOND)}`, `${pick(FIRST)} ${pick(SECOND)}`], produces: ['Infinite mana'], description: null },
        fetched_at: created, created_at: created,
      })),
      ptcg_card_preferences: Array.from({ length: pokemon }, (_, i) => ({
        id: `ptcg-${i}`, user_id: userId, card_name: `${pick(FIRST)} ${pick(SECOND)} ${i}`, sentiment: sentiment(i),
        tags: [], note: null, created_at: created,
      })),
    },
    // What the recommender's /api/cards answers for those ids. No images: nothing would load them.
    cards: oracleIds.map((oracleId, i) => ({
      oracleId, name: `${pick(FIRST)} ${pick(SECOND)} ${i}`, imageUri: null, backImageUri: null, backName: null,
      typeLine: pick(TYPES), scryfallUri: null, isCommanderEligible: i % 3 === 0,
    })),
  };
}
