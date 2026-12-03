import { createHmac } from 'node:crypto';
import { expect, test } from './fixtures';

// Signup → turn on 2FA (QR + key + first code) → save the backup codes → logout → login asks for a
// code → logout → login with a backup code → turn 2FA off with a fresh code.
// The authenticator app is replaced by a tiny TOTP function written here with node:crypto
// (the same RFC 6238 maths as the server: SHA-1, 6 digits, 30 s steps).

const stamp = Date.now().toString(36);
const username = `tf${stamp}`;
const email = `${username}@test.ma`;
const password = 'e2e-password-123!';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of text) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function codeForStep(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 15;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

// The server refuses a code whose step is not NEWER than the last accepted one (replay protection),
// so every use needs a new step: wait for the next 30 s boundary when the current one was used.
let lastStep = 0;
async function freshCode(secret: string): Promise<string> {
  let step = Math.floor(Date.now() / 30_000);
  while (step <= lastStep) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    step = Math.floor(Date.now() / 30_000);
  }
  lastStep = step;
  return codeForStep(secret, step);
}

test.describe('two-factor authentication', () => {
  // One test below deliberately sends a wrong code (400).
  test.use({ allowedHttpErrors: [400, 401] });
  test.setTimeout(120_000);

  test('enable, log in with a code, log in with a backup code, disable', async ({ page }) => {
    // Signup logs in.
    await page.goto('/signup');
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);

    // Step 1: QR + text key. A wrong code is refused with a translated message.
    await page.goto('/settings/security');
    await page.getByRole('button', { name: 'Turn on two-factor authentication' }).click();
    await expect(page.getByRole('img', { name: /QR code/ })).toBeVisible();
    const secret = (await page.getByText(/^[A-Z2-7]{32}$/).textContent())!;
    await page.getByLabel('6-digit code').fill('000000');
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    await expect(page.getByText(/Wrong code/)).toBeVisible();

    // Step 2: the right code → the 10 backup codes, shown once.
    await page.getByLabel('6-digit code').fill(await freshCode(secret));
    await page.getByRole('button', { name: 'Confirm and turn on' }).click();
    const list = page.getByRole('list', { name: 'Your backup codes' });
    await expect(list.getByRole('listitem')).toHaveCount(10);
    const backupCodes = await list.getByRole('listitem').allTextContents();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download (.txt)' }).click();
    expect((await download).suggestedFilename()).toBe('jotia-backup-codes.txt');
    await page.getByRole('button', { name: 'I saved them' }).click();
    await expect(page.getByText('10 backup codes left.')).toBeVisible();

    // Logout, then the password alone is not enough.
    const origin = new URL(page.url()).origin;
    expect(
      (await page.request.post('/api/auth/logout', { headers: { Origin: origin } })).status(),
    ).toBe(204);
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/login\/2fa/);
    expect((await page.request.get('/api/auth/me')).status()).toBe(401); // pending is not a login

    // Code of the app → logged in.
    await page.getByLabel('6-digit code').fill(await freshCode(secret));
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/$/);
    expect((await page.request.get('/api/auth/me')).status()).toBe(200);

    // Logout, login again, this time with a backup code.
    expect(
      (await page.request.post('/api/auth/logout', { headers: { Origin: origin } })).status(),
    ).toBe(204);
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page).toHaveURL(/\/login\/2fa/);
    await page.getByRole('button', { name: 'Use a backup code instead' }).click();
    await page.getByLabel('Backup code').fill(backupCodes[0]!);
    await page.getByRole('button', { name: 'Verify' }).click();
    await expect(page).toHaveURL(/\/$/);

    // Turn it off with a fresh code of the app (confirmation dialog).
    await page.goto('/settings/security');
    await expect(page.getByText('9 backup codes left.')).toBeVisible();
    await page.getByRole('button', { name: 'Turn off' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('6-digit code').fill(await freshCode(secret));
    await dialog.getByRole('button', { name: 'Turn off' }).click();
    await expect(
      page.getByRole('button', { name: 'Turn on two-factor authentication' }),
    ).toBeVisible();
  });
});
