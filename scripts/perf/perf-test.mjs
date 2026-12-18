#!/usr/bin/env node
// Performance scenarios for the combined static site. Build first (`pnpm build:perf`), then:
//
//   pnpm perf                                  # measure dist-perf/
//   pnpm perf --base other/dist-perf           # compare two builds, base first
//   pnpm perf --base off/ --head on/ --base-name "compiler off" --head-name "compiler on"
//
// PERF_RUNS (default 7), PERF_SCENARIO (name filter), PERF_OUT (default .perf/) and PERF_TRACE
// (save a Chrome trace of the first head run) tune a run. See docs/performance.md.
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { pokemonCollection, recommenderResponse, savedGame, signedInProfile } from './fixtures.mjs';
import { runSuite } from './runner.mjs';
import { serveDir } from './serve.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

/* Runs in the page before the app, to start it from a saved state. */
function seedStorage([key, value]) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* about:blank has no storage */
  }
}

const COLLECTION = pokemonCollection(
  path.join(repoRoot, 'apps/pokemon-decks/public/data/series/sv.json'),
);

// The recommender's reply, served to the page in place of the server (which needs the Scryfall
// database). Only /api/recommend is answered; everything else under /api still gets 503.
const { names: RECOMMENDER_LIST, ...RECOMMENDATIONS } = recommenderResponse();
const RECOMMENDATIONS_BODY = JSON.stringify(RECOMMENDATIONS);
const serveRecommendations = (context) =>
  context.route('**/api/recommend', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: RECOMMENDATIONS_BODY }),
  );

// A stand-in for Supabase, so signed-in pages can be timed without leaving the machine (hard
// rule 1). The perf build points at a closed local port (build.mjs); this answers that address
// from fixtures with the profile's rows, and the recommender's /api/cards with the cards they name.
// The session comes from localStorage, as it does for a returning visitor, so no auth call is made.
const PROFILE = signedInProfile();
const SUPABASE_ORIGIN = 'http://127.0.0.1:9';
const signedIn = { fn: seedStorage, arg: PROFILE.session };
const fakeSupabase = async (context) => {
  await context.route(`${SUPABASE_ORIGIN}/**`, (route) => {
    const request = route.request();
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      // A wildcard doesn't cover Authorization, so echo what the preflight asks for.
      'access-control-allow-headers': request.headers()['access-control-request-headers'] ?? '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const table = new URL(request.url()).pathname.replace('/rest/v1/', '');
    const rows = request.method() === 'GET' ? PROFILE.tables[table] : undefined;
    return route.fulfill({
      status: rows ? 200 : 404,
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(rows ?? {}),
    });
  });
  const cards = JSON.stringify({ cards: PROFILE.cards });
  await context.route('**/api/cards?*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: cards }),
  );
};

const press = (name) => (page) => page.getByRole('button', { name }).first().click();
const escape = (page) => page.keyboard.press('Escape');
const DIALOG = '[role="dialog"]';

