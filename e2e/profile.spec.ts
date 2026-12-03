import { expect, test } from './fixtures';

// Signup → settings/profile → change bio → upload an avatar → the picture shows in the navbar and
// on the public profile /u/<name>. Unique account per run.
const stamp = Date.now().toString(36);
const username = `pf${stamp}`;
const password = 'e2e-password-123!';

// A real 1x1 PNG (the server re-encodes it to a 256x256 WebP).
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('profile', () => {
  test('edit bio, upload and remove an avatar, public profile', async ({ page, browser }) => {
    await page.goto('/signup');
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(`${username}@test.ma`);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    await page.goto('/settings/profile');
    await expect(page.getByRole('heading', { name: 'Profile settings' })).toBeVisible();

    // Bio
    await page.getByLabel('Bio').fill('I sell old books and bikes.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Profile saved.')).toBeVisible();

    // Avatar: the (tiny) upload is instant; the progress bar is shown while it runs.
    await page.locator('input[type=file]').setInputFiles({
      name: 'me.png',
      mimeType: 'image/png',
      buffer: PNG_1X1,
    });
    await expect(page.getByText('Photo updated.')).toBeVisible();
    const avatar = page.locator('main img[src^="/uploads/public/avatars/"]').first();
    await expect(avatar).toBeVisible();
    await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
    // nginx really serves the stored WebP
    const src = await avatar.getAttribute('src');
    const file = await page.request.get(src!);
    expect(file.status()).toBe(200);
    expect(file.headers()['content-type']).toContain('image/webp');

    // A guest (new browser context) sees the public profile: bio and avatar, no email.
    const guest = await browser.newContext({
      ignoreHTTPSErrors: true,
      baseURL: new URL(page.url()).origin,
    });
    const guestPage = await guest.newPage();
    await guestPage.goto(`/u/${username}`);
    await expect(guestPage.getByRole('heading', { name: username })).toBeVisible();
    await expect(guestPage.getByText('I sell old books and bikes.')).toBeVisible();
    await expect(guestPage.getByText('No ratings yet').first()).toBeVisible();
    await expect(guestPage.getByText(`${username}@test.ma`)).toHaveCount(0);
    await guest.close();

    // The owner sees an "Edit profile" link on the public page.
    await page.goto(`/u/${username}`);
    await expect(page.getByRole('link', { name: 'Edit profile' })).toBeVisible();

    // Remove the avatar → default picture again.
    await page.goto('/settings/profile');
    await page.getByRole('button', { name: 'Remove photo' }).click();
    await expect(page.getByText('Photo removed.')).toBeVisible();
    await expect(page.locator('main img[src^="/uploads/public/avatars/"]')).toHaveCount(0);
  });

  test.describe('unknown user', () => {
    test.use({ allowedHttpErrors: [404] });

    test('shows the 404 page', async ({ page }) => {
      await page.goto('/u/nobody-here-at-all');
      await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    });
  });
});
