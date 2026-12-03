import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';

// F11: roles, admin users, audit log, account deletion.
//
// 1. Self-service deletion (fully runnable, no secret needed): signup → Settings → "Delete my
//    account" → logged out → the public profile is a 404 → the same email can sign up again.
// 2. Staff pages: never logs in as the real super admins (their password is secret). `make e2e`
//    (scripts/e2e.sh) creates a fresh ADMIN each run — a normal signup promoted with SQL inside the
//    database container — and passes it as E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD. Running Playwright
//    directly without them skips this part.

const stamp = Date.now().toString(36);
const password = 'e2e-password-123!';

async function signup(page: Page, username: string, email: string) {
  await page.goto('/signup');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe('delete my account', () => {
  // The wrong-password attempt answers 400, and the profile of a deleted user 404.
  test.use({ allowedHttpErrors: [400, 404] });

  test('signup → delete → logged out → profile 404 → sign up again with the same email', async ({
    page,
  }) => {
    const username = `del${stamp}`;
    const email = `${username}@test.ma`;
    await signup(page, username, email);

    await page.goto('/settings/profile');
    await expect(page.getByRole('heading', { name: 'Delete my account' })).toBeVisible();
    await page.getByRole('button', { name: 'Delete my account…' }).click();

    // Wrong password first: translated field error, the account is still there.
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Your password').fill('not-my-password!');
    await dialog.getByRole('button', { name: 'Delete my account for good' }).click();
    await expect(dialog.getByText('Wrong password.')).toBeVisible();
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);

    // Right password: deleted, back on the home page, logged out.
    await dialog.getByLabel('Your password').fill(password);
    await dialog.getByRole('button', { name: 'Delete my account for good' }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('Your account has been deleted.')).toBeVisible();
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);

    // The public profile is gone (404 page).
    await page.goto(`/u/${username}`);
    await expect(
      page.getByText('This page does not exist or is no longer available.'),
    ).toBeVisible();

    // The email is free again.
    await signup(page, `${username}b`, email);
  });
});

test.describe('staff pages', () => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!adminEmail || !adminPassword, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run');
  test.use({ allowedHttpErrors: [403, 409] });

  test('a plain user sees the staff-only page; an admin bans, unbans and finds it in the audit log', async ({
    page,
    browser,
  }) => {
    // 1. A plain user and a victim.
    const victim = `vic${stamp}`;
    const victimContext = await browser.newContext({ ignoreHTTPSErrors: true });
    const victimPage = await victimContext.newPage();
    await signup(victimPage, victim, `${victim}@test.ma`);
    await victimPage.goto('/admin/users');
    await expect(victimPage.getByRole('heading', { name: 'Staff only' })).toBeVisible();

    // 2. The admin logs in through the form (never through a test-only route).
    await page.goto('/login');
    await page.getByLabel('Email').fill(adminEmail!);
    await page.getByLabel('Password').fill(adminPassword!);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // 3. Find the victim and ban them with a reason.
    await page.goto('/admin/users');
    await page.getByLabel('Search by username').fill(victim);
    await page.getByRole('link', { name: new RegExp(victim) }).click();
    await page.getByRole('button', { name: 'Ban', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Ban this user' }).click();
    await expect(dialog.getByText('Required.')).toBeVisible();
    await dialog.getByLabel('Reason').fill('E2E ban');
    await dialog.getByRole('button', { name: 'Ban this user' }).click();
    await expect(page.getByText('User banned.')).toBeVisible();
    // (shown both in the ban status and in the history list)
    await expect(page.getByText('Reason: E2E ban').first()).toBeVisible();

    // 4. The victim's open session is already dead.
    expect((await victimContext.request.get('/api/auth/me')).status()).toBe(401);

    // 5. Unban, then the audit log lists both actions (newest first).
    await page.getByRole('button', { name: 'Unban' }).click();
    await expect(page.getByText('User unbanned.')).toBeVisible();
    await page.goto('/admin/audit');
    // (entries only: the action filter's <option>s contain the same words but are hidden)
    const entries = page.getByRole('main').getByRole('listitem');
    await expect(entries.filter({ hasText: 'unbanned' }).first()).toBeVisible();
    await expect(
      entries.filter({ has: page.getByText('banned', { exact: true }) }).first(),
    ).toBeVisible();
    await victimContext.close();
  });
});
