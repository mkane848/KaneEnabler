// The `test` every UI check uses: Playwright's, plus two things every page gets.
import { test as base, expect } from '@playwright/test';

/** Card images come from here; the browser can't reach it, so the stand-in below answers. */
export const IMAGE_HOST = 'https://cards.scryfall.io';
// The Pokémon Deck Builder's card pictures (its TCGdex snapshot), answered the same way.
const IMAGE_HOSTS = [IMAGE_HOST, 'https://assets.tcgdex.net'];

// A plain card-sized picture, so a row with an image shows one in screenshots.
const CARD_ART =
  '<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680">' +
  '<rect width="488" height="680" rx="24" fill="#5b6f95"/>' +
  '<rect x="40" y="90" width="408" height="300" fill="#c9d3e6"/></svg>';

export const test = base.extend({
  context: async ({ context }, use) => {
    for (const host of IMAGE_HOSTS) {
      await context.route(`${host}/**`, (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: CARD_ART }),
      );
    }
    await use(context);
  },
  // Fails the check if the page threw or logged an error. A resource the browser couldn't load
  // isn't counted: every outside host is unreachable on purpose.
  pageErrors: [
    async ({ page }, use) => {
      const errors = [];
      page.on('pageerror', (error) => errors.push(`Uncaught: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
          errors.push(`console.error: ${message.text()}`);
        }
      });
      await use(errors);
      expect(errors, 'errors in the page').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** The page is no wider than the screen: nothing pokes out sideways on a phone. */
export async function expectFitsWidth(page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow, 'page is wider than the screen by this many pixels').toBeLessThanOrEqual(0);
}
