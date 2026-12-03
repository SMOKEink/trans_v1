import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The bell, live: B favorites A's listing, A changes the price, B's counter goes up WITHOUT a
// reload (and no pop-up appears), B opens the bell and reads "price changed" with both prices,
// clicks it (goes to the listing, counter goes down), and a second price change does not add a
// second row (grouped) but brings the same one back to unread.
// Unique usernames per run. (Written for `make e2e`; not run by the subagent that wrote it.)
const stamp = Date.now().toString(36);
const sellerName = `ns${stamp}`;
const buyerName = `nb${stamp}`;
const password = 'e2e-password-123!';
const title = `Lamp ${stamp}`;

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

test.describe('notifications', () => {
  test('live bell counter, grouped price change, click goes to the listing', async ({
    page,
    browser,
  }) => {
    // ---- A (seller) publishes a listing ----
    await signup(page, sellerName);
    const created = await page.request.post('/api/listings', {
      headers: originOf(page),
      data: {
        title,
        description: 'A nice lamp.',
        price: 300,
        negotiable: false,
        condition: 'GOOD',
        categoryKey: 'furniture',
        cityKey: 'rabat',
      },
    });
    expect(created.status()).toBe(201);
    const listing = (await created.json()) as { id: string };

    // ---- B favorites it and stays on the home page ----
    const buyerSide = await newVisitor(browser, page);
    const b = buyerSide.page;
    await signup(b, buyerName);
    await b.goto(`/listings/${listing.id}`);
    await b.getByRole('button', { name: 'Save' }).click();
    await expect(b.getByText('Added to your favorites.')).toBeVisible();
    await b.goto('/');
    await expect(b.getByRole('button', { name: 'Notifications' })).toBeVisible();

    // ---- A changes the price: B's counter goes up live, with no pop-up ----
    const change = (price: number) =>
      page.request.patch(`/api/listings/${listing.id}`, {
        headers: originOf(page),
        data: { price },
      });
    expect((await change(250)).status()).toBe(200);
    await expect(b.getByRole('button', { name: '1 unread notification' })).toBeVisible();
    await expect(b.getByRole('status')).toHaveCount(0); // no toast for incoming notifications

    // ---- B opens the bell: the sentence has both prices ----
    await b.getByRole('button', { name: '1 unread notification' }).click();
    const panel = b.getByRole('region', { name: 'Notifications' });
    const item = panel.getByRole('link', { name: new RegExp(`changed the price of “${title}”`) });
    await expect(item).toBeVisible();
    await expect(item).toContainText('300');
    await expect(item).toContainText('250');

    // ---- B clicks it: the listing opens and the counter goes down ----
    await item.click();
    await expect(b).toHaveURL(new RegExp(`/listings/${listing.id}$`));
    await expect(b.getByRole('button', { name: 'Notifications' })).toBeVisible();

    // ---- a second change: same row (grouped), back to unread ----
    expect((await change(200)).status()).toBe(200);
    await expect(b.getByRole('button', { name: '1 unread notification' })).toBeVisible();
    await b.goto('/notifications');
    await expect(b.getByRole('main').getByRole('listitem')).toHaveCount(1);
    await expect(b.getByRole('main').getByRole('listitem').first()).toContainText('250');
    await expect(b.getByRole('main').getByRole('listitem').first()).toContainText('200');

    // ---- mark all as read, then delete ----
    await b.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(b.getByText('All notifications marked as read.')).toBeVisible();
    await expect(b.getByRole('button', { name: 'Notifications' })).toBeVisible();
    await b.getByRole('button', { name: 'Delete' }).click();
    await expect(b.getByText('No notifications yet')).toBeVisible();

    await buyerSide.context.close();
  });
});
