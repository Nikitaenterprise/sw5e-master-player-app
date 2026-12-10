// Test for F-141. Hot update during a session: ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.bat.
//
// The owner's check: start this .bat, ask Claude to add an item or change a label — in a
// few seconds the change is on the screens, the fight and the hit points where they were,
// nobody has to log in again. So: a change is sorted into client, server or both; the
// client is built aside and replaces the served one only when the build succeeded; the
// server's code is loaded aside before the process is restarted; the running server tells
// the screens to reload, and tells the GM alone what broke — but only the supervisor may
// say so, from this computer, with its key; the launcher has its Mac twin.
import { describe, it, expect, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FromServer } from '../packages/protocol/src/index.js';
import { buildClient, checkServer, kindOf, merge, shortError } from '../tools/hot.js';
import { start, type Server } from '../apps/server/src/index.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
  delete process.env['HOLOTABLE_HOT_TOKEN'];
});

/** A spawnSync stand-in: what the build or the check "printed", and whether it made the page. */
function fakeRun(status: number, output: string, makePage?: string) {
  return ((_cmd: string, args: readonly string[]) => {
    if (makePage !== undefined) {
      const out = args[args.indexOf('--outDir') + 1] as string;
      mkdirSync(out, { recursive: true });
      writeFileSync(join(out, 'index.html'), makePage);
    }
    return { status, stdout: output, stderr: '', pid: 0, output: [], signal: null };
  }) as unknown as typeof import('node:child_process').spawnSync;
}

