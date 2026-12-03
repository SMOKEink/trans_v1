import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Seller ratings, end to end: the seller publishes, the buyer contacts them, the seller marks the
// item sold to THAT buyer, the buyer rates 4 stars with a comment, the seller's public profile
// shows "4.0 / 5 (1 rating)" and the comment, the seller's bell shows the notification.
// Unique usernames per run. (Written for `make e2e`; not run by the subagent that wrote it.)
const stamp = Date.now().toString(36);
const sellerName = `rs${stamp}`;
const buyerName = `rb${stamp}`;
const password = 'e2e-password-123!';
const title = `Kettle ${stamp}`;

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

// Writes with the session cookie need the Origin header, like a real browser call.
const originOf = (page: Page) => ({ Origin: new URL(page.url()).origin });

test.describe('ratings', () => {
  test('buyer rates the seller after the sale; profile average and bell', async ({
    page,
    browser,
  }) => {
    // ---- the seller publishes (through the API: the sell form is tested elsewhere) ----
    await signup(page, sellerName);
    const created = await page.request.post('/api/listings', {
      headers: originOf(page),
      data: {
        title,
        description: 'Electric kettle, works well.',
        price: 120,
        negotiable: false,
        condition: 'GOOD',
        categoryKey: 'furniture',
        cityKey: 'rabat',
      },
    });
    expect(created.status()).toBe(201);
    const listing = (await created.json()) as { id: string };

    // ---- the buyer contacts the seller and writes one message ----
    const buyerSide = await newVisitor(browser, page);
    const b = buyerSide.page;
    await signup(b, buyerName);
    await b.goto(`/listings/${listing.id}`);
    await b.getByRole('link', { name: 'Contact the seller' }).click();
    await expect(b).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    const box = b.getByRole('textbox', { name: 'Write a message' });
    await box.fill('Salam, I would like to buy it.');
    await box.press('Enter');
    // scoped to the open thread: on wide screens the inbox shows the same text as a preview
    await expect(
      b
        .getByRole('region', { name: /^Conversation with/ })
        .getByText('Salam, I would like to buy it.'),
    ).toBeVisible();

    // ---- the seller marks it sold to that buyer ----
    await page.goto(`/listings/${listing.id}`);
    await page.getByRole('button', { name: 'Mark as sold' }).click();
    await page.getByLabel(buyerName).check();
    await page.getByRole('button', { name: 'Confirm sale' }).click();
    await expect(page.getByRole('main').getByText('Sold', { exact: true })).toBeVisible();

    // ---- the buyer opens the sold listing (still visible to them) and rates 4 stars ----
    await b.goto(`/listings/${listing.id}`);
    const main = b.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Rate the seller' })).toBeVisible();
    await main.getByRole('radio', { name: '4 out of 5' }).check({ force: true });
    await main.getByLabel(/Comment/).fill('Smooth and friendly sale.');
    await main.getByRole('button', { name: 'Send my rating' }).click();
    await expect(b.getByText('Thank you! Your rating was sent.')).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Your rating' })).toBeVisible();
    await expect(main.getByRole('img', { name: '4 out of 5' })).toBeVisible();
    await expect(main.getByRole('button', { name: 'Send my rating' })).toHaveCount(0);

    // ---- the seller's public profile: average, count and the comment ----
    await b.goto(`/u/${sellerName}`);
    const profile = b.getByRole('main');
    await expect(profile.getByText('4.0 / 5 (1 rating)')).toBeVisible();
    await expect(profile.getByText('Smooth and friendly sale.')).toBeVisible();
    await expect(profile.getByRole('link', { name: buyerName })).toBeVisible();

    // ---- the seller's bell shows the rating ----
    await page.goto('/notifications');
    await expect(
      page.getByRole('main').getByText(new RegExp(`rated you 4 out of 5 for “${title}”`)),
    ).toBeVisible();

    await buyerSide.context.close();
  });
});
