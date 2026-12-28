// The Commander Recommender: paste a list, get suggestions, filter and sort them. The reply comes
// from fixtures in place of the server (scripts/perf/fakes.mjs), so this checks the client only.
import { recommenderResponse } from '../../scripts/perf/fixtures.mjs';
import { serveRecommendations } from '../../scripts/perf/fakes.mjs';
import { expect, expectFitsWidth, test } from './test.mjs';

const { names, ...REPLY } = recommenderResponse();
const TOTAL = REPLY.suggestions.length;

test('the landing page asks for a list', async ({ page }) => {
  await page.goto('/recommender/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('textarea')).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('landing.png');
});

test('a pasted list gets suggestions that filter and sort', async ({ page, context }) => {
  await serveRecommendations(context, REPLY);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();

  const count = page.getByText(/^\d+( of \d+)? commanders$/);
  await expect(count).toHaveText(`${TOTAL} commanders`);
  const firstName = page.locator('.suggestion-grid-row .commander-name').first();
  await expect(firstName).toBeVisible();
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('results.png');

  await page.locator('[aria-label^="White:"]').first().click();
  await expect(count).toHaveText(new RegExp(`^\\d+ of ${TOTAL} commanders$`));
  const shown = Number((await count.textContent())?.split(' ')[0]);
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(TOTAL);

  const top = await firstName.textContent();
  const sort = page.locator('[aria-label^="Sort "]').first();
  const direction = await sort.getAttribute('aria-label');
  await sort.click();
  await expect(sort).not.toHaveAttribute('aria-label', direction ?? '');
  await expect(firstName).not.toHaveText(top ?? '');
  await expect(page.locator('.suggestion-grid-row').first()).toHaveScreenshot(
    'first-row-filtered.png',
  );
});

test('an "Also playable" card names the cards it covers', async ({ page, context }) => {
  await serveRecommendations(context, REPLY);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();

  // The longest badge there is, beside a thin match's grey score.
  const card = page.locator('.coverage-grid .commander-card').filter({ hasText: 'Covers' }).first();
  await card.scrollIntoViewIfNeeded();
  await expect(card.locator('.badge-coverage')).toBeVisible();
  await expectFitsWidth(page);
  await expect(card).toHaveScreenshot('also-playable-card.png');
});
