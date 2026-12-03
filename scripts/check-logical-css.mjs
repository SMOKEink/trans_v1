// Refuses physical left/right Tailwind classes in the frontend (they break Arabic / RTL).
// Use logical classes instead: ms-/me- (margin), ps-/pe- (padding), start-/end- (position),
// text-start/text-end, border-s/border-e, rounded-s/rounded-e.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const value = '[A-Za-z0-9./%_\\[\\]-]+';
const forbidden = new RegExp(
  `^(?:[a-z0-9-]+:)*-?(?:ml|mr|pl|pr|left|right|scroll-ml|scroll-mr|scroll-pl|scroll-pr)-${value}$` +
    `|^(?:[a-z0-9-]+:)*(?:text-left|text-right|float-left|float-right|clear-left|clear-right|` +
    `border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br)(?:-${value})?$`,
);
const isComment = (line) => /^\s*(\/\/|\/?\*)/.test(line);

function walk(path, out = []) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx?|css|html)$/.test(name)) out.push(full);
  }
  return out;
}

let failed = false;
for (const file of [...walk('frontend/src'), 'frontend/index.html']) {
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    if (isComment(line)) return;
    for (const token of line.split(/[\s"'`{}()<>,;=]+/)) {
      if (forbidden.test(token)) {
        console.error(
          `✗ ${file}:${index + 1} uses "${token}" (use a logical class: ms-/me-/ps-/pe-/start-/end-)`,
        );
        failed = true;
      }
    }
  });
}
if (failed) process.exit(1);
console.log('✓ CSS: logical classes only');
