import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Sell an item with a photo → listing page → edit the price → reserve → visible on the home page
// for a guest → a second user saves it → the seller removes it → the guest gets the 404 page.
// Unique usernames per run. (Written for `make e2e`; not run by the subagent that wrote it.)
const stamp = Date.now().toString(36);
const seller = `sl${stamp}`;
const fan = `fn${stamp}`;
const password = 'e2e-password-123!';
const title = `Vélo ${stamp}`;

// A real 1x1 PNG (the server re-encodes it to a WebP + thumbnail).
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function signup(page: Page, username: string) {
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(`${username}@test.ma`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function newVisitor(browser: Browser, page: Page) {
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: new URL(page.url()).origin,
  });
  return { context, page: await context.newPage() };
}

test.describe('listings', () => {
  // The guest deliberately opens a removed listing: Chrome logs the 404 answer.
  test.use({ allowedHttpErrors: [404] });

  test('sell with a photo, edit, reserve, favorite, remove', async ({ page, browser }) => {
    await signup(page, seller);

    // ---- sell ----
    await page.goto('/sell');
    await page.getByLabel('Title').fill(title);
    await page.getByLabel('Description').fill('Almost new city bike.\nSecond line.');
    await page.getByLabel('Price', { exact: true }).fill('1500');
    await page.getByLabel('Category').selectOption('sports');
    await page.getByLabel('City').selectOption('rabat');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Listing published.')).toBeVisible();

    // photo step
    await page.locator('input[type=file]').setInputFiles({
      name: 'bike.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await expect(page.locator('main img[src^="/uploads/public/listings/"]').first()).toBeVisible();
    await page.getByRole('button', { name: 'See my listing' }).click();

    // ---- listing page ----
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/1,500/).first()).toBeVisible();
    const photo = page.locator('main img[src^="/uploads/public/listings/"]').first();
    await expect(photo).toBeVisible();
    const file = await page.request.get((await photo.getAttribute('src'))!);
    expect(file.status()).toBe(200);
    const listingUrl = page.url();

    // ---- edit the price ----
    await page.getByRole('link', { name: 'Edit' }).click();
    await page.getByLabel('Price', { exact: true }).fill('1200');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Listing saved.')).toBeVisible();
    await expect(page.getByText(/1,200/).first()).toBeVisible();

    // ---- reserve ----
    await page.getByRole('button', { name: 'Mark as reserved' }).click();
    await expect(page.getByText('Listing reserved.')).toBeVisible();
    await expect(page.getByText('Reserved', { exact: true }).first()).toBeVisible();

    // ---- a guest finds it on the home page ----
    const guest = await newVisitor(browser, page);
    await guest.page.goto('/');
    await expect(guest.page.getByRole('link', { name: new RegExp(title) })).toBeVisible();

    // ---- a second user saves it ----
    const second = await newVisitor(browser, page);
    await signup(second.page, fan);
    await second.page.goto(listingUrl);
    await second.page.getByRole('button', { name: 'Save' }).click();
    await expect(second.page.getByText('Added to your favorites.')).toBeVisible();
    await second.page.goto('/me/favorites');
    await expect(second.page.getByRole('link', { name: new RegExp(title) })).toBeVisible();

    // ---- the seller removes it ----
    await page.goto('/me/listings');
    await page.getByRole('tab', { name: 'Reserved' }).click();
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await page.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByText('Listing removed.')).toBeVisible();
    await page.getByRole('tab', { name: 'Removed' }).click();
    await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();

    // ---- the guest now gets the 404 page; the favorite is gone ----
    await guest.page.goto(listingUrl);
    await expect(guest.page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await second.page.goto('/me/favorites');
    await expect(second.page.getByText('No favorites yet')).toBeVisible();

    await guest.context.close();
    await second.context.close();
  });
});
