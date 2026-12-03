import { test as base, expect } from '@playwright/test';

// Our `test`: same as Playwright's, but it FAILS if the browser console shows any error or warning
// (subject: "no errors or warnings in the browser console").
//
// One narrow exception, opt-in per test: when a test DELIBERATELY triggers an HTTP error answer
// (e.g. a wrong password → 401), Chrome logs "Failed to load resource: ... status of 401". That line is
// the browser reporting the network answer, not a bug in our code. A test that expects it declares it:
//   test.use({ allowedHttpErrors: [401] });
// Browsers differ: Chrome and Edge (both Chromium) write that line; Firefox writes NOTHING to the console
// for a failed fetch (it only shows it in the Network tab). So the allowance below matches the Chromium
// text and is simply never needed in Firefox: no filter had to be added for it, and no real message is hidden.
// Normal page loads never produce such lines (e.g. guests ask /api/auth/session, which answers 200).
export const test = base.extend<{ allowedHttpErrors: number[]; consoleGuard: void }>({
  allowedHttpErrors: [[], { option: true }],
  consoleGuard: [
    async ({ page, allowedHttpErrors }, use) => {
      const problems: string[] = [];
      const allowed = (text: string) =>
        allowedHttpErrors.some((status) =>
          text.startsWith(
            `Failed to load resource: the server responded with a status of ${status}`,
          ),
        );
      page.on('console', (message) => {
        if (message.type() !== 'error' && message.type() !== 'warning') return;
        if (allowed(message.text())) return;
        if (isAbortedByNavigation(message.text())) return;
        problems.push(`[${message.type()}] ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`[pageerror] ${error.message}`));
      await use();
      expect(problems, 'browser console must stay clean').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

// Firefox only: when a test navigates away (goto / Back) while the previous page is still downloading
// its fonts, Firefox cancels the download and logs "downloadable font: download failed ... status=
// 2152398850". 2152398850 = 0x804B0002 = NS_BINDING_ABORTED: the browser aborted it on purpose because
// the page was left. Not a failure of the site (the same fonts load in every other test). Any OTHER
// font failure (404, blocked by CSP, broken file) has a different status and still fails the test.
function isAbortedByNavigation(text: string): boolean {
  return text.includes('downloadable font: download failed') && text.includes('status=2152398850');
}
