// Fails when a .tsx file of the frontend contains user-facing text that is not translated.
// Detection lives in scripts/lib/hardcoded-text.mjs. A real exception is marked in the code with
// a comment: {/* i18n-ignore: reason */} (same line or the line above).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { findHardcodedText } from './lib/hardcoded-text.mjs';

// Files that never ship to users: the development-only component gallery (English demo text).
const SKIPPED = new Set(['frontend/src/pages/GalleryPage.tsx']);

function walk(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx') && !SKIPPED.has(full)) out.push(full);
  }
  return out;
}

let failed = false;
let count = 0;
for (const file of walk('frontend/src')) {
  count += 1;
  for (const { line, text } of findHardcodedText(readFileSync(file, 'utf8'), file)) {
    console.error(`✗ ${file}:${line} untranslated text "${text}" (use t('…') or add i18n-ignore)`);
    failed = true;
  }
}
if (failed) process.exit(1);
console.log(`✓ no hard-coded user-facing text in ${count} .tsx files`);
