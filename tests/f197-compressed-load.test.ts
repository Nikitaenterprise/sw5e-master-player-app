// Test for F-197. The first load on a phone is compressed.
//
// The page, its code and the sheets are text, and text shrinks several times over. What is
// measured here is what goes over the wire, not what arrives after unpacking: the two
// differ exactly by the thing under test. The other half is what must not change — the
// content is the same byte for byte, a browser that does not ask for gzip is given the
// plain text, pictures are left alone, and the live socket stays uncompressed, because
// iPhones have been seen to drop compressed ones.
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, request, type IncomingHttpHeaders, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { WebSocket } from 'ws';
import { respond, takesGzip, WORTH_COMPRESSING } from '../apps/server/src/compress.js';
import { start, type Server } from '../apps/server/src/index.js';

const FROZEN = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');

let server: Server | null = null;
let small: HttpServer | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
  small?.close();
  small = null;
});

/** A plain request, with the body as it came over the wire. */
function fetchRaw(port: number, path: string, accept?: string): Promise<{ status: number; headers: IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, headers: accept === undefined ? {} : { 'accept-encoding': accept } }, (answer) => {
      const chunks: Buffer[] = [];
      answer.on('data', (chunk: Buffer) => chunks.push(chunk));
      answer.on('end', () => resolve({ status: answer.statusCode ?? 0, headers: answer.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject).end();
  });
}

async function table(): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f197-'));
  server = await start(0, { eventsDir: join(dir, 'events'), charactersDir: FROZEN, stateDir: dir, repoDir: dir, sessionNumber: 1 });
  return server.port;
}

/** A server that answers one thing, through the same function the real one uses. */
async function answering(type: string, body: string | Buffer): Promise<number> {
  small = createServer((req, response) => respond(req, response, 200, { 'content-type': type }, body));
  await new Promise<void>((done) => small?.listen(0, '127.0.0.1', done));
  return (small.address() as AddressInfo).port;
}

describe('F-197 перше завантаження на телефоні стиснуте', () => {
  it('листи з живого сервера їдуть принаймні втричі меншими, а всередині — те саме', async () => {
    const port = await table();
    const plain = await fetchRaw(port, '/sheets.json');
    const packed = await fetchRaw(port, '/sheets.json', 'gzip, deflate');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(packed.headers['content-encoding']).toBe('gzip');
    expect(packed.headers['vary']).toBe('accept-encoding');
    expect(Number(packed.headers['content-length'])).toBe(packed.body.length);
    expect(packed.body.length * 3).toBeLessThan(plain.body.length);
    expect(gunzipSync(packed.body).equals(plain.body)).toBe(true);
  });

  it('довідник стиснутий теж, відмова лишається відмовою', async () => {
    const port = await table();
    const list = await fetchRaw(port, '/api/catalog?of=items', 'gzip');
    expect(list.headers['content-encoding']).toBe('gzip');
    expect((JSON.parse(gunzipSync(list.body).toString('utf8')) as unknown[]).length).toBeGreaterThan(100);
    const wrong = await fetchRaw(port, '/api/catalog?of=nothing', 'gzip');
    expect(wrong.status).toBe(404);
    expect(wrong.body.toString('utf8')).toContain('такого списку немає');
  });

  it('код, стилі й літери заголовків стискаються; картинки, woff2 і дрібне — ні', async () => {
    const long = 'сторінка застосунку '.repeat(WORTH_COMPRESSING);
    for (const type of ['text/javascript; charset=utf-8', 'text/css; charset=utf-8', 'text/html; charset=utf-8', 'font/ttf', 'image/svg+xml']) {
      const { headers, body } = await fetchRaw(await answering(type, long), '/', 'gzip');
      expect(headers['content-encoding'], type).toBe('gzip');
      expect(gunzipSync(body).toString('utf8'), type).toBe(long);
      small?.close();
    }
    for (const [type, body] of [['image/png', long], ['font/woff2', long], ['text/css', 'коротке']] as const) {
      const got = await fetchRaw(await answering(type, body), '/', 'gzip');
      expect(got.headers['content-encoding'], type).toBeUndefined();
      expect(got.body.toString('utf8')).toBe(body);
      small?.close();
    }
  });

  it('хто не просив стиснення або відмовився від нього — дістає звичайний текст', () => {
    expect(takesGzip('gzip, deflate, br')).toBe(true);
    expect(takesGzip('br;q=1.0, GZIP;q=0.8')).toBe(true);
    for (const no of [undefined, '', 'identity', 'br', 'gzip;q=0', 'gzip; q=0.0', 'x-gzip-like']) expect(takesGzip(no), String(no)).toBe(false);
  });

  it('живе зʼєднання не стискається, навіть коли браузер пропонує: айфони таке рвали', async () => {
    const socket = new WebSocket(`ws://127.0.0.1:${String(await table())}`, { perMessageDeflate: true });
    await new Promise((resolve) => socket.once('open', resolve));
    const agreed = socket.extensions;
    socket.terminate();
    expect(agreed).toBe('');
  });
});
