import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';

// F14: reports and moderation. A seller publishes a listing, a second user reports it, an admin
// (provided by `make e2e` as E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD; the test is skipped without
// them) removes it from the queue with a reason. Both users see their bell, a guest sees the 404.
// (Written for `make e2e`; not run by the subagent that wrote it.)
const stamp = Date.now().toString(36);
const sellerName = `ms${stamp}`;
const reporterName = `mr${stamp}`;
const password = 'e2e-password-123!';
const title = `Fake watch ${stamp}`;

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

test.describe('reports and moderation', () => {
  const adminEmail = process.env.E2E_ADMIN_EMAIL;
  const adminPassword = process.env.E2E_ADMIN_PASSWORD;
  test.skip(!adminEmail || !adminPassword, 'set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run');
  test.use({ allowedHttpErrors: [404] });

  test('report a listing → admin removes it with a reason → both bells → 404 for a guest', async ({
    page,
    browser,
  }) => {
    // ---- the seller publishes (through the API: the sell form is tested elsewhere) ----
    await page.goto('/');
    await signup(page, sellerName);
    const created = await page.request.post('/api/listings', {
      headers: { Origin: new URL(page.url()).origin },
      data: {
        title,
        description: 'Looks too good to be true.',
        price: 100,
        negotiable: false,
        condition: 'GOOD',
        categoryKey: 'other',
        cityKey: 'casablanca',
      },
    });
    expect(created.status()).toBe(201);
    const listingId = ((await created.json()) as { id: string }).id;

    // ---- a second user reports it ----
    const reporter = await newVisitor(browser, page);
    await signup(reporter.page, reporterName);
    await reporter.page.goto(`/listings/${listingId}`);
    const main = reporter.page.getByRole('main');
    await main.getByRole('button', { name: 'Report this listing' }).click();
    const reportDialog = reporter.page.getByRole('dialog');
    await reportDialog.getByLabel(/^Forbidden item/).check();
    await expect(
      reportDialog.getByRole('link', { name: 'See the list of forbidden items' }),
    ).toBeVisible();
    await reportDialog.getByLabel('Details').fill('E2E: this is a counterfeit watch');
    await reportDialog.getByRole('button', { name: 'Send the report' }).click();
    await expect(reporter.page.getByText('Thanks, our moderators will review it.')).toBeVisible();

    // ---- reporting twice is refused with a translated message ----
    await main.getByRole('button', { name: 'Report this listing' }).click();
    await reporter.page
      .getByRole('dialog')
      .getByRole('button', { name: 'Send the report' })
      .click();
    await expect(
      reporter.page.getByText('You already reported this. A moderator will look at it.'),
    ).toBeVisible();

    // ---- the admin opens the queue and removes the listing ----
    const staff = await newVisitor(browser, page);
    await staff.page.goto('/login');
    await staff.page.getByLabel('Email').fill(adminEmail!);
    await staff.page.getByLabel('Password').fill(adminPassword!);
    await staff.page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(staff.page).toHaveURL(/\/$/);
    await staff.page.goto('/mod/reports');
    const staffMain = staff.page.getByRole('main');
    const card = staffMain.getByRole('listitem').filter({ hasText: title });
    await expect(card).toBeVisible();
    await expect(card).toContainText('E2E: this is a counterfeit watch');
    await card.getByRole('button', { name: 'Remove the listing' }).click();
    const removeDialog = staff.page.getByRole('dialog');
    await removeDialog.getByLabel('Reason').fill('E2E: counterfeit item');
    await removeDialog.getByRole('button', { name: 'Remove the listing' }).click();
    await expect(staff.page.getByText('Listing removed.')).toBeVisible();
    await staffMain.getByRole('tab', { name: 'Resolved' }).click();
    await expect(staffMain.getByRole('listitem').filter({ hasText: title })).toBeVisible();

    // ---- the seller's bell shows the removal with the reason ----
    await page.goto('/notifications');
    await expect(
      page.getByRole('main').getByText(new RegExp(`“${title}” was removed by a moderator`)),
    ).toBeVisible();
    await expect(page.getByRole('main').getByText(/E2E: counterfeit item/)).toBeVisible();

    // ---- the reporter's bell: "report handled", nothing more ----
    await reporter.page.goto('/notifications');
    await expect(
      reporter.page.getByRole('main').getByText('A moderator handled your report. Thank you.'),
    ).toBeVisible();

    // ---- a guest now gets the 404 page ----
    const guest = await newVisitor(browser, page);
    await guest.page.goto(`/listings/${listingId}`);
    await expect(
      guest.page.getByText('This page does not exist or is no longer available.'),
    ).toBeVisible();

    await Promise.all([reporter.context.close(), staff.context.close(), guest.context.close()]);
  });
});
