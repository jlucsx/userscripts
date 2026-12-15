// Fails when the built userscript differs from the published one (origin/main,
// where Violentmonkey updates from; the last commit if there is no remote)
// but its @version isn't higher. Violentmonkey only updates a script when
// @version goes up, so an unbumped change would never reach anyone's browser.
// Run after a build. Usage: check-version.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const file = 'instagram-reels-arrow-key-seek.user.js';
const VERSION = /^\/\/ @version[ \t]+(\S+)\r?$/m;

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });

const exists = (spec) => {
  try {
    git('cat-file', '-e', spec);
    return true;
  } catch {
    return false; // no such ref, or the file isn't in it
  }
};

// The published copy: origin/main, else the last commit, else none (new file).
const published = () => {
  git('rev-parse', '--git-dir'); // not a repo, or no git: let it fail loudly
  const spec = [`origin/main:${file}`, `HEAD:${file}`].find(exists);
  return spec ? { spec, text: git('show', spec) } : null;
};

const parts = (v) => v.split('.').map(Number);
const higher = (a, b) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
};

const versionOf = (text) => VERSION.exec(text)?.[1] ?? '';
const withoutVersion = (text) => text.replace(VERSION, '');

const built = readFileSync(`${root}${file}`, 'utf8');
const now = versionOf(built);
if (!now) {
  console.error(`${file} has no @version line.`);
  process.exit(1);
}
const pub = published();
const was = pub && versionOf(pub.text);
if (pub && withoutVersion(pub.text) !== withoutVersion(built) && !higher(now, was)) {
  console.error(`${file} differs from ${pub.spec.split(':')[0]}, but @version is ${now} (published: ${was}).`);
  console.error('Bump @version in instagram-reels/src/header.txt, or Violentmonkey will not update it.');
  process.exit(1);
}
console.log(`version check ok: ${now}${pub && was !== now ? ` (published: ${was})` : ''}`);