const SCENARIOS = [
  { name: 'Home', path: '/', ready: 'h1' },
  // Signed in, Ready is when the account menu shows the visitor as signed in. At the slow-phone
  // width it sits inside the closed nav panel, so it's in the page but not visible.
  {
    name: 'Home (signed in)',
    path: '/',
    ready: '.mtg-account-menu',
    readyState: 'attached',
    init: signedIn,
    routes: fakeSupabase,
  },
  // build.mjs gives the build a placeholder Supabase address so profiles count as configured.
  // Ready on the Sign in button, not the title: the title is drawn while the session check is still
  // running, and the page is only finished once that check says signed out.
  { name: 'Profile (signed out)', path: '/profile', ready: '.profile-signin' },
  // Ready is when the saved cards are on the page, so it includes reading them from Supabase.
  {
    name: 'Profile (signed in, 40 cards)',
    path: '/profile',
    ready: '.profile-card-row',
    init: signedIn,
    routes: fakeSupabase,
  },
  { name: 'Commander Recommender', path: '/recommender/', ready: 'h1' },
  {
    name: 'Commander Recommender results (400 commanders)',
    path: '/recommender/',
    ready: 'textarea',
    routes: serveRecommendations,
    steps: [
      { name: 'Paste a 60-card list', act: (p) => p.locator('textarea').fill(RECOMMENDER_LIST.join('\n')) },
      // The reply arrives without network delay, so this is parsing, rehydrating and first render.
      { name: 'Suggest Commanders', act: press('Suggest Commanders'), ready: '.suggestion-grid-row' },
      { name: 'Filter to white', act: (p) => p.locator('[aria-label^="White:"]').first().click() },
      { name: 'Reverse sort', act: (p) => p.locator('[aria-label^="Sort "]').first().click() },
    ],
  },
  {
    name: 'Time Counters (40 cards in play)',
    path: '/time-counters/',
    ready: '[aria-label$="Expand details."]',
    init: {
      fn: seedStorage,
      arg: ['mtg-time-tracker:game-state:v1', JSON.stringify(savedGame(40))],
    },
    steps: [
      { name: 'Next turn', act: press('Next turn'), ready: DIALOG },
      { name: 'Close turn summary', act: escape },
      {
        name: 'Expand a card',
        act: (p) => p.locator('[aria-label$="Expand details."]').first().click(),
        ready: '[aria-label="Add one counter"]',
      },
      { name: 'Add one counter', act: press('Add one counter') },
      {
        name: 'Open Add a card (loads catalog)',
        act: press('Add a card'),
        ready: 'input[placeholder="Search any Jeskai card…"]',
      },
      // Each keystroke is its own interaction; the step reports the slowest, as INP would. "rift"
      // only ever matches mid-name, so every keystroke scans the whole 16k-card catalog.
      {
        name: 'Search catalog',
        act: (p) => p.locator('input[placeholder="Search any Jeskai card…"]').pressSequentially('rift', { delay: 80 }),
      },
    ],
  },
  {
    // The saved collection is scored as soon as the card data is in, so the load metrics cover
    // fetching the snapshot and the first recommendation.
    name: 'Pokémon Decks (120-line collection)',
    path: '/pokemon/',
    ready: '.results-summary',
    init: { fn: seedStorage, arg: ['pokemon-decks:collection:v1', COLLECTION] },
    steps: [
      // Typed key by key, as a player would: each keystroke is its own interaction and the step
      // reports the slowest. (A fill() makes no key events, so it can't show typing cost.)
      {
        name: 'Edit collection',
        act: async (p) => {
          const box = p.locator('textarea');
          await box.focus();
          await p.keyboard.press('Control+End');
          await box.pressSequentially('\n4 Mew', { delay: 80 });
        },
      },
      // Scoring runs in render, inside the click's own event, so this is the recommender's cost.
      { name: 'Find decks', act: press('Find decks') },
    ],
  },
  {
    name: 'Pokémon Decks build (pick an attacker)',
    path: '/pokemon/build',
    ready: 'input[type="search"]:enabled',
    init: { fn: seedStorage, arg: ['pokemon-decks:collection:v1', COLLECTION] },
    steps: [
      {
        name: 'Search attackers',
        act: (p) => p.locator('input[type="search"]').pressSequentially('Pika', { delay: 80 }),
        ready: '.attacker-option',
      },
      { name: 'Pick an attacker (builds the deck)', act: (p) => p.locator('.attacker-option').first().click() },
    ],
  },
];

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    head: { type: 'string' },
    'base-name': { type: 'string', default: 'base' },
    'head-name': { type: 'string', default: 'head' },
    title: { type: 'string', default: 'KaneEnabler performance' },
  },
});
const filter = (process.env.PERF_SCENARIO ?? '').toLowerCase();
const scenarios = SCENARIOS.filter((s) => s.name.toLowerCase().includes(filter));
const dirs = [
  ...(values.base ? [[values['base-name'], values.base]] : []),
  [values['head-name'], values.head ?? path.join(repoRoot, 'dist-perf')],
];
const servers = await Promise.all(dirs.map(([, dir]) => serveDir(dir)));

try {
  const { failures, empty } = await runSuite({
    title: values.title,
    targets: dirs.map(([name], i) => ({ name, url: servers[i].url })),
    scenarios,
    runs: Number(process.env.PERF_RUNS ?? 7),
    outDir: path.resolve(process.env.PERF_OUT ?? path.join(repoRoot, '.perf')),
  });
  if (empty.length) {
    console.error(`No successful run for: ${empty.join(', ')}`);
    process.exitCode = 1;
  } else if (failures.length) {
    console.warn(`${failures.length} run(s) failed; the medians use the rest.`);
  }
} finally {
  await Promise.all(servers.map((s) => s.close()));
}
