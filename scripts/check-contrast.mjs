// Checks WCAG AA contrast for every colour pair the interface uses (design 05-visual-redesign §2, §7).
// The colours are read from the tokens in frontend/src/styles.css, so changing a shade re-runs
// the check. Ratios: 4.5 for normal text, 3 for large text (≥ 24 px, or ≥ 19 px bold) and for
// the borders of form fields (WCAG 1.4.11).
//
// Text over the home hero photo (HomePage.tsx): the worst case is a pure WHITE tile under the
// lightest part of the scrim the text can reach — 75 % black (the uniform layer on phones, and the
// gradient where the text column ends on desktop).
import { readFileSync } from 'node:fs';

const css = readFileSync('frontend/src/styles.css', 'utf8');
const token = {};
for (const [, name, hex] of css.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6})/gi)) {
  token[name] = hex;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// A colour with an opacity (`bg-ink/60`) laid over another colour.
const over = (top, alpha, bottom) => {
  const [a, b] = [rgb(token[top] ?? top), rgb(token[bottom] ?? bottom)];
  return (
    '#' +
    a
      .map((v, i) =>
        Math.round(v * alpha + b[i] * (1 - alpha))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
};
const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (fg, bg) => {
  const [l1, l2] = [luminance(token[fg] ?? fg), luminance(token[bg] ?? bg)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

// [what, foreground, background, minimum]
const PAIRS = [
  ['primary button', 'white', 'green-700', 4.5],
  ['primary button (hover)', 'white', 'green-600', 4.5],
  ['Sell button (brand)', 'white', 'red-600', 4.5],
  ['Sell button (hover)', 'white', 'red-700', 4.5],
  ['danger button', 'white', 'danger', 4.5],
  ['link / secondary button', 'green-700', 'white', 4.5],
  ['link on the page background', 'green-700', 'surface', 4.5],
  ['green badge / selected chip', 'green-700', 'green-50', 4.5],
  ['price', 'red-600', 'white', 4.5],
  ['heading', 'ink', 'white', 4.5],
  ['body text', 'text', 'white', 4.5],
  ['body text on the page background', 'text', 'surface', 4.5],
  ['secondary text', 'muted', 'white', 4.5],
  ['secondary text on the page background', 'muted', 'surface', 4.5],
  ['neutral badge', 'text', 'surface', 4.5],
  ['Reserved badge', 'amber', 'white', 4.5],
  ['warning box', 'amber', over('amber', 0.1, 'white'), 4.5],
  ['Sold badge', 'white', 'ink', 4.5],
  ['Removed badge / error text', 'danger', 'white', 4.5],
  ['error box', 'danger', over('danger', 0.1, 'white'), 4.5],
  ['own chat bubble time', over('white', 0.85, 'green-700'), 'green-700', 4.5],
  ['hero text over a white tile (75 % black)', 'white', over('ink', 0.75, 'white'), 4.5],
  [
    'hero "Sell an item" outline button (ink/40 on the scrim)',
    'white',
    over('ink', 0.4, over('ink', 0.75, 'white')),
    4.5,
  ],
  ['hero photo credit (ink/80 pill)', 'white', over('ink', 0.8, 'white'), 4.5],
  ['selected category chip', 'white', 'green-700', 4.5],
  ['selected condition chip', 'white', 'ink', 4.5],
  ['"New" badge (solid green)', 'white', 'green-700', 4.5],
  ['neutral badge on the green tint', 'ink', 'surface', 4.5],
  ['footer link', 'muted', 'surface', 4.5],
  ['form field border', over('muted', 0.8, 'white'), 'white', 3],
  ['focus ring', 'green-700', 'white', 3],
];

let failed = false;
for (const [what, fg, bg, min] of PAIRS) {
  const value = ratio(fg, bg);
  const ok = value >= min;
  if (!ok) failed = true;
  console.log(`${ok ? '✓' : '✗'} ${value.toFixed(2).padStart(5)} ≥ ${min}  ${what}`);
}
if (failed) {
  console.error('✗ some colour pairs are below WCAG AA');
  process.exit(1);
}
console.log('✓ Contrast: every pair passes WCAG AA');
