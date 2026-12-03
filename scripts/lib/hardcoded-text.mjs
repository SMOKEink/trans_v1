// Finds user-facing text that is NOT translated in a .tsx source (pure function, unit-tested).
// It uses the TypeScript parser (already a dev dependency), so it sees real JSX, not guesses:
//   - JSX text:            <p>Hello</p>                      → flagged
//   - string in JSX:       <p>{'Hello'}</p>                  → flagged
//   - visible attributes:  aria-label="Close" / title / alt / placeholder / label  → flagged
// Allowed: translations (`{t('key')}`), text without letters (numbers, ©, punctuation),
// the brand "jotia", and anything marked with a comment `i18n-ignore: <reason>` on the same line
// or on the line just above.
import ts from 'typescript';

const VISIBLE_ATTRIBUTES = new Set([
  'aria-label',
  'aria-description',
  'title',
  'alt',
  'placeholder',
  'label',
]);
const LETTERS = /[A-Za-zÀ-ɏ؀-ۿ]/;
const ALLOWED_WORDS = /^(jotia|ft_transcendence)$/i;

export function findHardcodedText(source, fileName = 'file.tsx') {
  const file = ts.createSourceFile(
    fileName,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const lines = source.split('\n');
  const findings = [];

  const lineOf = (node) => file.getLineAndCharacterOfPosition(node.getStart(file)).line; // 0-based
  const ignored = (line) =>
    /i18n-ignore/.test(lines[line] ?? '') || /i18n-ignore/.test(lines[line - 1] ?? '');
  const report = (node, text) => {
    const line = lineOf(node);
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!LETTERS.test(clean) || ALLOWED_WORDS.test(clean) || ignored(line)) return;
    findings.push({ line: line + 1, text: clean });
  };
  const isString = (e) => ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e);

  function visit(node) {
    if (ts.isJsxText(node)) {
      report(node, node.getText(file));
    } else if (ts.isJsxAttribute(node)) {
      if (VISIBLE_ATTRIBUTES.has(node.name.getText(file)) && node.initializer) {
        const init = node.initializer;
        if (ts.isStringLiteral(init)) report(init, init.text);
        else if (ts.isJsxExpression(init) && init.expression && isString(init.expression)) {
          report(init.expression, init.expression.text);
        }
      }
    } else if (
      ts.isJsxExpression(node) &&
      node.expression &&
      isString(node.expression) &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      report(node.expression, node.expression.text); // {'text'} as a child
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return findings;
}
