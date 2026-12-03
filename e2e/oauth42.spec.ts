import { expect, test } from './fixtures';

// F13: 42 login. The E2E stack has NO real 42 credentials (and CI must never call the real 42), so
// here we check what a visitor sees when 42 login is not configured: a disabled button with an
// explanation, and the translated "unavailable" page behind a 503.
//
// A real login through 42 cannot be automated (it needs a human with a 42 account). To try it by
// hand: put FORTY_TWO_CLIENT_ID / FORTY_TWO_CLIENT_SECRET in .env, run `make`, click "Log in with 42".
// Set E2E_FORTY_TWO_CONFIGURED=1 when the stack has real credentials: these tests are then skipped.

const configured = process.env.E2E_FORTY_TWO_CONFIGURED === '1';

test.describe('42 login without credentials', () => {
  test.skip(configured, 'the stack has real 42 credentials');
  // Opening /api/auth/42 answers 503 (then the page moves on by itself).
  test.use({ allowedHttpErrors: [503] });

  test('login and signup show the 42 button disabled, with the translated reason', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: 'Log in with 42' })).toBeDisabled();
    await expect(page.getByText('42 login is not available on this site right now.')).toBeVisible();

    await page.goto('/signup');
    await expect(page.getByRole('button', { name: 'Sign up with 42' })).toBeDisabled();
  });

  test('the answer of /api/auth/42 is a 503 and the browser lands on the translated page', async ({
    page,
  }) => {
    const status = await page.request.get('/api/auth/42', { maxRedirects: 0 });
    expect(status.status()).toBe(503);

    await page.goto('/api/auth/42');
    await expect(page).toHaveURL(/\/login\/42-unavailable$/);
    await expect(page.getByRole('heading', { name: '42 login unavailable' })).toBeVisible();
    await page.getByRole('link', { name: 'Log in with email' }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('the login page shows a translated message for a failed 42 login', async ({ page }) => {
    await page.goto('/login?error=OAUTH_DENIED');
    await expect(page.getByRole('alert')).toContainText('You cancelled the 42 login.');
  });

  test('a callback without the state cookie never logs anyone in (CSRF protection)', async ({
    page,
  }) => {
    // Without credentials the callback answers the same 503 page; with credentials it redirects to
    // /login?error=OAUTH_STATE_INVALID. Either way: no session.
    await page.goto('/api/auth/42/callback?code=forged&state=forged');
    expect((await page.request.get('/api/auth/me')).status()).toBe(401);
  });
});
