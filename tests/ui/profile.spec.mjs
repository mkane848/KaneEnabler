// /profile, signed out and signed in. Signed in, the page reads its rows from a stand-in Supabase
// and its card details from a stand-in /api/cards (scripts/perf/fakes.mjs).
import { signedInProfile } from '../../scripts/perf/fixtures.mjs';
import { fakeSupabase, seedStorage } from '../../scripts/perf/fakes.mjs';
import { IMAGE_HOST, expect, expectFitsWidth, test } from './test.mjs';

const PROFILE = signedInProfile();
// Every third card has an image, so the list shows rows with and without one side by side.
const CARDS = PROFILE.cards.map((card, i) =>
  i % 3 ? card : { ...card, imageUri: `${IMAGE_HOST}/normal/front/${card.oracleId}.jpg` },
);
const LIKED = PROFILE.tables.card_preferences.filter((row) => row.sentiment === 'like').length;
const JANK = PROFILE.tables.card_preferences.filter((row) => row.tags.includes('jank')).length;

test.describe('signed out', () => {
  test('asks the visitor to sign in, and opens the sign-in dialog', async ({ page }) => {
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
    const signIn = page.getByRole('button', { name: 'Sign in →' });
    await expect(signIn).toBeVisible();
    await expectFitsWidth(page);
    await expect(page).toHaveScreenshot('signed-out.png');

    await signIn.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page).toHaveScreenshot('sign-in-dialog.png');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('signed in, 40 saved cards', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(seedStorage, PROFILE.session);
  });

  test('rows hold their place while card details load', async ({ page, context }) => {
    let release;
    const loaded = new Promise((resolve) => (release = resolve));
    await fakeSupabase(context, PROFILE, { cards: CARDS, beforeCards: () => loaded });
    await page.goto('/profile');

    const rows = page.locator('.profile-card-row');
    await expect(rows).toHaveCount(PROFILE.tables.card_preferences.length);
    await expect(rows.getByText('Loading card…')).toHaveCount(PROFILE.cards.length);
    // Every row already has its image slot, empty until the details arrive.
    await expect(rows.locator('.profile-card-thumb')).toHaveCount(PROFILE.cards.length);
    await expect(rows.locator('img')).toHaveCount(0);
    const tops = () => rows.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().top));
    const before = await tops();
    await expect(page).toHaveScreenshot('signed-in-loading.png');

    // Layout shift on screen while the details arrive, measured as CLS is: the page's own
    // layout-shift entries from here on.
    await page.evaluate(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__cls += entry.value;
      }).observe({ type: 'layout-shift' });
    });
    release();
    await expect(rows.getByText('Loading card…')).toHaveCount(0);
    await expect(rows.first().locator('.profile-card-name')).toHaveText(CARDS[0].name);
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const shift = await page.evaluate(() => window.__cls);
    expect(shift, 'layout shift on screen when card details arrived').toBeLessThan(0.02);

    // Rows below the screen too: a name keeps to one line and the Commander badge sits beside
    // Remove, so no row grows when its details arrive and none moves, on screen or below it.
    // The server can take a minute to wake, long enough to scroll down while rows still load.
    const after = await tops();
    const moved = Math.max(...after.map((top, i) => Math.abs(top - (before[i] ?? top))));
    test
      .info()
      .annotations.push({ type: 'rows moved below the screen (px)', description: `${moved}` });
    console.log(
      `[${test.info().project.name}] rows below the screen moved up to ${moved.toFixed(1)} px`,
    );
    expect(moved, 'rows below the screen moved when card details arrived (px)').toBeLessThan(1);
    await expectFitsWidth(page);
  });

  test('a card with no image keeps an empty card-shaped space', async ({ page, context }) => {
    await fakeSupabase(context, PROFILE, { cards: CARDS });
    await page.goto('/profile');
    const rows = page.locator('.profile-card-row');
    const withImage = rows.filter({ hasText: CARDS[0].name });
    const without = rows.filter({ hasText: CARDS[1].name });
    const image = withImage.locator('.profile-card-thumb img');
    await expect(image).toBeVisible();
    // The stand-in image actually drew, not a broken-image icon.
    expect(await image.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(without.locator('.profile-card-thumb img')).toHaveCount(0);

    const slot = await without.locator('.profile-card-thumb').boundingBox();
    const filled = await withImage.locator('.profile-card-thumb').boundingBox();
    expect(slot?.width).toBeGreaterThan(0);
    // Same size as a slot with an image in it, and a card's shape (488 x 680).
    expect(slot?.width).toBeCloseTo(filled?.width ?? 0, 0);
    expect(slot?.height).toBeCloseTo(filled?.height ?? 0, 0);
    expect((slot?.height ?? 0) / (slot?.width ?? 1)).toBeCloseTo(680 / 488, 1);

    await expect(withImage).toHaveScreenshot('row-with-image.png');
    await expect(without).toHaveScreenshot('row-without-image.png');
    await expect(page).toHaveScreenshot('signed-in.png');
  });

  test('the filter chips narrow the saved cards', async ({ page, context }) => {
    await fakeSupabase(context, PROFILE, { cards: CARDS });
    await page.goto('/profile');
    const rows = page.locator('.profile-card-row');
    await expect(rows).toHaveCount(PROFILE.cards.length);
    await expect(page.getByRole('heading', { name: 'Liked cards', exact: true })).toBeVisible();
    await expect(page.locator('.profile-section').first().locator('.profile-card-row')).toHaveCount(
      LIKED,
    );

    await page.getByRole('button', { name: /^Jank/ }).click();
    await expect(page.getByRole('button', { name: /^Jank/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(rows).toHaveCount(JANK);
    await expect(
      page.getByRole('heading', { name: 'Favourite jank cards', exact: true }),
    ).toBeVisible();

    const commanders = CARDS.filter((card) => card.isCommanderEligible).length;
    await page.getByRole('button', { name: /^Commanders/ }).click();
    await expect(rows).toHaveCount(commanders);
    await expect(rows.getByText('Commander', { exact: true })).toHaveCount(commanders);
  });

  // No screenshot shows this: the area is invisible (App.css, .profile-remove::before).
  test('Remove has a 44px tap area that leaves its neighbours alone', async ({ page, context }) => {
    const combos = PROFILE.tables.combo_preferences.map((row) => ({
      ...row,
      snapshot: { ...row.snapshot, permalink: 'https://commanderspellbook.com/combo/perf' },
    }));
    const tables = { ...PROFILE.tables, combo_preferences: combos };
    await fakeSupabase(context, { ...PROFILE, tables }, { cards: CARDS });
    await page.goto('/profile');

    // What sits just above Remove in each kind of row, if it can be tapped.
    for (const [row, above] of [
      ['.profile-card-row', '.profile-note-input'],
      ['.profile-combo-row', '.profile-combo-link'],
      ['.profile-name-row', null],
    ]) {
      const first = page.locator(row).first();
      await expect(first).toBeVisible();
      const { tapHeight, aboveKept } = await first.evaluate((el, selector) => {
        const button = el.querySelector('.profile-remove');
        button.scrollIntoView({ block: 'center' });
        const box = button.getBoundingClientRect();
        const x = box.left + box.width / 2;
        let tapHeight = 0;
        for (let y = box.top - 30; y < box.bottom + 30; y += 0.5) {
          if (document.elementFromPoint(x, y) === button) tapHeight += 0.5;
        }
        const neighbour = selector && el.querySelector(selector);
        const edge = neighbour?.getBoundingClientRect();
        const aboveKept =
          !neighbour ||
          document.elementFromPoint(edge.left + box.width / 2, edge.bottom - 1) === neighbour;
        return { tapHeight, aboveKept };
      }, above);
      expect(tapHeight, `${row}: height that taps Remove (px)`).toBeGreaterThanOrEqual(43.5);
      expect(aboveKept, `${row}: ${above} still takes its own taps`).toBe(true);
    }
  });
});
