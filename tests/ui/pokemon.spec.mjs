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

  const list = page.locator('.deck-card .deck-list').first();
  await list.locator('summary').click();
  await expect(list.locator('section').first()).toHaveScreenshot('deck-list-section.png');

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
  // Every match has its thumbnail slot, picture or not, the same size, so the names line up.
  // The first Pikachu in Standard has no picture in the snapshot.
  const thumbs = options.locator('.attacker-thumb');
  await expect(thumbs).toHaveCount(await options.count());
  await expect(options.first().locator('span.card-art-empty')).toHaveCount(1);
  const widths = await thumbs.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().width),
  );
  expect(new Set(widths).size, `thumbnail widths: ${widths.join(', ')}`).toBe(1);
  const lefts = await options
    .locator('.attacker-text')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().left));
  expect(new Set(lefts).size, `name positions: ${lefts.join(', ')}`).toBe(1);
  await options.first().click();
  await expect(options.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.deck-head')).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('build-picked.png');
});
