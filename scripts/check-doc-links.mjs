// Documentation check (NOT part of `make check`): every relative Markdown link and every
// backticked repo path (backend/..., frontend/..., etc.) in the docs must exist.
// Usage: node scripts/check-doc-links.mjs
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';

const roots = [
  'backend/',
  'frontend/',
  'shared/',
  'infra/',
  'scripts/',
  'docs/',
  'e2e/',
  '.github/',
];
const files = ['README.md', 'LIBRARIES.md', 'PROGRESS.md', 'LAUNCH.md'];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (p.endsWith('.md')) files.push(p);
  }
}
walk('docs');

let bad = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split('#')[0];
    if (!target || /^(https?:|mailto:)/.test(target)) continue;
    if (!existsSync(resolve(dirname(file), target))) {
      console.log(`${file}: broken link ${m[1]}`);
      bad++;
    }
  }
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    const raw = m[1]
      .trim()
      .split(/[\s:#]/)[0]
      .replace(/[,.;)]+$/, '');
    if (!roots.some((r) => raw.startsWith(r))) continue;
    if (/[<>*{}$]|\.\.\./.test(raw)) continue; // placeholders and globs
    if (!existsSync(raw)) {
      console.log(`${file}: missing path ${raw}`);
      bad++;
    }
  }
}
console.log(bad ? `${bad} problem(s)` : 'all links and paths exist');
process.exit(bad ? 1 : 0);
