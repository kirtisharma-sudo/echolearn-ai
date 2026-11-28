// Runs the unit tests in /tests with Node's built-in test runner (no extra framework).
// TypeScript is compiled on the fly with esbuild (already installed as part of Vite).
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

// Compile inside node_modules so externalised packages (react, ...) resolve normally.
const cache = path.join('node_modules', '.cache');
mkdirSync(cache, { recursive: true });
const out = mkdtempSync(path.join(cache, 'echolearn-tests-'));
const entries = readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => path.join('tests', f));

await build({
  entryPoints: entries,
  outdir: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  packages: 'external',
  outExtension: { '.js': '.mjs' },
  logLevel: 'error',
});

const files = readdirSync(out).filter((f) => f.endsWith('.mjs')).map((f) => path.resolve(out, f));
const res = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
rmSync(out, { recursive: true, force: true });
process.exit(res.status ?? 1);
