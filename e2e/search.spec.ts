import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Search: seed 3 listings through the API, then type a word, filter by category, sort by price,
// use Back, reload, and search as a guest. Written for `make e2e` (not run by the subagent).
const stamp = Date.now().toString(36).replace(/[0-9]/g, 'x');
const word = `zq${stamp}`; // a word no other listing contains
const seller = `se${Date.now().toString(36)}`;
const password = 'e2e-password-123!';

const listings = [
  { title: `${word} Vélo`, price: 300, categoryKey: 'sports' },
  { title: `${word} Téléphone`, price: 100, categoryKey: 'phones' },
  { title: `${word} Canapé`, price: 200, categoryKey: 'furniture' },
];

async function signup(page: Page, username: string) {
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(`${username}@test.ma`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe('search', () => {
  test('type, filter, sort, Back, reload, and a guest can search', async ({ page, browser }) => {
    await signup(page, seller);
    const origin = new URL(page.url()).origin;
    for (const listing of listings) {
      const response = await page.request.post('/api/listings', {
        headers: { Origin: origin },
        data: {
          ...listing,
          description: 'Very good condition.',
          negotiable: false,
          condition: 'GOOD',
          cityKey: 'rabat',
        },
      });
      expect(response.status()).toBe(201);
    }

    // ---- type a word: the 3 listings appear, the URL follows ----
    await page.goto('/search');
    await page.getByLabel('Search listings').fill(word.toUpperCase()); // case does not matter
    await expect(page.getByText('3 results')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`q=${word}`, 'i'));

    // accents do not matter either
    await page.getByLabel('Search listings').fill(`${word} velo`);
    await expect(page.getByText('1 result', { exact: true })).toBeVisible();
    await page.getByLabel('Search listings').fill(word);
    await expect(page.getByText('3 results')).toBeVisible();

    // ---- filter by category ----
    await page.getByLabel('Category').selectOption('phones');
    await expect(page.getByText('1 result', { exact: true })).toBeVisible();
    await expect(page.getByText(`${word} Téléphone`)).toBeVisible();
    await expect(page).toHaveURL(/category=phones/);

    // ---- Back restores the previous filters ----
    await page.goBack();
    await expect(page.getByText('3 results')).toBeVisible();
    await expect(page.getByLabel('Category')).toHaveValue('');

    // ---- sort by price ascending: cheapest first ----
    await page.getByLabel('Sort by').selectOption('price_asc');
    await expect(page).toHaveURL(/sort=price_asc/);
    const cards = page.getByRole('main').getByRole('list').first().getByRole('link');
    await expect(cards.first()).toContainText(`${word} Téléphone`);
    await expect(cards.last()).toContainText(`${word} Vélo`);

    // ---- reload keeps everything ----
    await page.reload();
    await expect(page.getByLabel('Search listings')).toHaveValue(word);
    await expect(page.getByLabel('Sort by')).toHaveValue('price_asc');
    await expect(page.getByText('3 results')).toBeVisible();

    // ---- the navbar box shows the current query ----
    await expect(page.getByRole('searchbox', { name: 'Search jotia' }).first()).toHaveValue(word);

    // ---- a guest opens the shared link ----
    const context = await browser.newContext({ ignoreHTTPSErrors: true, baseURL: origin });
    const guest = await context.newPage();
    await guest.goto(`/search?q=${word}&sort=price_desc&maxPrice=250`);
    await expect(guest.getByText('2 results')).toBeVisible();
    await expect(guest.getByLabel('Maximum price (MAD)')).toHaveValue('250');
    await context.close();
  });
});
