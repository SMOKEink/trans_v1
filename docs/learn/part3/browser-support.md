# Browser support — explained (Part 3, kraoui)

## 1. Why this feature exists
- The module "Support for additional browsers" (Minor, 1) asks for full compatibility with at least two browsers besides Chrome, all features tested and fixed, limits documented, same look and feel.
- A marketplace is used on any phone or laptop; people will not choose their browser for us.

## 2. The choices we made
- **Playwright projects, not BrowserStack or Selenium.** One config, three projects (`chromium`, `firefox`, `edge`). The same specs run in each. A hosted grid needs an account and money; Selenium needs drivers and a second set of tests.
- **Which browsers.** Chrome (Blink), Firefox (Gecko), Edge (Blink with Microsoft's own build and defaults). Firefox is the real second engine. Edge is cheap to add and is what many Windows users have.
- **Chrome by default.** `make e2e` runs Chrome only: fast feedback. `make e2e-all` runs all three; we run it at checkpoints and at the end.
- **One console guard for all.** `e2e/fixtures.ts` fails a test on any console error or warning. Chrome and Edge print a line for a failed request (e.g. a wrong password gives 401); Firefox prints nothing. A test that expects the line declares `allowedHttpErrors`; in Firefox the allowance is just never used. We did NOT filter any other message: if a browser warns about our code, we fix the code.
- **Edge may be missing.** Installing it on Linux needs root. `scripts/e2e.sh --all` detects it, prints how to install it and runs Chrome and Firefox.

## 3. How it works
1. `playwright.config.ts` lists three projects. Edge is `devices['Desktop Edge']` with `channel: 'msedge'` (the installed Edge, not the bundled Chromium).
2. `scripts/e2e.sh --all` installs Chrome and Firefox builds (`npx playwright install`), checks for Edge, then runs `npx playwright test --project=...`.
3. CI installs all three with `--with-deps` and runs `make e2e-all`.
4. Differences we handled: the backup-codes download keeps its temporary Blob URL for 10 seconds (Firefox reads it after the click); we never read the clipboard in tests (permissions work differently per browser); selects are native, so `selectOption` behaves the same everywhere.
5. Things that are fine in all three today: native `<dialog>` and `::backdrop`, `:focus-visible`, logical CSS properties, `Intl.PluralRules` for Arabic, `<progress>`.

## 4. How to add Safari (WebKit)
1. `npx playwright install webkit` (on Linux: `--with-deps`).
2. Add `{ name: 'webkit', use: { ...devices['Desktop Safari'] } }` to the projects.
3. Add it to the `--all` list in `scripts/e2e.sh`, run, and fix what fails (cookies with `Secure` on localhost and the console text are the usual first differences).

## 5. Words to know
- **Engine**: the part of a browser that draws pages (Blink, Gecko, WebKit).
- **Project (Playwright)**: one named configuration of the same tests, here one per browser.
- **Channel**: use the real installed browser (`msedge`) instead of Playwright's bundled one.
- **Console guard**: our fixture that fails a test on any console error or warning.
- **Blob URL**: a temporary address for data made in the browser; must be released later with `revokeObjectURL`.
