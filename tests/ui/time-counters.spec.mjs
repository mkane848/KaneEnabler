// Time Counters with a saved game of 40 suspended cards, as in the performance test.
import { savedGame } from '../../scripts/perf/fixtures.mjs';
import { seedStorage } from '../../scripts/perf/fakes.mjs';
import { expect, expectFitsWidth, test } from './test.mjs';

const GAME = savedGame(40);
// A card whose name no other card shares, with counters to spare, to follow through the steps.
const CARD = GAME.cards.find(
  (card) => card.count >= 2 && GAME.cards.filter((c) => c.name === card.name).length === 1,
);
const tile = (page, count) =>
  page.getByRole('button', { name: `${CARD.name}, ${count} counters.`, exact: false });

test.beforeEach(async ({ context, page }) => {
  await context.addInitScript(seedStorage, [
    'mtg-time-tracker:game-state:v1',
    JSON.stringify(GAME),
  ]);
  await page.goto('/time-counters/');
  await expect(page.locator('[aria-label$="Expand details."]')).toHaveCount(GAME.cards.length);
});

test('a saved game comes back as it was left', async ({ page }) => {
  await expect(page.getByRole('button', { name: `Turn ${GAME.turn}. Tap to edit.` })).toBeVisible();
  await expect(tile(page, CARD.count)).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('saved-game.png');
});

test('Next turn takes a counter off and shows the turn summary', async ({ page }) => {
  await page.getByRole('button', { name: 'Next turn' }).click();
  const summary = page.getByRole('dialog');
  await expect(summary).toBeVisible();
  await expect(page).toHaveScreenshot('turn-summary.png');
  await page.keyboard.press('Escape');
  await expect(summary).toBeHidden();
  await expect(
    page.getByRole('button', { name: `Turn ${GAME.turn + 1}. Tap to edit.` }),
  ).toBeVisible();
  await expect(tile(page, CARD.count - 1)).toBeVisible();
});

test('a card expands and its counters can be adjusted', async ({ page }) => {
  await tile(page, CARD.count).click();
  const add = page.getByRole('button', { name: 'Add one counter' });
  await expect(add).toBeVisible();
  await add.click();
  await expect(tile(page, CARD.count + 1)).toBeVisible();
  await page.getByRole('button', { name: 'Remove one counter' }).click();
  await expect(tile(page, CARD.count)).toBeVisible();
});

test('Add a card searches the catalog', async ({ page }) => {
  await page.getByRole('button', { name: 'Add a card' }).first().click();
  const search = page.getByPlaceholder('Search any Jeskai card…');
  await expect(search).toBeVisible();
  await search.fill('rift');
  const results = page.getByRole('listitem').filter({ hasText: /rift/i });
  await expect(results.first()).toBeVisible();
  await expect(page).toHaveScreenshot('add-a-card-search.png');
});

test('the Game Log lists what happened, by turn', async ({ page }) => {
  await page.getByRole('button', { name: 'Next turn' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Game Log' }).click();
  const log = page.getByRole('dialog');
  await expect(log.getByRole('heading', { name: 'Game Log' })).toBeVisible();
  await expect(log.getByRole('heading', { name: `Turn ${GAME.turn + 1}` })).toBeVisible();
  await expect(log).toHaveScreenshot('game-log.png');
});