describe('F-141 гаряче оновлення під час сесії', () => {
  it('зміна коду сортується: клієнт, сервер чи обидва; збірки, дані й тести — ні', () => {
    expect(kindOf('apps/web/src/App.tsx')).toBe('client');
    expect(kindOf('apps/web/src/style.css')).toBe('client');
    expect(kindOf('screens/weather/index.tsx')).toBe('client');
    expect(kindOf('apps/server/src/index.ts')).toBe('server');
    expect(kindOf('packages/protocol/src/index.ts'), 'спільний код — і там, і там').toBe('both');
    expect(kindOf('apps/web/dist/assets/index.js')).toBeNull();
    expect(kindOf('apps/web/node_modules/x/index.ts')).toBeNull();
    expect(kindOf('apps/web/src/logo.png')).toBeNull();
    expect(merge(['client', 'client'])).toEqual({ client: true, server: false });
    expect(merge(['client', 'server'])).toEqual({ client: true, server: true });
    expect(merge(['both', null])).toEqual({ client: true, server: true });
  });

  it('зламана збірка не чіпає ту, на якій іде гра; вдала — стає на її місце', () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f141-'));
    const served = join(dir, 'apps', 'web', 'dist');
    mkdirSync(served, { recursive: true });
    writeFileSync(join(served, 'index.html'), 'стара збірка');
    const broken = buildClient(dir, fakeRun(1, 'src/App.tsx: ERROR: Expected ")" but found "}"'));
    expect(broken).toEqual({ ok: false, text: 'клієнт не зібрався: src/App.tsx: ERROR: Expected ")" but found "}"' });
    expect(readFileSync(join(served, 'index.html'), 'utf8'), 'гра йде на попередній збірці').toBe('стара збірка');
    expect(buildClient(dir, fakeRun(0, '', 'нова збірка'))).toEqual({ ok: true });
    expect(readFileSync(join(served, 'index.html'), 'utf8')).toBe('нова збірка');
    expect(existsSync(join(dir, '.cache', 'hot', 'dist-next')), 'проміжна тека прибрана').toBe(false);
  });

  it('код сервера спершу завантажується збоку: справжній — завантажується, зламаний — каже чому', () => {
    expect(checkServer(root)).toEqual({ ok: true });
    expect(checkServer(root, fakeRun(1, "SyntaxError: Unexpected token '}'\n    at file:///apps/server/src/index.ts:12")))
      .toEqual({ ok: false, text: "сервер не запуститься: SyntaxError: Unexpected token '}' · at file:///apps/server/src/index.ts:12" });
    expect(shortError('a\nb\nc\nd\ne')).toBe('a · b · c');
    // What Vite really prints: colours and its own headings go, the file and the fault stay.
    expect(shortError('error during build:\nBuild failed with 1 error:\n\u001b[31m[builtin:vite-transform] \u001b[0mUnexpected token\n  at apps/web/src/Levels.tsx:188:27'))
      .toBe('[builtin:vite-transform] Unexpected token · at apps/web/src/Levels.tsx:188:27');
  }, 60_000);

  it('сервер: «оновити» — всім екранам, що зламалось — лише майстрові; без ключа — нічого', async () => {
    process.env['HOLOTABLE_HOT_TOKEN'] = 'test-key-0f3a';
    const events = mkdtempSync(join(tmpdir(), 'holotable-f141-ev-'));
    server = await start(0, { eventsDir: events, charactersDir: join(FROZEN, 'source-exports'), repoDir: events, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
    const port = server.port;
    const { default: WebSocket } = await import('ws');
    const open = async (hello: object): Promise<{ got: FromServer[]; close: () => void }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify(hello));
      await new Promise((r) => setTimeout(r, 300));
      return { got, close: () => socket.close() };
    };
    const gm = await open({ type: 'hello', role: 'gm' });
    const phone = await open({ type: 'hello', role: 'player', character: 'alister' });
    const post = (body: object, key?: string): Promise<Response> => fetch(`http://127.0.0.1:${port}/api/hot`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...(key === undefined ? {} : { 'x-holotable-hot': key }) }, body: JSON.stringify(body),
    });
    expect((await post({ reload: true, problem: null })).status, 'без ключа — нічого').toBe(404);
    expect((await post({ reload: true, problem: null }, 'someone-else')).status).toBe(404);
    expect((await fetch(`http://127.0.0.1:${port}/api/hot`)).status, 'не POST — нічого').toBe(404);

    expect((await post({ reload: true, problem: null }, 'test-key-0f3a')).status).toBe(204);
    await new Promise((r) => setTimeout(r, 200));
    expect(gm.got.filter((m) => m.type === 'hot').at(-1)).toEqual({ type: 'hot', reload: true, problem: null });
    expect(phone.got.filter((m) => m.type === 'hot').at(-1)).toEqual({ type: 'hot', reload: true, problem: null });

    await post({ reload: false, problem: 'клієнт не зібрався: App.tsx' }, 'test-key-0f3a');
    await new Promise((r) => setTimeout(r, 200));
    expect(gm.got.filter((m) => m.type === 'hot').at(-1)).toEqual({ type: 'hot', reload: false, problem: 'клієнт не зібрався: App.tsx' });
    expect(phone.got.filter((m) => m.type === 'hot').at(-1), 'гравцям — без технічних подробиць').toEqual({ type: 'hot', reload: false, problem: null });
    const late = await open({ type: 'hello', role: 'gm' });
    expect(late.got.find((m) => m.type === 'hot'), 'майстер, що прийшов пізніше, теж бачить червоний рядок').toEqual({ type: 'hot', reload: false, problem: 'клієнт не зібрався: App.tsx' });
    for (const s of [gm, phone, late]) s.close();
  }, 30_000);

  it('без режиму оновлення ендпоінта немає зовсім', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f141-off-'));
    server = await start(0, { eventsDir: events, charactersDir: join(FROZEN, 'source-exports'), repoDir: events, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
    const r = await fetch(`http://127.0.0.1:${server.port}/api/hot`, { method: 'POST', headers: { 'x-holotable-hot': '' }, body: '{}' });
    expect(r.status).toBe(404);
  });

  it('запуск подвійним кліком: .bat і його близнюк для Mac кажуть те саме й запускають «hot»', () => {
    const bat = readFileSync(join(root, 'ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.bat'), 'utf8');
    const mac = readFileSync(join(root, 'ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.command'), 'utf8');
    expect(bat).toContain('call npm run hot');
    expect(mac).toContain('npm run hot');
    expect(mac.startsWith('#!/bin/bash\n')).toBe(true);
    expect(mac).toContain('cd "$(dirname "$0")"');
    if (process.platform !== 'win32') expect(statSync(join(root, 'ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.command')).mode & 0o111).not.toBe(0);
    const lines = bat.split(/\r?\n/).filter((l) => l.startsWith('echo   ')).map((l) => l.slice(5).replace(/\.bat\b/g, '.command'));
    expect(lines.length).toBe(3);
    for (const line of lines) expect(mac, `Mac не каже «${line}»`).toContain(line);
    const index = execFileSync('git', ['ls-files', '-s', '--', 'ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.command'], { cwd: root, encoding: 'utf8' });
    if (index !== '') expect(index.startsWith('100755')).toBe(true);
    const scripts = (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['hot']).toBe('npm run build && tsx tools/hot.ts');
  });
});
