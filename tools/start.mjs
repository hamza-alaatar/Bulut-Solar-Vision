import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_HEADER, DEFAULT_PORT, HOST, createAppServer } from './serve.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = `http://localhost:${DEFAULT_PORT}/`;
const openBrowser = !process.argv.includes('--no-open');

const run = (/** @type {string} */ script, /** @type {string[]} */ ...args) =>
  execFileSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit' });

/** @returns {number} newest modification time below a file or folder */
function newest(/** @type {string} */ path) {
  const info = statSync(path);
  if (!info.isDirectory()) return info.mtimeMs;
  return Math.max(0, ...readdirSync(path).map((name) => newest(join(path, name))));
}

function buildIsCurrent() {
  const output = join(root, 'dist', 'index.html');
  if (!existsSync(output)) return false;
  const inputs = ['app/src', 'app/public', 'app/index.html', 'package-lock.json', 'vite.config.ts'];
  return inputs.every((input) => newest(join(root, input)) <= statSync(output).mtimeMs);
}

function open() {
  if (openBrowser) spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true }).unref();
}

if (!existsSync(join(root, 'node_modules', 'vite'))) {
  console.log('Installing dependencies. This needs the internet once.');
  run(join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'), 'ci');
}
if (!buildIsCurrent()) {
  console.log('Building the application...');
  run(join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build');
}

const server = createAppServer();
server.on('error', (/** @type {NodeJS.ErrnoException} */ error) => {
  if (error.code !== 'EADDRINUSE') throw error;
  void fetch(`http://${HOST}:${DEFAULT_PORT}/`)
    .then((response) => response.headers.has(APP_HEADER))
    .catch(() => false)
    .then((isOurs) => {
      if (isOurs) {
        console.log(`Bulut Solar Vision is already running at ${url}`);
        open();
      } else {
        console.error(`Port ${DEFAULT_PORT} is used by another program. Close it and start again.`);
        process.exitCode = 1;
      }
    });
});
server.listen(DEFAULT_PORT, HOST, () => {
  console.log(`\n  Bulut Solar Vision is running at ${url}\n  To stop it, press Ctrl+C or close this window.\n`);
  open();
});
