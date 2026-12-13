import fs, { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  buildUserAgent,
  describeFailure,
  ensureOracleCardsSnapshot,
  sidecarPathFor,
} from '@mtg/scryfall';

const DATA_DIR = path.join(__dirname, '..', 'data');
// Where downloads are kept between runs. On Render that is $XDG_CACHE_HOME,
// the one directory its build cache saves for us: data/ starts empty on
// every deploy, which used to mean a full 24MB bulk download per build, even
// three builds minutes apart. Scryfall asks for at least 24 hours of caching
// (https://scryfall.com/docs/api/rate-limits). Locally and in CI there is no
// XDG_CACHE_HOME, so the cache simply is data/, as before.
const CACHE_DIR = process.env.XDG_CACHE_HOME
  ? path.join(process.env.XDG_CACHE_HOME, 'commander-recommender-scryfall')
  : DATA_DIR;
// JSONL, not JSON: Scryfall's bulk endpoint now publishes newline-delimited
// JSON, gzipped.
const BULK_FILE = 'oracle-cards.jsonl';
// Small companion files — see fetchFlavorNames below for why these aren't
// part of the bulk download.
const FLAVOR_NAMES_FILE = 'flavor-names.json';
const CREATURE_TYPES_FILE = 'creature-types.json';
const DAY_MS = 24 * 60 * 60 * 1000;
// /cards/search allows 2 requests a second, not the general 10
// (https://scryfall.com/docs/api/rate-limits).
const SEARCH_DELAY_MS = 500;

// __dirname, not import.meta.url: this app has no "type": "module", so tsc
// (node16 module resolution) compiles this file as CommonJS and rejects
// import.meta outright — see tsconfig.json's own note on why.
const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf-8')) as {
  version: string;
};

// Scryfall requires both of these on every request and answers 400 without
// them. The User-Agent must identify this app specifically — they flag the
// defaults HTTP libraries send (Node's built-in fetch included) as junk
// traffic. See https://scryfall.com/docs/api
const SCRYFALL_HEADERS = {
  'User-Agent': buildUserAgent({
    product: 'CommanderIHardlyKnowEr',
    version: pkg.version,
    contact: 'hobby project; https://github.com/mkane848/KaneEnabler',
  }),
  Accept: 'application/json;q=0.9,*/*;q=0.8',
};

async function main() {
  const force = process.argv.includes('--force');

  // A copy fetched in the last 24 hours is reused outright. Past that,
  // reuse is decided by comparing the *published* snapshot against the one
  // on disk (@mtg/scryfall's ensureOracleCardsSnapshot), so an unchanged
  // file is never downloaded twice. On Render the copy survives between
  // deploys in CACHE_DIR (see above).
  console.log('Checking Scryfall for the current Oracle Cards snapshot...');
  for (const dir of new Set([DATA_DIR, CACHE_DIR])) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  const cached = (file: string) => path.join(CACHE_DIR, file);
  const result = await ensureOracleCardsSnapshot({
    destPath: cached(BULK_FILE),
    headers: SCRYFALL_HEADERS,
    force,
    minAgeMs: DAY_MS,
  });

  if (!result.downloaded) {
    console.log(
      `Reusing the cached snapshot (published ${result.updatedAt}). Skipping download.\n` +
        'Pass --force to download it again anyway.',
    );
  } else {
    const sizeMb = result.compressedSize
      ? `~${(result.compressedSize / 1024 / 1024).toFixed(1)}MB compressed`
      : 'size unknown';
    const written = fs.statSync(cached(BULK_FILE)).size;
    console.log(
      `Downloaded Oracle Cards (updated ${result.updatedAt}, ${sizeMb}), ` +
        `saved to ${cached(BULK_FILE)} (${(written / 1024 / 1024).toFixed(1)}MB uncompressed).`,
    );
  }

  // The companion files follow the bulk file: fetched when missing, and
  // again whenever a new snapshot came down, so a long-lived cache can't
  // keep serving last month's re-skin names.
  if (result.downloaded || !fs.existsSync(cached(FLAVOR_NAMES_FILE))) {
    await fetchFlavorNames(cached(FLAVOR_NAMES_FILE));
  }
  if (result.downloaded || !fs.existsSync(cached(CREATURE_TYPES_FILE))) {
    await fetchCreatureTypes(cached(CREATURE_TYPES_FILE));
  }

  // import-scryfall reads data/ (the bulk file's sidecar included, to record
  // which snapshot the database came from), so copy across when the cache
  // lives elsewhere.
  if (CACHE_DIR !== DATA_DIR) {
    const files = [BULK_FILE, sidecarPathFor(BULK_FILE), FLAVOR_NAMES_FILE, CREATURE_TYPES_FILE];
    for (const file of files) {
      if (fs.existsSync(cached(file))) fs.copyFileSync(cached(file), path.join(DATA_DIR, file));
    }
  }
}

