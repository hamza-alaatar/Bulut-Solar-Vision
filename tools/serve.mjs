import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HOST = '127.0.0.1';
export const DEFAULT_PORT = 4173;
/** Lets start.mjs recognise that the port is already used by this application. */
export const APP_HEADER = 'x-bulut-solar-vision';

const DIST = join(fileURLToPath(new URL('..', import.meta.url)), 'dist');

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const HEADERS = {
  [APP_HEADER]: '1',
  'cache-control': 'no-cache',
  'x-content-type-options': 'nosniff',
  // Everything is loaded from this server. Only the user's own device may be contacted, over ws://.
  'content-security-policy':
    "default-src 'self'; connect-src 'self' ws:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};

/** Serves the production build on the loopback interface only. */
export function createAppServer(root = DIST) {
  return createServer((request, response) => {
    void (async () => {
      const send = (/** @type {number} */ code) => response.writeHead(code, HEADERS).end();
      if (request.method !== 'GET' && request.method !== 'HEAD') return send(405);
      let path;
      try {
        path = decodeURIComponent(new URL(request.url ?? '/', `http://${HOST}`).pathname);
      } catch {
        return send(400);
      }
      const file = normalize(join(root, path === '/' ? 'index.html' : path));
      if (!file.startsWith(root + sep)) return send(403);
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) return send(404);
      response.writeHead(200, {
        ...HEADERS,
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-length': info.size,
      });
      if (request.method === 'HEAD') return response.end();
      createReadStream(file).pipe(response);
    })();
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? DEFAULT_PORT);
  createAppServer().listen(port, HOST, () => console.log(`Serving on http://${HOST}:${port}/`));
}
