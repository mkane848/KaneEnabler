// The Commander Recommender: paste a list, get suggestions, filter and sort them. The reply comes
// from fixtures in place of the server (scripts/perf/fakes.mjs), so this checks the client only.
import { recommenderResponse } from '../../scripts/perf/fixtures.mjs';
import { serveRecommendations } from '../../scripts/perf/fakes.mjs';
import { expect, expectFitsWidth, IMAGE_HOST, test } from './test.mjs';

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

test("the deck summary and a card's reasons have headings", async ({ page, context }) => {
  await serveRecommendations(context, REPLY);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();

  await expect(page.getByRole('heading', { name: 'What this list is doing' })).toHaveScreenshot(
    'summary-heading.png',
  );
  await expect(page.getByRole('heading', { name: 'What the cards do' })).toHaveScreenshot(
    'functions-heading.png',
  );
  const card = page.locator('.suggestion-grid-row .commander-card').first();
  await card.getByRole('button', { name: 'Why this commander?' }).click();
  await expect(card.locator('.explain-section').first()).toHaveScreenshot('explain-section.png');
});

// Text colours on the light (parchment) cards, where a dark-page colour would be close to invisible.
const INK = 'rgb(36, 31, 22)';
const MUTED_INK = 'rgb(107, 95, 74)';
const BRASS_INK = 'rgb(122, 86, 21)';
const LIGHT_LINE = 'rgb(230, 217, 184)';
const BRASS = 'rgb(184, 132, 42)';

test('controls on a light card are readable in every state', async ({ page, context }) => {
  const combos = Array.from({ length: 120 }, (_, i) => ({
    id: `ui-combo-${i}`,
    permalink: null,
    cards: [`Combo Piece ${i}`, 'Second Piece'],
    produces: ['Infinite mana'],
    description: null,
    missing: [],
  }));
  await context.route('**/api/combos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ready: combos, almost: [], cached: false, searchedCardCount: 60 }),
    }),
  );
  // One unfilled step with more cards to suggest than it shows at first.
  const reply = structuredClone(REPLY);
  const theme = reply.deck.themes.find((t) => !t.complete);
  theme.slots.find((s) => !s.filled).suggestions = reply.cardIndex
    .slice(0, 8)
    .map((card, i) => ({ ...card, oracleId: `ui-suggestion-${i}`, alsoFits: [] }));
  await serveRecommendations(context, reply);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();

  const showMore = page.locator('.deck-theme').getByRole('button', { name: 'Show 3 more' });
  await expect(showMore).toHaveCSS('color', BRASS_INK);
  await showMore.hover();
  await expect(showMore).toHaveCSS('color', BRASS_INK);

  const card = page.locator('.suggestion-grid-row .commander-card').first();
  await card.getByRole('button', { name: 'Why this commander?' }).click();
  await card.getByRole('button', { name: 'Find combos' }).click();
  await expect(card.getByRole('button', { name: 'Hide results' })).toHaveCSS('color', BRASS_INK);
  await expect(card.locator('.filter-label')).toHaveCSS('color', MUTED_INK);

  const pager = card.getByRole('navigation', { name: 'Combo pages' });
  const previous = pager.getByRole('button', { name: 'Previous' });
  await expect(previous).toBeDisabled();
  await expect(previous).toHaveCSS('color', INK);
  await expect(previous).toHaveCSS('opacity', '0.5');
  await expect(previous).toHaveCSS('border-top-color', LIGHT_LINE);
  const next = pager.getByRole('button', { name: 'Next' });
  await expect(next).toHaveCSS('color', INK);
  await expect(next).toHaveCSS('border-top-color', LIGHT_LINE);
  await next.hover();
  await expect(next).toHaveCSS('border-top-color', BRASS);
  await expect(next).toHaveCSS('color', INK);
  await next.focus();
  await expect(next).toHaveCSS('color', INK);

  const current = pager.getByRole('button', { name: 'Page 1', exact: true });
  await expect(current).toHaveCSS('color', BRASS_INK);
  await current.hover();
  await expect(current).toHaveCSS('color', BRASS_INK);
  const second = pager.getByRole('button', { name: 'Page 2', exact: true });
  await expect(second).toHaveCSS('color', MUTED_INK);
  await second.hover();
  await expect(second).toHaveCSS('color', INK);
  await expect(pager.locator('.page-gap').first()).toHaveCSS('color', MUTED_INK);
  await expect(pager.locator('.page-jump')).toHaveCSS('color', MUTED_INK);
  await expect(pager.locator('.page-jump-input')).toHaveCSS('color', INK);
  await expect(pager.locator('.page-jump')).toHaveScreenshot('page-jump.png');
  await expectFitsWidth(page);
});

