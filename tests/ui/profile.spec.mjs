// /profile. Signed out it needs nothing; the signed-in checks use a stand-in Supabase and
// /api/cards (scripts/perf/fakes.mjs).
import { expect, expectFitsWidth, test } from './test.mjs';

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
