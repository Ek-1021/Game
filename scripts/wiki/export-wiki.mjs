// Writes the game wiki's documents (scripts/wiki/wiki-doc.ts) as JSON, for
// build_wiki.py to lay out. The TypeScript is loaded through Vite's module
// runner, the same way the game's own code is resolved, so the wiki reads the
// live configuration and simulation code.
// Run: node scripts/wiki/export-wiki.mjs <out.json>   (npm run wiki runs it for you)
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer, createServerModuleRunner } from 'vite';

const root = resolve(import.meta.dirname, '../..');
const out = process.argv[2];
if (!out) {
  console.error('usage: node scripts/wiki/export-wiki.mjs <out.json>');
  process.exit(2);
}

/**
 * The version the wiki is built from: the last commit's short id ("-dirty"
 * added when the working tree has changes the commit does not hold) and its day.
 */
function gitMeta() {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  return { commit: git('describe', '--always', '--dirty'), date: git('log', '-1', '--format=%cs') };
}

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
try {
  const runner = createServerModuleRunner(server.environments.ssr, { hmr: false });
  const { wikiBundle } = await runner.import('/scripts/wiki/wiki-doc.ts');
  writeFileSync(out, JSON.stringify(wikiBundle(gitMeta()), null, 1));
  await runner.close();
} finally {
  await server.close();
}