test('the same controls keep their light text on the dark page', async ({ page }) => {
  await page.goto('/recommender/');
  await page.locator('textarea').fill('Sol Ring');
  const clear = page.getByRole('button', { name: 'Clear', exact: true });
  await expect(clear).toHaveCSS('color', 'rgb(244, 236, 216)');

  await clear.click();
  const cancel = page.getByRole('dialog').getByRole('button', { name: 'Cancel' });
  await expect(cancel).toBeFocused();
  await expect(cancel).toHaveCSS('color', INK);
  await expect(cancel).toHaveCSS('border-top-color', LIGHT_LINE);
  await cancel.hover();
  await expect(cancel).toHaveCSS('border-top-color', BRASS);
  await expect(cancel).toHaveCSS('color', INK);
});

test('small labels on light cards read clearly', async ({ page, context }) => {
  const almost = [
    {
      id: 'ui-almost',
      permalink: null,
      cards: ['Combo Piece', 'Second Piece'],
      produces: ['Infinite mana'],
      description: null,
      missing: ['A Card With Quite a Long Name', 'Another Card That Makes This Wrap'],
    },
  ];
  await context.route('**/api/combos', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ready: [], almost, cached: false, searchedCardCount: 60 }),
    }),
  );
  // Every card on the Game Changers list, so the first one shown has the label.
  const reply = structuredClone(REPLY);
  for (const card of reply.cardIndex) card.isGameChanger = true;
  await serveRecommendations(context, reply);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();

  const themes = page.locator('.deck-theme > summary');
  await expect(themes.filter({ hasText: 'Complete' }).first()).toHaveScreenshot(
    'theme-complete.png',
  );
  await expect(themes.filter({ hasText: 'Missing' }).first()).toHaveScreenshot('theme-missing.png');

  const card = page
    .locator('.suggestion-grid-row .commander-card')
    .filter({ hasText: 'Game Changer' })
    .first();
  await card.getByRole('button', { name: 'Why this commander?' }).click();
  await card.locator('summary').filter({ hasText: 'Game Changers' }).click();
  const row = card.locator('.support-card').filter({ has: page.getByText('GC', { exact: true }) });
  await expect(row.filter({ visible: true }).first()).toHaveScreenshot('game-changer-row.png');
  await card.getByRole('button', { name: 'Find combos' }).click();
  await expect(card.locator('.combo-item')).toHaveScreenshot('combo-missing.png');
  await expectFitsWidth(page);
});

test('a list with only weak matches says so', async ({ page, context }) => {
  await serveRecommendations(context, { ...REPLY, weakMatchesOnly: true });
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();
  const note = page.getByText('No commander matched this list strongly');
  await expect(note).toHaveScreenshot('weak-match-note.png');
});

test('round close and dismiss buttons keep their light-card look', async ({ page, context }) => {
  await serveRecommendations(context, REPLY);
  await page.goto('/recommender/');
  await page.getByRole('button', { name: 'About the Commander Recommender' }).click();
  const dialog = page.getByRole('dialog');
  const close = dialog.getByRole('button', { name: 'Close' });
  // Not a picture: this window shows when the app was built, and a longer time can wrap to another
  // line, which moves the button by a fraction of a pixel.
  await expect(close).toHaveCSS('width', '44px');
  await expect(close).toHaveCSS('height', '44px');
  await expect(close).toHaveCSS('color', INK);
  await expect(close).toHaveCSS('border-top-color', LIGHT_LINE);
  await close.hover();
  await expect(close).toHaveCSS('border-top-color', LIGHT_LINE);
  await close.click();
  await expect(dialog).toBeHidden();

  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();
  const card = page.locator('.suggestion-grid-row .commander-card').first();
  // Hidden until the card is hovered, except on a phone.
  await card.hover();
  const dismiss = card.getByRole('button', { name: /^Dismiss / });
  await expect(dismiss).toHaveScreenshot('card-dismiss.png');
  await dismiss.hover();
  await expect(dismiss).toHaveCSS('border-top-color', LIGHT_LINE);

  await card.locator('.commander-oracle-button').first().click();
  await expect(close).toHaveScreenshot('card-details-close.png');
});

test("the close button over a card's picture stays readable", async ({ page, context }) => {
  const reply = structuredClone(REPLY);
  for (const { cards } of reply.suggestions) cards[0].imageUri = `${IMAGE_HOST}/ui-card.svg`;
  await serveRecommendations(context, reply);
  await page.goto('/recommender/');
  await page.locator('textarea').fill(names.join('\n'));
  await page.getByRole('button', { name: 'Suggest Commanders' }).click();
  await page.locator('.commander-art-trigger').first().click();

  // It sits on the picture, not on a light card, so it's light on dark.
  const close = page.getByRole('dialog').getByRole('button', { name: 'Close' });
  await expect(close).toHaveCSS('background-color', 'rgba(20, 16, 10, 0.75)');
  await expect(close).toHaveCSS('color', 'rgb(244, 236, 216)');
  await expect(close).toHaveCSS('width', '44px');
  const edge = await close.evaluate((button) => getComputedStyle(button).borderTopColor);
  await close.hover();
  await expect(close).toHaveCSS('background-color', 'rgba(20, 16, 10, 0.9)');
  await expect(close).toHaveCSS('border-top-color', edge);
});
