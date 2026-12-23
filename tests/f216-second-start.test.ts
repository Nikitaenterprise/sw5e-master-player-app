// Test for F-216. A second double-click on a launcher, while the first one still runs.
//
// The owner reviewed the looks, left the black window open behind the others, and the next
// double-click died with "EADDRINUSE" and a stack trace. Worse than the words: by then the
// second start had already done its work — a demo wipes its folder, the running demo's log
// with it. So: the port is asked about first, and the answer is said in Ukrainian; the same
// Holotable in the same mode is opened, a game is never started over a demo nor a demo over a
// game, a stranger on the port is named as one.
//
// The launchers are run the way the owner runs them: the real entry point in its own process,
// on a fixed port, twice.
import { afterEach, describe, expect, it } from 'vitest';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer, type Server as NetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start, type Server } from '../apps/server/src/index.js';
import { PORT_TAKEN, secondStart, whoHolds, type Wanted } from '../apps/server/src/second-start.js';

const root = join(import.meta.dirname, '..');
const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const step of cleanup.splice(0).reverse()) await step();
});

/** A port nobody holds right now, to start on twice. */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.listen(0, () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

/** Some other program on the port: it accepts and says nothing a Holotable would. */
function stranger(port: number): Promise<NetServer> {
  return new Promise((resolve) => {
    // Each connection is dropped right after the answer: close() waits for open ones.
    const other = createServer((socket) => {
      socket.end('HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\nhi', () => socket.destroy());
    });
    other.listen(port, () => resolve(other));
  });
}

/** An in-process server on its own copy of the fixtures, so nothing of the owner's is touched. */
async function ours(port: number, demo: boolean): Promise<Server> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f216-'));
  cpSync(join(root, 'tests', 'fixtures', 'characters'), join(dir, 'characters'), { recursive: true });
  const server = await start(port, {
    demo, eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'),
    stateDir: dir, repoDir: dir, storyDir: join(dir, 'story'), saveDir: join(dir, 'saved'),
  });
  cleanup.push(async () => {
    await server.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  return server;
}

interface Run {
  output: string;
  code: number | null;
}

/** The real entry point, as a launcher starts it. `live` — wait until it serves, then leave it running. */
function launch(port: number, env: Record<string, string>, live = false): Promise<Run> {
  const child = spawn(process.execPath, ['--import', 'tsx', join('apps', 'server', 'src', 'run.ts')], {
    cwd: root,
    // HOLOTABLE_OPEN stays empty: a test must not open a browser on anyone's screen.
    env: { ...process.env, HOLOTABLE_PORT: String(port), HOLOTABLE_OPEN: '', HOLOTABLE_DEMO: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (live) cleanup.push(() => { child.kill(); });
  return new Promise((resolve, reject) => {
    let output = '';
    const clock = setTimeout(() => {
      child.kill();
      reject(new Error(`за 30 секунд ні старту, ні виходу. Що написав:\n${output}`));
    }, 30_000);
    const read = (chunk: Buffer): void => {
      output += chunk.toString('utf8');
      if (live && output.includes(`http://localhost:${String(port)}/`)) {
        clearTimeout(clock);
        resolve({ output, code: null });
      }
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', (code) => {
      clearTimeout(clock);
      if (live) reject(new Error(`сервер завершився з кодом ${String(code)}, не піднявшись:\n${output}`));
      else resolve({ output, code });
    });
  });
}

const want = (demo: boolean, open: string): Wanted => ({ demo, open, port: 7777 });

describe('F-216 · другий подвійний клік не падає й нічого не зачіпає', () => {
  it('той самий Holotable у тому самому режимі — відкривається той, що працює, другий не стартує', () => {
    const looks = secondStart(want(true, '/looks.html'), { kind: 'holotable', demo: true });
    expect(looks.open).toBe('/looks.html');
    expect(looks.lines.join(' ')).toContain('уже працює');
    expect(looks.lines.join(' '), 'як перезапустити').toContain('закрий те вікно');
    expect(secondStart(want(false, '/?as=gm'), { kind: 'holotable', demo: false }).open, 'гра поверх гри').toBe('/?as=gm');
    expect(secondStart(want(true, '/demo.html'), { kind: 'holotable', demo: true }).open, 'демо поверх демо').toBe('/demo.html');
    expect(secondStart(want(true, ''), { kind: 'holotable', demo: true }).open, 'нема що відкривати — нічого').toBeNull();
  });

  it('гра поверх демо й демо поверх гри — відмова словами, нічого не відкрито', () => {
    const game = secondStart(want(false, '/?as=gm'), { kind: 'holotable', demo: true });
    expect(game.open, 'гра пішла б у демо-журнал, який зникає').toBeNull();
    expect(game.lines.join(' ')).toContain('демо-журнал');
    const demo = secondStart(want(true, '/demo.html'), { kind: 'holotable', demo: false });
    expect(demo.open, 'кнопки демо змінили б справжніх персонажів').toBeNull();
    expect(demo.lines.join(' ')).toContain('справжня гра');
    // A Holotable from before F-216 does not say which it is: only the gallery opens on it.
    expect(secondStart(want(false, '/?as=gm'), { kind: 'holotable', demo: null }).open).toBeNull();
    expect(secondStart(want(true, '/demo.html'), { kind: 'holotable', demo: null }).open).toBeNull();
  });

  it('огляд виглядів відкривається на будь-якому Holotable: він не відкриває сокета й нічого не пише', () => {
    expect(secondStart(want(true, '/looks.html'), { kind: 'holotable', demo: false }).open).toBe('/looks.html');
    expect(secondStart(want(true, '/looks.html?set=first'), { kind: 'holotable', demo: null }).open).toBe('/looks.html?set=first');
  });

  it('чужа програма на порту — так і сказано, з номером порту', () => {
    const other = secondStart(want(false, '/?as=gm'), { kind: 'other' });
    expect(other.open).toBeNull();
    expect(other.lines.join(' ')).toContain('Порт 7777 тримає інша програма');
  });

  it('хто тримає порт: нікого, Holotable (гра чи демо) чи чужа програма', async () => {
    const port = await freePort();
    expect(await whoHolds(port)).toEqual({ kind: 'free' });
    const other = await stranger(port);
    cleanup.push(() => new Promise<void>((done) => { other.close(() => done()); }));
    expect(await whoHolds(port)).toEqual({ kind: 'other' });
    const demo = await ours(0, true);
    expect(await whoHolds(demo.port), 'сервер каже про себе, що він демо').toEqual({ kind: 'holotable', demo: true });
    const game = await ours(0, false);
    expect(await whoHolds(game.port)).toEqual({ kind: 'holotable', demo: false });
  });

  it('зайнятий порт — це відповідь, а не падіння процесу: start() відмовляє з EADDRINUSE', async () => {
    const port = await freePort();
    const other = await stranger(port);
    cleanup.push(() => new Promise<void>((done) => { other.close(() => done()); }));
    await expect(ours(port, true)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });

  it('другий запуск тієї самої гри — каже, що вже працює, і виходить; перший працює далі', async () => {
    const port = await freePort();
    await launch(port, {}, true);
    const second = await launch(port, {});
    expect(second.output, 'жодного стеку англійською').not.toMatch(/EADDRINUSE|at Server\./);
    expect(second.output).toContain('Holotable уже працює');
    expect(second.code, 'код виходу «порт зайнятий» — на ньому зупиняється й режим оновлення').toBe(PORT_TAKEN);
    expect(await whoHolds(port), 'перший сервер живий').toEqual({ kind: 'holotable', demo: false });
  });

  it('демо поверх справжньої гри — відмова, і папку демо не стерто', async () => {
    const port = await freePort();
    await launch(port, {}, true);
    // Only looked at, never written: the owner's own demo may be running from it right now.
    const folder = join(root, '.cache', 'demo');
    const before = existsSync(folder) ? statSync(folder).mtimeMs : null;
    const demo = await launch(port, { HOLOTABLE_DEMO: '1' });
    expect(demo.output).toContain('Демо поверх неї не запускаю');
    expect(demo.code).toBe(PORT_TAKEN);
    expect(existsSync(folder) ? statSync(folder).mtimeMs : null, 'демо стерло свою папку, так і не запустившись').toBe(before);
  });

  it('чужа програма на порту — сервер каже це словами й виходить', async () => {
    const port = await freePort();
    const other = await stranger(port);
    cleanup.push(() => new Promise<void>((done) => { other.close(() => done()); }));
    const run = await launch(port, {});
    expect(run.output).toContain(`Порт ${String(port)} тримає інша програма`);
    expect(run.output).not.toMatch(/EADDRINUSE|at Server\./);
    expect(run.code).toBe(PORT_TAKEN);
  });

  it('режим оновлення виходить разом із сервером, якому порт не дістався, — лише на першому старті', () => {
    const hot = readFileSync(join(root, 'tools', 'hot.ts'), 'utf8');
    expect(hot).toMatch(/if \(firstStart\) started\.once\('exit', \(code\) => \{ if \(code === PORT_TAKEN\) process\.exit\(PORT_TAKEN\); \}\);/);
  });
});
