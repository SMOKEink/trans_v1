import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// The open conversation. On wide screens the inbox (next to it) shows the last message as a preview,
// so message texts must be looked for inside the thread only.
const openThread = (p: Page) => p.getByRole('region', { name: /^Conversation with/ });

// Two browsers chatting live: the buyer contacts the seller, the seller sees the message (and the
// unread badge) without reloading, replies, the buyer sends a picture, a third user cannot fetch
// that picture, and when the seller removes the listing the chat becomes read-only.
// Unique usernames per run. (Written for `make e2e`; not run by the subagent that wrote it.)
const stamp = Date.now().toString(36);
const seller = `cs${stamp}`;
const buyer = `cb${stamp}`;
const stranger = `cx${stamp}`;
const password = 'e2e-password-123!';
const title = `Table ${stamp}`;

// A real 1x1 PNG (the server re-encodes it to a WebP + preview).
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

// Writes with the session cookie need the Origin header, like a real browser call.
const originOf = (page: Page) => ({ Origin: new URL(page.url()).origin });

test.describe('chat', () => {
  // Another user deliberately asks for a file that is not theirs: the 404 is expected.
  test.use({ allowedHttpErrors: [404, 403] });

  test('contact, live messages, unread badge, picture, private file, read-only after removal', async ({
    page,
    browser,
  }) => {
    // ---- the seller signs up and publishes a listing (through the API: the sell form is tested elsewhere) ----
    await signup(page, seller);
    const created = await page.request.post('/api/listings', {
      headers: originOf(page),
      data: {
        title,
        description: 'Solid wooden table.',
        price: 800,
        negotiable: true,
        condition: 'GOOD',
        categoryKey: 'furniture',
        cityKey: 'rabat',
      },
    });
    expect(created.status()).toBe(201);
    const listing = (await created.json()) as { id: string };

    // ---- the buyer opens the listing and clicks "Contact the seller" ----
    const buyerSide = await newVisitor(browser, page);
    await signup(buyerSide.page, buyer);
    await buyerSide.page.goto(`/listings/${listing.id}`);
    await buyerSide.page.getByRole('link', { name: 'Contact the seller' }).click();
    await expect(buyerSide.page).toHaveURL(/\/messages\/[0-9a-f-]{36}$/);
    await expect(buyerSide.page.getByRole('link', { name: title })).toBeVisible();

    // the seller is on the home page: the message must arrive WITHOUT a reload
    await page.goto('/');

    // ---- the buyer writes ----
    const buyerBox = buyerSide.page.getByRole('textbox', { name: 'Write a message' });
    await buyerBox.fill('Salam, is it available?');
    await buyerBox.press('Enter');
    await expect(openThread(buyerSide.page).getByText('Salam, is it available?')).toBeVisible();

    // ---- the seller sees the unread badge live, opens the chat, replies ----
    const badge = page.getByRole('link', { name: 'Messages, 1 unread' });
    await expect(badge).toBeVisible();
    await badge.click();
    await expect(page).toHaveURL(/\/messages$/);
    await page.getByRole('link', { name: new RegExp(title) }).click();
    await expect(openThread(page).getByText('Salam, is it available?')).toBeVisible();
    await expect(page.getByRole('link', { name: /Messages, \d+ unread/ })).toHaveCount(0); // read now
    const sellerBox = page.getByRole('textbox', { name: 'Write a message' });
    await sellerBox.fill('Yes it is.');
    await sellerBox.press('Enter');
    await expect(openThread(buyerSide.page).getByText('Yes it is.')).toBeVisible(); // live on the buyer's side

    // ---- the buyer sends a picture; the seller sees the preview without reloading ----
    await buyerSide.page.locator('input[type=file]').setInputFiles({
      name: 'table.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    const preview = page.getByAltText('table.png');
    await expect(preview).toBeVisible();
    const previewUrl = (await preview.getAttribute('src'))!;
    expect(previewUrl).toMatch(/^\/api\/attachments\/[0-9a-f-]{36}\?preview=1$/);
    const own = await page.request.get(previewUrl);
    expect(own.status()).toBe(200);
    expect(own.headers()['x-content-type-options']).toBe('nosniff');
    expect(own.headers()['content-security-policy']).toBe('sandbox');

    // ---- a third logged-in user cannot fetch that private file: 404 ----
    const strangerSide = await newVisitor(browser, page);
    await signup(strangerSide.page, stranger);
    const refused = await strangerSide.page.request.get(previewUrl);
    expect(refused.status()).toBe(404);
    await strangerSide.context.close();

    // ---- the seller removes the listing: the buyer's chat becomes read-only ----
    const removed = await page.request.delete(`/api/listings/${listing.id}`, {
      headers: originOf(page),
    });
    expect(removed.status()).toBe(204);
    await expect(
      buyerSide.page.getByText(/This listing was removed: you can read the conversation/),
    ).toBeVisible();
    await expect(buyerSide.page.getByRole('textbox', { name: 'Write a message' })).toBeDisabled();
    // the title and the "Removed" status are still shown to the chat members
    // (scoped to the open conversation: on wide screens the inbox shows the same title)
    const thread = buyerSide.page.getByRole('region', { name: /^Conversation with/ });
    await expect(thread.getByText(title)).toBeVisible();
    await expect(thread.getByText('Removed', { exact: true })).toBeVisible();

    await buyerSide.context.close();
  });
});
