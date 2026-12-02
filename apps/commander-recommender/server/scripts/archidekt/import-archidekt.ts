/**
 * Pulls the owner's public Commander decks from Archidekt into
 * baseline/archidekt/decks/, one JSON snapshot per deck.
 *
 *   pnpm --filter mtg-recommender-server run import:archidekt
 *   ARCHIDEKT_USERNAME=someone … run import:archidekt   (override config.json)
 *   … run import:archidekt -- --force                  (re-fetch every deck)
 *
 * Incremental: one listing call (a page per ~60 decks), then a detail call
 * only for decks whose `updatedAt` moved. See docs/api-policy.md's Archidekt
 * section — the trigger is this script and its manual workflow, nothing else.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildUserAgent } from '@mtg/scryfall';
import { ArchidektError, createArchidektClient } from './client';
import { inDeckSize, normalizeDeck, planFetch, serializeSnapshot } from './normalize';
import { CONFIG_PATH, DECKS_DIR } from './paths';

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf-8'),
) as { version: string };

interface BaselineConfig {
  username: string;
}

function readExisting(): Map<number, string> {
  const existing = new Map<number, string>();
  if (!fs.existsSync(DECKS_DIR)) return existing;
  for (const file of fs.readdirSync(DECKS_DIR)) {
    if (!file.endsWith('.json')) continue;
    const snap = JSON.parse(fs.readFileSync(path.join(DECKS_DIR, file), 'utf-8')) as {
      id: number;
      updatedAt: string;
    };
    existing.set(snap.id, snap.updatedAt);
  }
  return existing;
}

async function main() {
  const force = process.argv.includes('--force');
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as BaselineConfig;
  const username = process.env.ARCHIDEKT_USERNAME?.trim() || config.username;
  if (!username) throw new Error(`No Archidekt username — set one in ${CONFIG_PATH}.`);

  const client = createArchidektClient({
    userAgent: buildUserAgent({
      product: 'CommanderIHardlyKnowEr-baseline',
      version: pkg.version,
      contact: 'hobby project; https://github.com/mkane848/KaneEnabler',
    }),
    baseUrl: process.env.ARCHIDEKT_API_BASE,
    log: console.log,
  });

  console.log(`Listing Commander decks for ${username}...`);
  const listing = await client.listDecks(username);
  const plan = planFetch(listing, username, readExisting(), force);

  for (const deck of plan.skippedPrivate) {
    console.log(`  skipped (private): ${deck.name} [${deck.id}]`);
  }
  console.log(
    `${plan.eligible.length} public/unlisted decks; ${plan.toFetch.length} new or changed` +
      (force ? ' (--force)' : '') +
      `, ${plan.stale.length} to remove.`,
  );

  fs.mkdirSync(DECKS_DIR, { recursive: true });
  for (const listed of plan.toFetch) {
    const snapshot = normalizeDeck(await client.getDeck(listed.id));
    fs.writeFileSync(path.join(DECKS_DIR, `${snapshot.id}.json`), serializeSnapshot(snapshot));
    const size = inDeckSize(snapshot);
    const sizeNote =
      listed.size !== undefined && listed.size !== size
        ? ` — WARNING: Archidekt lists ${listed.size}, snapshot counts ${size} in-deck`
        : '';
    console.log(`  wrote ${snapshot.name} [${snapshot.id}] (${size} cards)${sizeNote}`);
  }
  for (const id of plan.stale) {
    fs.rmSync(path.join(DECKS_DIR, `${id}.json`));
    console.log(`  removed stale snapshot ${id}`);
  }

  console.log(`Done — ${client.requestCount} request(s) to Archidekt.`);
}

main().catch((err: unknown) => {
  console.error(err instanceof ArchidektError || err instanceof Error ? err.message : err);
  process.exit(1);
});
