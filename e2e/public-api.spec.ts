import { expect, test } from './fixtures';

// Public API: sign up → create a key (shown once) → call the API with X-API-Key → the listing it
// created appears on the website → the key is revoked → the API answers 401 → Swagger UI loads
// with a clean console. Unique username per run. (Written for `make e2e`; not run by its author.)
const stamp = Date.now().toString(36);
const username = `ak${stamp}`;
const password = 'e2e-password-123!';

test.describe('public API', () => {
  // The revoked key is used on purpose: Chrome logs nothing for page.request calls, but keep the
  // 401 declared in case the browser reports it.
  test.use({ allowedHttpErrors: [401] });

  test('key → create a listing through the API → visible on the website → revoke', async ({
    page,
  }) => {
    await page.goto('/signup');
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(`${username}@test.ma`);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Create a key: the full secret is in the dialog, once.
    await page.goto('/settings/api-keys');
    await page.getByLabel('Key name').fill('e2e script');
    await page.getByRole('button', { name: 'Create key' }).click();
    const secretBox = page.getByTestId('new-api-key');
    await expect(secretBox).toBeVisible();
    const key = (await secretBox.textContent())?.trim() ?? '';
    expect(key).toMatch(/^jotia_[A-Za-z0-9_-]{43}$/);
    await page.getByRole('button', { name: /I have copied it/ }).click();
    await expect(page.getByTestId('new-api-key')).toHaveCount(0);
    await expect(page.getByText('e2e script')).toBeVisible();
    await expect(page.getByText(key)).toHaveCount(0); // never shown again

    const headers = { 'X-API-Key': key };

    // No key → 401; the logged-in cookie of this browser is NOT enough.
    const noKey = await page.request.get('/api/public/v1/me/listings');
    expect(noKey.status()).toBe(401);

    const empty = await page.request.get('/api/public/v1/me/listings', { headers });
    expect(empty.status()).toBe(200);
    expect((await empty.json()).total).toBe(0);

    const title = `API bike ${stamp}`;
    const created = await page.request.post('/api/public/v1/listings', {
      headers,
      data: {
        title,
        description: 'Created with the public API',
        price: 450,
        negotiable: false,
        condition: 'GOOD',
        categoryKey: 'sports',
        cityKey: 'rabat',
      },
    });
    expect(created.status()).toBe(201);
    const listing = await created.json();

    // The website shows it.
    await page.goto(`/listings/${listing.id}`);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();

    // Revoke from the settings page (with confirmation): the API stops answering.
    await page.goto('/settings/api-keys');
    await page.getByRole('button', { name: 'Revoke e2e script' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Revoke key' }).click();
    await expect(page.getByText('Revoked', { exact: true })).toBeVisible();
    const afterRevoke = await page.request.get('/api/public/v1/me/listings', { headers });
    expect(afterRevoke.status()).toBe(401);
  });

  test('Swagger UI loads under our Content Security Policy with a clean console', async ({
    page,
  }) => {
    await page.goto('/api/public/docs/');
    await expect(page.getByRole('heading', { name: /jotia public API/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Authorize' })).toBeVisible();
    await expect(page.getByText('/listings').first()).toBeVisible();
    // The console guard (fixtures.ts) fails the test if Swagger UI logged anything.
  });
});
