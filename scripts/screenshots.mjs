// Takes screenshots of EVERY page (English + Arabic, desktop 1440 px + phone 390 px) for the team
// to review the visual design (docs/design/06-lovable-design.md §7).
// Usage (stack running): node scripts/screenshots.mjs [baseUrl]  → docs/screenshots/lovable/*.png
// It creates throw-away accounts, a listing, a conversation, a friend request and a report through
// the normal API, so it never needs any password from .env. Staff pages are included when
// E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD are set (scripts/screenshots.sh does it).
// The run fails if any page logs a console error or warning.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'https://localhost:8443';
const out = 'docs/screenshots/lovable';
mkdirSync(out, { recursive: true });

const stamp = Date.now().toString(36);
const browser = await chromium.launch();
const problems = [];
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const headers = { Origin: base };

async function newContext(lang, viewport) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, locale: lang, viewport });
  await context.addInitScript((l) => localStorage.setItem('jotia.language', l), lang);
  return context;
}

async function signup(context, username, language = 'EN') {
  const res = await context.request.post(`${base}/api/auth/signup`, {
    headers,
    data: { username, email: `${username}@shots.ma`, password: 'shots-password-1!', language },
  });
  if (!res.ok()) throw new Error(`signup ${username}: ${res.status()}`);
  return (await (await context.request.get(`${base}/api/auth/session`)).json()).user;
}

async function login(context, email, password, lang) {
  const res = await context.request.post(`${base}/api/auth/login`, {
    headers,
    data: { email, password },
  });
  if (!res.ok()) throw new Error(`login ${email}: ${res.status()}`);
  // The profile language wins once logged in: set it to the language of this run.
  await context.request.patch(`${base}/api/auth/me/language`, {
    headers,
    data: { language: lang.toUpperCase() },
  });
}

async function shoot(page, path, name) {
  page.removeAllListeners('console');
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`${name}: ${m.text()}`);
  });
  await page.goto(`${base}${path}`);
  await page.waitForLoadState('networkidle');
  // Lazy images below the fold: scroll through the page so they load before the full-page shot.
  // (This function runs in the browser: `globalThis` is the window there.)
  await page.evaluate(async () => {
    for (let y = 0; y < globalThis.document.body.scrollHeight; y += 600) {
      globalThis.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    globalThis.scrollTo(0, 0);
  });
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  console.log(`✓ ${name}`);
}

// ---- Data, created once with English accounts ----
const sellerCtx = await newContext('en', VIEWPORTS.desktop);
const sellerName = `seller${stamp}`.slice(0, 20);
const seller = await signup(sellerCtx, sellerName);
const listings = [];
for (const data of [
  {
    title: 'Vélo de ville — very good condition',
    description: 'City bike, 7 gears, new tyres. Pick up in Rabat.\nدراجة في حالة جيدة جداً.',
    price: 1200,
    negotiable: true,
    condition: 'LIKE_NEW',
    categoryKey: 'sports',
    cityKey: 'rabat',
  },
  {
    title: 'Canapé 3 places',
    description: 'Grey sofa, comfortable, a small mark on one side.',
    price: 2500,
    negotiable: false,
    condition: 'GOOD',
    categoryKey: 'furniture',
    cityKey: 'casablanca',
  },
  {
    title: 'هاتف سامسونج للبيع',
    description: 'هاتف بحالة مقبولة، الشاشة سليمة.',
    price: 900,
    negotiable: true,
    condition: 'FAIR',
    categoryKey: 'phones',
    cityKey: 'fes',
  },
]) {
  const res = await sellerCtx.request.post(`${base}/api/listings`, { headers, data });
  if (!res.ok()) throw new Error(`listing: ${res.status()}`);
  listings.push(await res.json());
}
const listing = listings[0];

