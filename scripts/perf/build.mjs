#!/usr/bin/env node
// Builds the combined static site for the performance tests into dist-perf/, the same layout as
// scripts/build-platform.mjs (home at the root, each tool under its subpath), with two
// differences that keep runs comparable and off the network:
//
// - No `fetch-cards`. Hard rule 1: a perf run on every PR must not pull Scryfall's bulk data.
//   time-counters' card catalog is a generated stand-in of the real one's size and shape instead
//   (fixtures.mjs), so the search and load cost is the same from run to run and build to build.
// - No VITE_API_URL, so the recommender calls /api on the perf server, which answers 503.
//
// PERF_DIST sets the output folder, for comparing two builds of the same checkout.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { syntheticCatalog } from './fixtures.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const outDir = fileURLToPath(new URL(process.env.PERF_DIST ?? '../../dist-perf/', import.meta.url));

function build(filter, appDir, subpath) {
  execFileSync('pnpm', ['--filter', filter, 'run', 'build'], {
    cwd: repoRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      VITE_BASE_PATH: `/${subpath}`,
      VITE_API_URL: '',
      // Turns profiles on so the signed-out pages render as they do live. With no saved session,
      // Supabase's client makes no request, and this address is a closed local port in any case.
      VITE_SUPABASE_URL: 'http://127.0.0.1:9',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'perf-placeholder',
    },
  });
  cpSync(new URL(`../../apps/${appDir}/dist/`, import.meta.url), `${outDir}/${subpath}`, {
    recursive: true,
  });
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
build('mtg-platform-home', 'home', '');
build('mtg-recommender-client', 'commander-recommender/client', 'recommender/');
build('mtg-time-tracker', 'time-counters', 'time-counters/');
build('pokemon-decks', 'pokemon-decks', 'pokemon/');
// Replaces whatever cards.json the build copied in: the five-card seed on a fresh clone, or a
// real catalog on a machine that once ran fetch-cards. Either would make runs incomparable.
writeFileSync(`${outDir}/time-counters/cards.json`, JSON.stringify(syntheticCatalog()));
console.log(`Built ${outDir}`);
