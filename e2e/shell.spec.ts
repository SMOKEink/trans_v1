import { expect, test } from './fixtures';

test.describe('app shell', () => {
  test('home page loads with the brand and legal links', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'jotia' }).first()).toBeVisible();
    await expect(page.getByRole('contentinfo')).toBeVisible();
  });

  test('switching to Arabic flips the page right-to-left, and back', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('combobox').first().selectOption('ar');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
    await page.reload(); // the choice is remembered
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('combobox').first().selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  });

  test('unknown page shows the 404 page; Back and Forward work', async ({ page }) => {
    await page.goto('/');
    await page.goto('/this/does/not/exist');
    await expect(page.getByText('404')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await expect(page.getByText('404')).toBeVisible();
  });

  test('/metrics is not reachable through nginx', async ({ request }) => {
    const res = await request.get('/metrics');
    expect(res.status()).toBe(404);
  });
});
