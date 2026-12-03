import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// Two browsers, two new users: request from the profile → accept on /friends → online dot →
// closing a page shows "offline" after the 10 s grace → blocking removes the friend.
const stamp = Date.now().toString(36);
const password = 'e2e-password-123!';

async function newUser(browser: Browser, baseURL: string, username: string): Promise<Page> {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, baseURL });
  const page = await context.newPage();
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(`${username}@test.ma`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  return page;
}

test('friends: request, accept, presence with grace period, block', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const nameA = `fa${stamp}`;
  const nameB = `fb${stamp}`;
  const a = await newUser(browser, baseURL!, nameA);
  const b = await newUser(browser, baseURL!, nameB);

  // A sends a request from B's public profile.
  await a.goto(`/u/${nameB}`);
  await a.getByRole('button', { name: 'Add friend' }).click();
  await expect(a.getByText('Friend request sent.')).toBeVisible();
  await expect(a.getByRole('button', { name: 'Cancel request' })).toBeVisible();

  // B accepts on /friends (the request appears live, no reload needed).
  await b.goto('/friends');
  await b.getByRole('tab', { name: /Requests/ }).click();
  await expect(b.getByRole('link', { name: nameA })).toBeVisible();
  await b.getByRole('button', { name: 'Accept' }).click();
  await expect(b.getByText('Friend request accepted.')).toBeVisible();

  // A sees B in the friends list, online (B has a page open).
  await a.goto('/friends');
  const rowOfB = a.getByRole('listitem').filter({ has: a.getByRole('link', { name: nameB }) });
  await expect(rowOfB.getByText('online', { exact: true })).toBeVisible();

  // B closes its page: after the 10 s grace period A sees "offline" (no reload on A's side).
  await b.close();
  await expect(rowOfB.getByText('offline', { exact: true })).toBeVisible({ timeout: 25_000 });

  // A only sees the friends section of B's profile because they are friends.
  await a.goto(`/u/${nameB}`);
  await expect(a.getByRole('heading', { name: 'Friends', exact: true })).toBeVisible();

  // A blocks B: B disappears from A's friends and appears in "Blocked".
  await a.getByRole('button', { name: 'Block' }).click();
  await a.getByRole('dialog').getByRole('button', { name: 'Block' }).click();
  await expect(a.getByText('Member blocked.')).toBeVisible();
  await a.goto('/friends');
  await expect(a.getByRole('link', { name: nameB })).toHaveCount(0);
  await a.getByRole('tab', { name: 'Blocked' }).click();
  await expect(a.getByRole('link', { name: nameB })).toBeVisible();
});
