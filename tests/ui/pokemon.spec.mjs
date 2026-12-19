// The Pokémon Deck Builder: ranked decks from a pasted collection, and a deck built around one
// Pokémon. Card data is the committed snapshot; card pictures come from the stand-in (test.mjs).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pokemonCollection } from '../../scripts/perf/fixtures.mjs';
import { seedStorage } from '../../scripts/perf/fakes.mjs';
import { expect, expectFitsWidth, test } from './test.mjs';

const SERIES = fileURLToPath(
  new URL('../../apps/pokemon-decks/public/data/series/sv.json', import.meta.url),
);
const COLLECTION = pokemonCollection(path.normalize(SERIES));
const KEY = 'pokemon-decks:collection:v1';

test('a saved collection gets ranked decks, and Find decks re-scores an edit', async ({
  page,
  context,
}) => {
  await context.addInitScript(seedStorage, [KEY, COLLECTION]);
  await page.goto('/pokemon/');
  const summary = page.locator('.results-summary');
  await expect(summary).toContainText(/\d+ cards read/);
  await expect(summary).toContainText(/[1-9]\d* decks? you can build toward/);
  await expect(page.locator('.deck-grid > *').first()).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('collection-results.png');

  const before = await summary.textContent();
  await page.locator('textarea').fill(`${COLLECTION}\n4 Mew`);
  await page.getByRole('button', { name: 'Find decks' }).click();
  await expect(summary).not.toHaveText(before ?? '');
});

test('the build page builds a deck around a picked Pokémon', async ({ page }) => {
  await page.goto('/pokemon/build');
  const search = page.locator('input[type="search"]');
  await expect(search).toBeEnabled();
  await search.fill('Pika');
  const options = page.locator('.attacker-option');
  await expect(options.first()).toBeVisible();
  await options.first().click();
  await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.deck-head')).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('build-picked.png');
});
