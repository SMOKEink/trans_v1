// Checks the translation files (design: "same keys in ar/fr/en"):
// 1. en.json, fr.json and ar.json have exactly the same keys, and no empty value;
// 2. every literal key used in the code — t('some.key') — exists in en.json.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  missingKeys,
  parseAuditActions,
  parseObjectKeys,
  parseStringArray,
  parseValidationCodes,
} from './lib/i18n-checks.mjs';

const dir = 'frontend/src/i18n';
const languages = ['en', 'fr', 'ar'];
let failed = false;

function flatten(object, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(object)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, path, out);
    else out[path] = value;
  }
  return out;
}

const files = Object.fromEntries(
  languages.map((lang) => [
    lang,
    flatten(JSON.parse(readFileSync(join(dir, `${lang}.json`), 'utf8'))),
  ]),
);
const reference = new Set(Object.keys(files.en));

for (const lang of languages) {
  const keys = new Set(Object.keys(files[lang]));
  for (const key of reference) {
    if (!keys.has(key)) {
      console.error(`✗ ${lang}.json is missing "${key}"`);
      failed = true;
    }
  }
  for (const key of keys) {
    if (!reference.has(key)) {
      console.error(`✗ ${lang}.json has "${key}" which is not in en.json`);
      failed = true;
    }
    if (typeof files[lang][key] !== 'string' || files[lang][key].trim() === '') {
      console.error(`✗ ${lang}.json: "${key}" is empty`);
      failed = true;
    }
  }
}

// 3. Every value the server (or a fixed list) can send has its translation, in every language.
//    These keys are built at runtime (t(`errors.${code}`)), so the literal-key check cannot see
//    them. The lists are read from shared/src and backend/src as text (no build step needed).
const read = (path) => readFileSync(path, 'utf8');
function walkTs(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walkTs(full, out);
    else if (/\.ts$/.test(name) && !/\.test\.ts$/.test(name)) out.push(full);
  }
  return out;
}
const lists = read('shared/src/lists.ts');
const roles = parseStringArray(lists, 'ROLES');
const reasons = parseStringArray(lists, 'REPORT_REASONS');
const families = [
  { prefix: 'errors', values: parseStringArray(read('shared/src/errors.ts'), 'ERROR_CODES') },
  {
    prefix: 'notifications',
    values: parseObjectKeys(read('shared/src/notifications.ts'), 'notificationDataSchemas'),
  },
  { prefix: 'categories', values: parseStringArray(lists, 'CATEGORY_KEYS') },
  { prefix: 'cities', values: parseStringArray(lists, 'CITY_KEYS') },
  { prefix: 'conditions', values: parseStringArray(lists, 'LISTING_CONDITIONS') },
  { prefix: 'statuses', values: parseStringArray(lists, 'LISTING_STATUSES') },
  { prefix: 'admin.roles', values: roles },
  { prefix: 'notifications.roles', values: roles },
  { prefix: 'reports.reasons', values: reasons },
  { prefix: 'reports.reasonHints', values: reasons },
  {
    prefix: 'moderation.tabs',
    values: parseStringArray(read('shared/src/reports.ts'), 'REPORT_STATUSES'),
  },
  {
    prefix: 'chat.readOnly',
    values: parseStringArray(read('shared/src/chat.ts'), 'CANNOT_SEND_REASONS'),
  },
  {
    prefix: 'validation',
    values: parseValidationCodes(read('shared/src/zod.ts'), walkTs('shared/src').map(read)),
  },
  { prefix: 'admin.audit.actions', values: parseAuditActions(walkTs('backend/src').map(read)) },
  { prefix: 'language', values: [...languages] },
];
const checkedValues = families.reduce((total, family) => total + family.values.length, 0);
for (const lang of languages) {
  for (const key of missingKeys(files[lang], families)) {
    console.error(`✗ ${lang}.json is missing "${key}" (the server or a fixed list can produce it)`);
    failed = true;
  }
}

// Literal keys used in the code: t('a.b'), t("a.b"), i18nKey="a.b", titleKey="a.b" / stub('a.b').
function walk(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}
const used = /(?:\bt|i18nKey=|titleKey=|stub)\(?\s*['"]([a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+)['"]/g;
for (const file of walk('frontend/src')) {
  const source = readFileSync(file, 'utf8');
  for (const match of source.matchAll(used)) {
    const key = match[1];
    const isPrefix = [...reference].some((k) => k.startsWith(`${key}.`)); // e.g. t('categories') objects
    // Counted texts: t('a.b', { count }) is stored as a.b_one, a.b_other, … (i18next plurals).
    const isPlural = reference.has(`${key}_other`);
    if (!reference.has(key) && !isPrefix && !isPlural) {
      console.error(`✗ ${file} uses "${key}" which is not in en.json`);
      failed = true;
    }
  }
}

if (failed) process.exit(1);
console.log(
  `✓ translations: ${reference.size} keys, identical in ${languages.join('/')}; ${checkedValues} server/list values translated`,
);
