// Refuses any colour that is not one of the palette tokens (docs/design/05-visual-redesign.md §2).
//  - Tailwind colour classes must use a token: bg-green-700, text-muted, border-line, bg-ink/60…
//  - no hard-coded colour in the code: no #hex, rgb(), hsl() in .ts/.tsx files, no arbitrary
//    colour class like bg-[#c1272d].
// The tokens themselves live in frontend/src/styles.css (@theme), the only place with hex values.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const TOKENS = new Set([
  'green-700',
  'green-600',
  'green-50',
  'red-600',
  'red-700',
  'danger',
  'ink',
  'text',
  'muted',
  'line',
  'surface',
  'white',
  'amber',
  // not colours: keywords
  'transparent',
  'current',
  'inherit',
]);
// Every colour family Tailwind knows by default, plus the names of our old palettes.
const FAMILIES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|' +
  'indigo|violet|purple|fuchsia|pink|rose|black|white|snow|ink|crimson|zellige|danger|warning|' +
  'text|muted|line|surface|clay|sand';
const PREFIX =
  'bg|text|border(?:-[xyseblrt])?|ring|ring-offset|outline|fill|stroke|from|via|to|divide|' +
  'placeholder|decoration|accent|caret|shadow|inset-shadow|inset-ring';
const colourClass = new RegExp(
  `^(?:[a-z0-9-]+:)*!?(?:${PREFIX})-((?:${FAMILIES})(?:-\\d+)?)(?:/\\d+)?$`,
);
const arbitraryColour = /^(?:[a-z0-9-]+:)*!?[a-z-]+-\[(?:#|rgb|hsl|oklch|color)/;
const codeColour = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch)\(/;
const isComment = (line) => /^\s*(\/\/|\/?\*)/.test(line);

function walk(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

const problems = [];
// Only our own code: docs/design/lovable-reference/ (read-only Lovable export) is never scanned.
for (const file of walk('frontend/src')) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      if (isComment(line)) return;
      const where = `${file}:${index + 1}`;
      for (const token of line.split(/[\s"'`{}()<>,;=]+/)) {
        const match = colourClass.exec(token);
        // `text-text`, `bg-surface`… are tokens; `text-sm`, `border-b` never match (no family).
        if (match && !TOKENS.has(match[1])) problems.push(`${where} "${token}" is not a token`);
        if (arbitraryColour.test(token)) problems.push(`${where} "${token}" hard-codes a colour`);
      }
      // Arbitrary shadows like shadow-[0_1px_2px_rgb(...)] are caught here too.
      if (codeColour.test(line)) problems.push(`${where} hard-codes a colour (use a token)`);
    });
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exit(1);
}
console.log('✓ Colours: palette tokens only');
