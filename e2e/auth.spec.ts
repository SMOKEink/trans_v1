import { expect, test } from './fixtures';

// Signup → logged in → logout → login → sessions list → wrong password shows the translated error.
// Unique account per run: "e2e" + base36 time (starts with a letter, ≤ 20 characters).
const stamp = Date.now().toString(36);
const username = `e2e${stamp}`;
const email = `${username}@test.ma`;
const password = 'e2e-password-123!';

test.describe('accounts', () => {
  // These tests deliberately send a wrong password (401 on login, 400 on the change-password form).
  test.use({ allowedHttpErrors: [400, 401] });

  test('signup, logout, login, sessions list, wrong password', async ({ page }) => {
    // Signup logs the new user in and goes to the home page.
    await page.goto('/signup');
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Logged in: the server knows us.
    const me = await page.request.get('/api/auth/me');
    expect(me.status()).toBe(200);
    expect((await me.json()).username).toBe(username);

    // Logged-in users are sent away from /login.
    await page.goto('/login');
    await expect(page).toHaveURL(/\/$/);

    // Logout (the button comes with the layout; the API call is the same).
    const out = await page.request.post('/api/auth/logout', {
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(out.status()).toBe(204);

    // Guests are sent from the security page to the login page.
    await page.goto('/settings/security');
    await expect(page).toHaveURL(/\/login\?next=/);

    // Login brings us back to where we wanted to go.
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/security$/);

    // Sessions list: this browser is marked as current.
    await expect(page.getByRole('heading', { name: 'Where you are logged in' })).toBeVisible();
    await expect(page.getByText('This browser')).toBeVisible();

    // Wrong current password in the change-password form → translated field error.
    await page.getByLabel('Current password').first().fill('not-my-password!');
    await page.getByLabel('New password').fill('another-pass-456!');
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Wrong password.')).toBeVisible();
  });

  test('wrong password on the login page shows the translated error', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(`nobody${stamp}@test.ma`);
    await page.getByLabel('Password').fill('whatever-123!');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Email or password incorrect.');
  });

  test('the same error in French', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('combobox').first().selectOption('fr');
    await page.getByLabel('E-mail').fill(`nobody${stamp}@test.ma`);
    await page.getByLabel('Mot de passe').fill('whatever-123!');
    await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('E-mail ou mot de passe incorrect.');
  });
});
