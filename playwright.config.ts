import { defineConfig, devices } from '@playwright/test';

// End-to-end tests against the FULL stack over HTTPS (`make e2e` starts it first).
// Every test fails on any browser console error or warning (see e2e/fixtures.ts).
const baseURL = process.env.E2E_BASE_URL ?? 'https://localhost:8443';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    ignoreHTTPSErrors: true, // self-signed certificate
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Chrome is the default (fast). `make e2e-all` also runs Firefox and Edge (see scripts/e2e.sh).
  // Edge is Chromium with Microsoft's channel: it must be installed on the machine
  // (`npx playwright install msedge`, needs root on Linux).
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: 'msedge' } },
  ],
});