/**
 * Every creature type in the game, from Scryfall's own catalog.
 *
 * A type line's subtypes are not all creature types, and they are not
 * positionally separable: "Artifact Creature — Equipment Boar" carries an
 * artifact subtype and a creature type in that order, and "Kindred Enchantment
 * — Lhurgoyf Aura" does the same with an enchantment subtype. Deriving the
 * vocabulary from type lines therefore made Equipment, Aura, and Saga
 * "creature types", and a graveyard list came back with a three-card "Aura
 * Kindred" theme.
 *
 * One 30KB request against an endpoint we already use, and it stays correct
 * as new types are printed — which a hand-maintained denylist would not.
 */
async function fetchCreatureTypes(destPath: string) {
  console.log('Fetching the creature-type catalog...');

  const res = await fetch('https://api.scryfall.com/catalog/creature-types', {
    headers: SCRYFALL_HEADERS,
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch the creature-type catalog (${await describeFailure(res)})`);
  }

  const body = (await res.json()) as { data?: unknown };
  if (!Array.isArray(body.data) || body.data.length === 0) {
    throw new Error(
      'The creature-type catalog came back without a non-empty `data` array. Check ' +
        'https://scryfall.com/docs/api/catalogs for the current shape.',
    );
  }

  fs.writeFileSync(destPath, JSON.stringify(body.data, null, 2));
  console.log(`Saved ${body.data.length} creature types to ${destPath}.`);
}

/**
 * Names that appear on re-skinned printings, and the card they really are.
 *
 * Universes Beyond and similar releases reprint an existing card under a
 * different name — "Dracula, Voyager" is Edgar, Charmed Groom. Scryfall calls
 * that a `flavor_name`, and it lives on the *printing*, not the oracle
 * entry. The Oracle Cards bulk file has one row per oracle ID under the
 * canonical name, so a list naming the re-skin resolves to nothing at all.
 *
 * Fetched from the search API rather than by switching to the `default_cards`
 * bulk file: that file is one row per printing and three times the size, to
 * recover a few hundred names. This is ~3 requests.
 */
async function fetchFlavorNames(destPath: string) {
  console.log('Fetching re-skinned card names...');

  const entries: { flavor_name: string; oracle_id: string }[] = [];
  // unique=prints, not unique=cards. A re-skin lives on a *printing*, and
  // unique=cards collapses each card to one printing — usually the canonical
  // one, which is exactly the printing without the flavor name. That drops
  // 176 of the 617 re-skinned printings on the floor.
  let url: string | null = 'https://api.scryfall.com/cards/search?q=has%3Aflavorname&unique=prints';

  while (url) {
    const res: Response = await fetch(url, { headers: SCRYFALL_HEADERS });
    if (!res.ok) {
      // Non-fatal on purpose. Re-skin matching is a nicety; failing the whole
      // data refresh over it would take the app down for a rounding error.
      console.warn(`  Skipping re-skinned names (${await describeFailure(res)}).`);
      return;
    }
    const page = (await res.json()) as {
      data?: { flavor_name?: string; oracle_id?: string }[];
      has_more?: boolean;
      next_page?: string;
    };
    for (const card of page.data ?? []) {
      if (card.flavor_name && card.oracle_id) {
        entries.push({ flavor_name: card.flavor_name, oracle_id: card.oracle_id });
      }
    }
    url = page.has_more ? (page.next_page ?? null) : null;
    // /cards/search is limited to 2 requests a second — see SEARCH_DELAY_MS.
    if (url) await new Promise((resolve) => setTimeout(resolve, SEARCH_DELAY_MS));
  }

  fs.writeFileSync(destPath, JSON.stringify(entries, null, 2));
  console.log(`Saved ${entries.length} re-skinned names to ${destPath}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
