// The landing page and the nav every app shares (@mtg/ui NavBar, @mtg/profile AccountMenu).
import { signedInProfile } from '../../scripts/perf/fixtures.mjs';
import { fakeSupabase, seedStorage } from '../../scripts/perf/fakes.mjs';
import { expect, expectFitsWidth, test } from './test.mjs';

const TOOLS = [
  ['Commander Recommender', '/recommender/'],
  ['Time Counters', '/time-counters/'],
  ['Pokémon Deck Builder', '/pokemon/'],
];

/** On the phone the nav's links sit in a panel behind the Menu button. */
async function openNav(page, isMobile) {
  if (!isMobile) return;
  const toggle = page.getByRole('button', { name: 'Menu' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

test('lists every tool, and each card opens its tool', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Trading card game tools' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Magic: The Gathering' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Pokémon TCG' })).toBeVisible();
  for (const [name, href] of TOOLS) {
    await expect(page.locator('main a', { hasText: name })).toHaveAttribute('href', href);
  }
  await expectFitsWidth(page);
  await expect(page).toHaveScreenshot('landing.png', { fullPage: true });

  await page.locator('main a', { hasText: 'Pokémon Deck Builder' }).click();
  await expect(page).toHaveURL(/\/pokemon\/(\?.*)?$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('the nav opens and reaches each tool', async ({ page, isMobile }) => {
  await page.goto('/');
  await openNav(page, isMobile);
  const tools = page.getByRole('navigation', { name: 'Tools' });
  // On the phone each game's tools are listed in the panel; on a laptop they're behind its menu.
  if (!isMobile) await tools.getByRole('button', { name: /^Magic/ }).click();
  await expect(tools.getByRole('link', { name: /Commander Recommender/ })).toBeVisible();
  await expect(tools.getByRole('link', { name: /Time Counters/ })).toBeVisible();
  await expect(page).toHaveScreenshot('nav-open.png');

  await tools.getByRole('link', { name: /Time Counters/ }).click();
  await expect(page).toHaveURL(/\/time-counters\/(\?.*)?$/);
});

test('signed out, the nav offers Sign in', async ({ page, isMobile }) => {
  await page.goto('/');
  await openNav(page, isMobile);
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
});

test('signed in, the nav links to the profile and offers Sign out', async ({
  page,
  context,
  isMobile,
}) => {
  const profile = signedInProfile();
  await context.addInitScript(seedStorage, profile.session);
  await fakeSupabase(context, profile);
  await page.goto('/');
  await openNav(page, isMobile);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.getByRole('link', { name: 'Profile' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.locator('.profile-card-row').first()).toBeVisible();
});
