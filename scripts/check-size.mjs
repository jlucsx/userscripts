// Fails when a source file is over MAX_FILE lines or a function is over
// MAX_FN lines (first to last line, inclusive). Usage: check-size.mjs <dir>…
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const MAX_FILE = 300;
const MAX_FN = 30;

const filesIn = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return filesIn(p);
    return /\.(ts|js|mjs)$/.test(name) && !name.endsWith('.d.ts') ? [p] : [];
  });

const isFunction = (n) =>
  ts.isFunctionDeclaration(n) ||
  ts.isFunctionExpression(n) ||
  ts.isArrowFunction(n) ||
  ts.isMethodDeclaration(n) ||
  ts.isConstructorDeclaration(n) ||
  ts.isGetAccessor(n) ||
  ts.isSetAccessor(n);

const nameOf = (n) => {
  if (n.name) return n.name.getText();
  const p = n.parent;
  if (p && (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p))) return p.name.getText();
  return '(anonymous)';
};

const checkFile = (file, problems) => {
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
  if (lines > MAX_FILE) problems.push(`${file}: ${lines} lines (max ${MAX_FILE})`);
  const src = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const lineOf = (pos) => src.getLineAndCharacterOfPosition(pos).line + 1;
  const visit = (n) => {
    if (isFunction(n)) {
      const start = lineOf(n.getStart(src));
      const len = lineOf(n.getEnd()) - start + 1;
      if (len > MAX_FN) problems.push(`${file}:${start}: ${nameOf(n)} is ${len} lines (max ${MAX_FN})`);
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
};

const dirs = process.argv.slice(2);
const problems = [];
const files = dirs.flatMap(filesIn);
for (const f of files) checkFile(relative(process.cwd(), f), problems);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`size check ok: ${files.length} files, max ${MAX_FILE} lines/file, ${MAX_FN} lines/function`);
