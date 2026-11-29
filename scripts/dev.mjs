// Runs the API server and the Vite dev server together (no extra dependency needed).
import { spawn } from 'node:child_process';

const run = (cmd, args, name) => {
  const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' });
  child.on('exit', (code) => {
    if (code && code !== 0) console.error(`[${name}] exited with code ${code}`);
    shutdown();
  });
  return child;
};

const children = [
  run(process.execPath, ['server/index.mjs'], 'server'),
  run('npx', ['vite'], 'vite'),
];

let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  for (const c of children) {
    try { c.kill('SIGTERM'); } catch { /* already gone */ }
  }
  setTimeout(() => process.exit(0), 300);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