for (const lang of ['en', 'ar']) {
  for (const [device, viewport] of Object.entries(VIEWPORTS)) {
    const tag = `${lang}-${device}`;

    // Guest pages.
    const guest = await (await newContext(lang, viewport)).newPage();
    await shoot(guest, '/', `home-${tag}`);
    await shoot(guest, '/search', `search-${tag}`);
    await shoot(guest, `/listings/${listing.id}`, `listing-${tag}`);
    await shoot(guest, '/login', `login-${tag}`);
    await shoot(guest, '/signup', `signup-${tag}`);
    await shoot(guest, '/login/42-unavailable', `42-unavailable-${tag}`);
    await shoot(guest, '/privacy', `privacy-${tag}`);
    await shoot(guest, '/terms', `terms-${tag}`);
    await shoot(guest, '/status', `status-${tag}`);
    await shoot(guest, '/this-page-does-not-exist', `404-${tag}`);

    // A buyer: favourite, a conversation with the seller, a friend request to the seller.
    const userCtx = await newContext(lang, viewport);
    const buyer = await signup(
      userCtx,
      `b${lang}${device[0]}${stamp}`.slice(0, 20),
      lang.toUpperCase(),
    );
    await userCtx.request.put(`${base}/api/listings/${listing.id}/favorite`, { headers });
    const conv = await (
      await userCtx.request.post(`${base}/api/conversations`, {
        headers,
        data: { listingId: listing.id },
      })
    ).json();
    await userCtx.request.post(`${base}/api/conversations/${conv.id}/messages`, {
      headers,
      data: {
        body:
          lang === 'ar'
            ? 'السلام، هل الدراجة مازالت متوفرة؟'
            : 'Hello, is the bike still available?',
      },
    });
    await sellerCtx.request.post(`${base}/api/conversations/${conv.id}/messages`, {
      headers,
      data: { body: 'Yes, you can come and see it on Saturday.' },
    });
    await sellerCtx.request.post(`${base}/api/friends/requests`, {
      headers,
      data: { userId: buyer.id },
    });
    await userCtx.request.post(`${base}/api/reports`, {
      headers,
      data: { listingId: listings[2].id, reason: 'SCAM' },
    });

    const user = await userCtx.newPage();
    await shoot(user, `/u/${sellerName}`, `profile-${tag}`);
    await shoot(user, '/sell', `sell-${tag}`);
    await shoot(user, '/me/favorites', `favorites-${tag}`);
    await shoot(user, '/me/listings', `my-listings-empty-${tag}`);
    await shoot(user, '/messages', `messages-${tag}`);
    await shoot(user, `/messages/${conv.id}`, `conversation-${tag}`);
    await shoot(user, '/notifications', `notifications-${tag}`);
    await shoot(user, '/friends', `friends-${tag}`);
    await shoot(user, '/settings/profile', `settings-profile-${tag}`);
    await shoot(user, '/settings/security', `settings-security-${tag}`);
    await shoot(user, '/settings/api-keys', `settings-api-keys-${tag}`);

    // The seller's own pages.
    const sellerPageCtx = await newContext(lang, viewport);
    await login(sellerPageCtx, `${sellerName}@shots.ma`, 'shots-password-1!', lang);
    const own = await sellerPageCtx.newPage();
    await shoot(own, '/me/listings', `my-listings-${tag}`);
    await shoot(own, `/listings/${listing.id}/edit`, `edit-listing-${tag}`);
    await shoot(own, `/listings/${listing.id}`, `listing-owner-${tag}`);
    await sellerPageCtx.close();

    // Staff pages, only when an admin account is supplied.
    if (process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD) {
      const staffCtx = await newContext(lang, viewport);
      await login(staffCtx, process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD, lang);
      const staff = await staffCtx.newPage();
      await shoot(staff, '/admin/users', `admin-users-${tag}`);
      await shoot(staff, `/admin/users/${seller.id}`, `admin-user-${tag}`);
      await shoot(staff, '/admin/audit', `admin-audit-${tag}`);
      await shoot(staff, '/mod/reports', `mod-reports-${tag}`);
      await staffCtx.close();
    }
  }
}

await browser.close();
if (problems.length) {
  console.error('Console problems:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('All screenshots taken, console clean.');
