import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HOST, createAppServer } from '../../../tools/serve.mjs';

let folder: string;
let server: Server;

/** Uses http.request because fetch would normalise "/../" before sending it. */
const get = (path: string, method = 'GET') =>
  new Promise<{ status: number; csp: string; body: string }>((resolve, reject) => {
    request({ host: HOST, port: (server.address() as AddressInfo).port, path, method }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, csp: String(response.headers['content-security-policy']), body }));
    }).on('error', reject).end();
  });

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'bsv-'));
  await mkdir(join(folder, 'dist'));
  await writeFile(join(folder, 'dist', 'index.html'), '<p>app</p>');
  await writeFile(join(folder, 'secret.txt'), 'secret');
  server = createAppServer(join(folder, 'dist'));
  await new Promise<void>((resolve) => server.listen(0, HOST, resolve));
});
afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await rm(folder, { recursive: true });
});

describe('local application server', () => {
  it('serves the app with a policy that forbids other hosts', async () => {
    const response = await get('/');
    expect(response).toMatchObject({ status: 200, body: '<p>app</p>' });
    expect(response.csp).toContain("default-src 'self'");
  });

  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/..%2fsecret.txt', '/%', '/missing.js'])('does not leak files for %s', async (path) => {
    const response = await get(path);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.body).toBe('');
  });

  it('only answers read requests', async () => expect((await get('/', 'POST')).status).toBe(405));
});
