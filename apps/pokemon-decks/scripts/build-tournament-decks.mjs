#!/usr/bin/env node
// @ts-check
/**
 * Reads the last month's Standard tournament decklists from Limitless and
 * writes public/tournaments/standard.json: per archetype, the cards its lists
 * run. No player details (see limitlessClient.mjs).
 *
 *   pnpm --filter pokemon-decks run build-tournament-decks
 *
 * Network, per run: up to 21 requests to play.limitlesstcg.com, at least 7
 * seconds apart, so about two and a half minutes. It runs by hand or from the
 * monthly pokemon-tournament-refresh workflow, never at build, deploy, or page
 * load; read docs/api-policy.md's Limitless section before changing it.
 *
 * It writes outside public/data/, which build-snapshot.mjs deletes and rebuilds.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLimitlessClient } from './limitlessClient.mjs';
import {
  aggregateDecks,
  createCardNamer,
  formatSnapshot,
  pickTournaments,
  snapshotProblems,
} from './tournamentDecks.mjs';

/** One page of the newest events. If it doesn't reach back a month, `from` says so. */
const LISTING_LIMIT = 500;
/** Below this share of copies found in our card data, that data is out of date. */
const MIN_MATCHED_SHARE = 0.95;
const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(APP_ROOT, 'public', 'data');
const OUT_FILE = path.join(APP_ROOT, 'public', 'tournaments', 'standard.json');

/** @param {string} file */
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
/** @type {{ name: string, setId: string, localId: string }[]} */
const cards = readdirSync(path.join(DATA_DIR, 'series')).flatMap((file) =>
  readJson(path.join(DATA_DIR, 'series', file)),
);
const nameOf = createCardNamer(readJson(path.join(DATA_DIR, 'index.json')).sets, cards);

const { version } = readJson(path.join(APP_ROOT, 'package.json'));
const client = createLimitlessClient({
  userAgent: `KaneEnabler-pokemon-decks/${version} (hobby project; https://github.com/mkane848/KaneEnabler)`,
});

const events = pickTournaments(await client.listStandardTournaments(LISTING_LIMIT), Date.now());
if (events.length === 0) throw new Error('No finished Standard events in the last 30 days.');
console.log(`Reading ${events.length} events, 7 seconds apart…`);
const decklists = [];
for (const event of events) decklists.push(...(await client.getDecklists(event.id)));

const { lists, archetypes, matchedShare, unmatched } = aggregateDecks(decklists, nameOf);
if (unmatched.length > 0) console.warn(`Not in our card data:\n  ${unmatched.join('\n  ')}`);
if (matchedShare < MIN_MATCHED_SHARE) {
  throw new Error(
    `Only ${Math.round(matchedShare * 100)}% of cards are in our card data — refresh it first.`,
  );
}

const dates = events.map((e) => e.date.slice(0, 10)).sort();
/** @type {import('./tournamentDecks.mjs').TournamentSnapshot} */
const snapshot = {
  source: {
    name: 'Limitless',
    url: 'https://play.limitlesstcg.com',
    attribution: 'Tournament data from Limitless',
  },
  format: 'standard',
  from: /** @type {string} */ (dates[0]),
  to: /** @type {string} */ (dates.at(-1)),
  events: events.length,
  lists,
  archetypes,
};
const problems = snapshotProblems(snapshot, new Set(cards.map((c) => c.name)));
if (problems.length > 0) {
  throw new Error(`Refusing to write the snapshot:\n  ${problems.join('\n  ')}`);
}
mkdirSync(path.dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, formatSnapshot(snapshot));
console.log(
  `Wrote ${archetypes.length} archetypes from ${lists} lists (${client.requestCount} requests).`,
);
