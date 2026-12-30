// @ts-check
/**
 * Turns tournament decklists into what the deck engine can use: for each
 * archetype, which cards its lists run and how many copies. Pure functions, no
 * network — build-tournament-decks.mjs reads Limitless and writes the result.
 */

/** @typedef {import('./limitlessClient.mjs').Tournament} Tournament */
/** @typedef {import('./limitlessClient.mjs').Decklist} Decklist */
/** @typedef {import('./limitlessClient.mjs').ListedCard} ListedCard */
/** How many lists run a card, and the copies most of those run. @typedef {{ name: string, lists: number, copies: number }} CardUse */
/** @typedef {{ id: string, name: string, lists: number, pokemon: CardUse[], trainers: CardUse[] }} Archetype */
/** @typedef {{ source: { name: string, url: string, attribution: string }, format: 'standard', from: string, to: string, events: number, lists: number, archetypes: Archetype[] }} TournamentSnapshot */

const DAY_MS = 24 * 60 * 60 * 1000;
/** The API has no "finished" field, so an event this recent may still be running. */
const SETTLE_DAYS = 2;
const WINDOW_DAYS = 30;
export const MAX_EVENTS = 20;
/** Smaller events say little about what decks people settle on. */
const MIN_PLAYERS = 16;
/** Fewer lists than this describes a few people's choices, not an archetype. */
export const MIN_ARCHETYPE_LISTS = 10;
/** Cards in under a tenth of an archetype's lists are personal picks. */
const MIN_CARD_SHARE = 0.1;
const DECK_SIZE = 60;

/** The largest finished events of the last 30 days. @param {readonly Tournament[]} events @param {number} now */
export function pickTournaments(events, now) {
  return events
    .filter(({ date, players }) => {
      const age = now - Date.parse(date);
      return age >= SETTLE_DAYS * DAY_MS && age <= WINDOW_DAYS * DAY_MS && players >= MIN_PLAYERS;
    })
    .sort((a, b) => b.players - a.players || a.id.localeCompare(b.id))
    .slice(0, MAX_EVENTS);
}

/** @param {string} name */
const nameKey = (name) => name.trim().replace(/[’‘]/g, "'").toLowerCase();
/** @param {string} code @param {string} number */
const printKey = (code, number) => `${code.toUpperCase()} ${number.replace(/^0+(?=.)/, '')}`;

/**
 * Finds our own snapshot's name for a listed card: by name, else by set code and
 * number. The engine works by name, so two prints of a name are one card.
 * @param {readonly { id: string, code?: string }[]} sets
 * @param {readonly { name: string, setId: string, localId: string }[]} cards
 * @returns {(card: ListedCard) => string | undefined}
 */
export function createCardNamer(sets, cards) {
  const codes = new Map(sets.map((s) => [s.id, s.code]));
  const byName = new Map(cards.map((c) => [nameKey(c.name), c.name]));
  /** Null where two sets share a code and number (`30C`), so neither is a safe guess. @type {Map<string, string | null>} */
  const byPrint = new Map();
  for (const { name, setId, localId } of cards) {
    const code = codes.get(setId);
    if (!code) continue;
    const key = printKey(code, localId);
    const known = byPrint.get(key);
    byPrint.set(key, known === undefined || known === name ? name : null);
  }
  return ({ name, set, number }) =>
    byName.get(nameKey(name)) ?? byPrint.get(printKey(set, number)) ?? undefined;
}

/** @param {readonly ListedCard[]} cards */
const copiesIn = (cards) => cards.reduce((n, c) => n + c.count, 0);

/**
 * @param {readonly (readonly ListedCard[])[]} lists one archetype's Pokémon or Trainers, per list
 * @param {(card: ListedCard) => string | undefined} nameOf
 * @returns {CardUse[]}
 */
