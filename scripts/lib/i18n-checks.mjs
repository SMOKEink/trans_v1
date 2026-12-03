// Pure helpers for scripts/check-i18n.mjs (unit-tested in frontend/test/check-scripts.test.ts).
// The shared lists are TypeScript, and this script runs without a build step, so we read the
// `.ts` sources as text: a tiny regex pass over files we control (documented in the build guide).

const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

// export const NAME = [ 'a', 'b' ] as const;  →  ['a', 'b']
export function parseStringArray(source, name) {
  const match = stripComments(source).match(
    new RegExp(`export const ${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`),
  );
  if (!match) throw new Error(`cannot find the array ${name}`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

// export const NAME = { KEY: …, OTHER: … } as const;  →  top-level keys ['KEY', 'OTHER']
export function parseObjectKeys(source, name) {
  const text = stripComments(source);
  const start = text.indexOf(`export const ${name}`);
  if (start < 0) throw new Error(`cannot find the object ${name}`);
  const end = text.indexOf('} as const', start);
  return [...text.slice(start, end).matchAll(/^ {2}([A-Za-z_]+):/gm)].map((m) => m[1]);
}

// Codes produced by shared/src/zod.ts and by `message: 'CODE'` custom checks in shared/src.
export function parseValidationCodes(zodSource, sharedSources) {
  const codes = new Set();
  const zod = stripComments(zodSource);
  for (const m of zod.matchAll(/return\s+'([A-Z_]+)'/g)) codes.add(m[1]);
  for (const m of zod.matchAll(/return\s+`([A-Z_]+)[:`]/g)) codes.add(m[1]);
  for (const source of sharedSources) {
    for (const m of stripComments(source).matchAll(/message:\s*['`]([A-Z_]+)/g)) codes.add(m[1]);
  }
  return [...codes];
}

// Audit actions written by the backend: `action: 'USER_BANNED'`.
export function parseAuditActions(backendSources) {
  const actions = new Set();
  for (const source of backendSources) {
    for (const m of stripComments(source).matchAll(/\baction:\s*'([A-Z_]+)'/g)) actions.add(m[1]);
  }
  return [...actions];
}

// A key is present when it exists, or when it exists in plural form (key_other).
export const hasKey = (flat, key) => key in flat || `${key}_other` in flat;

// For each family, the `prefix.value` keys that are missing from a flattened language file.
export function missingKeys(flat, families) {
  const missing = [];
  for (const { prefix, values } of families) {
    for (const value of values) {
      const key = `${prefix}.${value}`;
      if (!hasKey(flat, key)) missing.push(key);
    }
  }
  return missing;
}
