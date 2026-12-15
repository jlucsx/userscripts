// Bundles instagram-reels/src into one userscript.
//   node scripts/build.mjs          release (minified, at the repo root: the install/update
//                                   URL) and the readable copy in dist-dev/, so neither is stale
//   node scripts/build.mjs --dev    only the readable copy in dist-dev/
//   node scripts/build.mjs --dev --watch
//
// ES modules are scope-hoisted into a single IIFE: no module loader, no
// @require, nothing fetched at run time. Violentmonkey injects one file.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const dev = process.argv.includes('--dev');
const watch = process.argv.includes('--watch');
const header = readFileSync(`${root}instagram-reels/src/header.txt`, 'utf8').trimEnd();
const name = 'instagram-reels-arrow-key-seek.user.js';

const optionsFor = (dev) => ({
  entryPoints: [`${root}instagram-reels/src/main.ts`],
  outfile: dev ? `${root}dist-dev/${name}` : `${root}${name}`,
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome120', 'firefox121', 'safari17'],
  minify: !dev,
  charset: 'utf8', // keep ▶ ❚❚ 🔊 as-is instead of \u escapes
  legalComments: 'none',
  banner: { js: `${header}\n` },
  logLevel: 'info',
});

if (watch) {
  const ctx = await esbuild.context(optionsFor(true));
  await ctx.watch();
} else if (dev) {
  await esbuild.build(optionsFor(true));
} else {
  await Promise.all([esbuild.build(optionsFor(false)), esbuild.build(optionsFor(true))]);
}