function tally(lists, nameOf) {
  /** Card name → copies → how many lists run that many. @type {Map<string, Map<number, number>>} */
  const uses = new Map();
  for (const list of lists) {
    /** @type {Map<string, number>} */
    const copies = new Map();
    for (const card of list) {
      const name = nameOf(card);
      if (name) copies.set(name, (copies.get(name) ?? 0) + card.count);
    }
    for (const [name, count] of copies) {
      const counts = uses.get(name) ?? new Map();
      counts.set(count, (counts.get(count) ?? 0) + 1);
      uses.set(name, counts);
    }
  }
  return [...uses]
    .map(([name, counts]) => ({
      name,
      lists: [...counts.values()].reduce((a, b) => a + b, 0),
      // Most common count; a tie goes to the higher one.
      copies: [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0,
    }))
    .filter((use) => use.lists >= lists.length * MIN_CARD_SHARE)
    .sort((a, b) => b.lists - a.lists || a.name.localeCompare(b.name));
}

/**
 * @param {readonly Decklist[]} decklists
 * @param {(card: ListedCard) => string | undefined} nameOf
 */
export function aggregateDecks(decklists, nameOf) {
  /** @type {Map<string, Decklist[]>} */
  const groups = new Map();
  let lists = 0;
  let copies = 0;
  let matched = 0;
  /** @type {Set<string>} */
  const unmatched = new Set();
  for (const deck of decklists) {
    const cards = [...deck.pokemon, ...deck.trainer];
    // An incomplete or malformed list would skew the counts.
    if (copiesIn(cards) + copiesIn(deck.energy) !== DECK_SIZE) continue;
    lists += 1;
    for (const card of cards) {
      copies += card.count;
      if (nameOf(card)) matched += card.count;
      else unmatched.add(`${card.name} (${card.set} ${card.number})`);
    }
    const group = groups.get(deck.archetype.id);
    if (group) group.push(deck);
    else groups.set(deck.archetype.id, [deck]);
  }
  const archetypes = [...groups.values()]
    .filter((decks) => decks.length >= MIN_ARCHETYPE_LISTS)
    .map((decks) => ({
      .../** @type {Decklist} */ (decks[0]).archetype, // groups are never empty
      lists: decks.length,
      pokemon: tally(
        decks.map((d) => d.pokemon),
        nameOf,
      ),
      trainers: tally(
        decks.map((d) => d.trainer),
        nameOf,
      ),
    }))
    .sort((a, b) => b.lists - a.lists || a.id.localeCompare(b.id));
  return {
    lists,
    archetypes,
    matchedShare: copies ? matched / copies : 0,
    unmatched: [...unmatched].sort(),
  };
}

/**
 * What's wrong with a snapshot, empty when nothing is. Checked before one is
 * written, and by the tests on the committed one.
 * @param {TournamentSnapshot} snapshot @param {ReadonlySet<string>} cardNames
 */
export function snapshotProblems(snapshot, cardNames) {
  const { archetypes, lists } = snapshot;
  const problems = [];
  if (lists < 200) problems.push(`only ${lists} complete lists`);
  if (archetypes.length < 5) problems.push(`only ${archetypes.length} archetypes`);
  if (archetypes.reduce((n, a) => n + a.lists, 0) > lists) problems.push('more decks than lists');
  if (!(snapshot.from <= snapshot.to)) problems.push('the dates are out of order');
  for (const a of archetypes) {
    if (a.lists < MIN_ARCHETYPE_LISTS) problems.push(`${a.id}: only ${a.lists} lists`);
    if (a.pokemon.length === 0 || a.trainers.length === 0) problems.push(`${a.id}: no cards`);
    for (const use of [...a.pokemon, ...a.trainers]) {
      if (!cardNames.has(use.name)) problems.push(`${a.id}: unknown card ${use.name}`);
      if (use.lists > a.lists || use.copies < 1 || use.copies > 4) {
        problems.push(`${a.id}: impossible count for ${use.name}`);
      }
    }
  }
  return problems;
}

/** One archetype per line, so a refresh's diff shows which ones moved. @param {TournamentSnapshot} snapshot */
export function formatSnapshot({ archetypes, ...head }) {
  const lines = archetypes.map((a) => `  ${JSON.stringify(a)}`).join(',\n');
  return `${JSON.stringify(head, null, 1).slice(0, -2)},\n "archetypes": [\n${lines}\n ]\n}\n`;
}
