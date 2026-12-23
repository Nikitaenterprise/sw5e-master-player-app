// Hot update during a session (F-141): ЗАПУСТИТИ-З-ОНОВЛЕННЯМ.bat
//
// At the table something is missing right now — an item, a rule, a button — and until
// now that meant stopping the game, closing the app and starting it again. This mode
// watches the code and does it while the game goes on:
//
//   a change in the client (apps/web, screens) → the page is built again into a folder of
//   its own, and only a build that succeeded replaces the one being served; the screens
//   reload themselves, the character is remembered and the state comes from the server;
//   a change in the server → the new server code is loaded once on the side to see that it
//   loads at all, and only then the server process is restarted; sockets reconnect by
//   themselves and the state is replayed from the log (ADR 0002);
//   packages/ is shared, so a change there does both.
//
// A broken build never takes the session down: the game goes on on the previous build,
// and the GM's screen shows one red line saying what broke, in Ukrainian. No new package
// (ADR 0004): Vite is already here, the watching is node:fs.watch.
//
//   node --import tsx tools/hot.ts
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, renameSync, rmSync, watch } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PORT_TAKEN } from '../apps/server/src/second-start.js';

export type ChangeKind = 'client' | 'server' | 'both';

const CODE = /\.(ts|tsx|css|html|json|mjs)$/;

/**
 * What a changed file means: the client is rebuilt, the server restarted, or both. Null —
 * not code this mode cares about (a build's own output, data, tests, docs).
 */
export function kindOf(path: string): ChangeKind | null {
  const p = path.split(sep).join('/');
  if (/(^|\/)(node_modules|dist|\.cache)(\/|$)/.test(p) || !CODE.test(p)) return null;
  if (/^(apps\/web|screens)\//.test(p)) return 'client';
  if (/^apps\/server\//.test(p)) return 'server';
  if (/^packages\//.test(p)) return 'both';
  return null;
}

/** Several changes at once, as one decision. */
export function merge(kinds: (ChangeKind | null)[]): { client: boolean; server: boolean } {
  return {
    client: kinds.some((k) => k === 'client' || k === 'both'),
    server: kinds.some((k) => k === 'server' || k === 'both'),
  };
}

/** The first lines of a failure, enough for the GM to tell someone what broke. */
export function shortError(output: string): string {
  // Terminal colours and the builder's own headings say nothing to the GM.
  // oxlint-disable-next-line no-control-regex
  const lines = output.replace(/\u001b\[[0-9;]*m/g, '').split('\n').map((l) => l.trim())
    .filter((l) => l.trim() !== '' && !/^(error during build:|Build failed with \d+ errors?:?)$/i.test(l.trim()));
  // The fault, and where it is: a file with its line number tells whoever fixes it where to look.
  const useful = lines.filter((l) => /error|помилк|cannot|unexpected|expected|not found|syntax/i.test(l) || /\.(tsx?|css|mjs):\d+/.test(l));
  return (useful.length > 0 ? useful : lines).slice(0, 3).join(' · ').slice(0, 400);
}

/**
 * The client into a folder of its own, then — only if the build succeeded — in place of
 * the one being served. A failed build leaves the served one untouched.
 */
export function buildClient(root: string, run = spawnSync): { ok: true } | { ok: false; text: string } {
  const next = join(root, '.cache', 'hot', 'dist-next');
  rmSync(next, { recursive: true, force: true });
  const vite = join(root, 'node_modules', 'vite', 'bin', 'vite.js');
  const result = run(process.execPath, [vite, 'build', '--config', 'apps/web/vite.config.ts', '--outDir', next, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: root, encoding: 'utf8',
  });
  if (result.status !== 0 || !existsSync(join(next, 'index.html'))) {
    return { ok: false, text: `клієнт не зібрався: ${shortError(`${result.stdout ?? ''}${result.stderr ?? ''}`)}` };
  }
  const served = join(root, 'apps', 'web', 'dist');
  const old = join(root, '.cache', 'hot', 'dist-old');
  rmSync(old, { recursive: true, force: true });
  try {
    if (existsSync(served)) renameSync(served, old);
    renameSync(next, served);
  } catch {
    // Windows can refuse to rename a folder a file of which is being read: copy over it.
    cpSync(next, served, { recursive: true, force: true });
  }
  rmSync(old, { recursive: true, force: true });
  return { ok: true };
}

/** Loads the server's code once on the side: a syntax error or a missing import shows here, not at the table. */
export function checkServer(root: string, run = spawnSync): { ok: true } | { ok: false; text: string } {
  const entry = pathToFileURL(join(root, 'apps', 'server', 'src', 'index.ts')).href;
  const result = run(process.execPath, ['--import', 'tsx', '-e', `await import(${JSON.stringify(entry)})`], { cwd: root, encoding: 'utf8' });
  if (result.status === 0) return { ok: true };
  return { ok: false, text: `сервер не запуститься: ${shortError(`${result.stdout ?? ''}${result.stderr ?? ''}`)}` };
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const root = join(fileURLToPath(import.meta.url), '..', '..');
  const token = randomBytes(16).toString('hex');
  const port = Number(process.env['HOLOTABLE_PORT'] ?? 7777);
  let child: ChildProcess | null = null;
  let firstStart = true;

  const startServer = (): void => {
    const started = spawn(process.execPath, ['--import', 'tsx', 'apps/server/src/run.ts'], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...process.env,
        HOLOTABLE_HOT_TOKEN: token,
        // The GM's browser opens once, at the first start — not at every restart.
        HOLOTABLE_OPEN: firstStart ? (process.env['HOLOTABLE_OPEN'] ?? '/?as=gm') : '',
      },
    });
    // Another Holotable already holds the port (F-216): the server said so and why; watching
    // the code for a server that never started would only keep the window open for nothing.
    // Only the first start: a restart may meet its predecessor still letting go.
    if (firstStart) started.once('exit', (code) => { if (code === PORT_TAKEN) process.exit(PORT_TAKEN); });
    child = started;
    firstStart = false;
  };
  const stopServer = async (): Promise<void> => {
    const running = child;
    if (running === null) return;
    await new Promise<void>((resolve) => {
      running.once('exit', () => resolve());
      running.kill();
      setTimeout(resolve, 3000);
    });
    child = null;
  };
  /** Tells the running server what happened: reload the screens, or show the GM a problem. */
  const tell = async (body: { reload?: boolean; problem: string | null }): Promise<void> => {
    for (let i = 0; i < 20; i += 1) {
      try {
        const r = await fetch(`http://127.0.0.1:${port}/api/hot`, {
          method: 'POST', headers: { 'content-type': 'application/json', 'x-holotable-hot': token }, body: JSON.stringify(body),
        });
        if (r.ok) return;
      } catch { /* the server is still starting */ }
      await sleep(250);
    }
  };

  startServer();
  console.log('\n  Режим «розробка за столом»: зміни коду підхоплюються самі, гра не зупиняється.\n');

  const pending: (ChangeKind | null)[] = [];
  let timer: NodeJS.Timeout | null = null;
  let busy = false;
  const handle = async (): Promise<void> => {
    if (busy) { timer = setTimeout(() => void handle(), 300); return; }
    busy = true;
    const { client, server } = merge(pending.splice(0));
    let problem: string | null = null;
    if (client) {
      const built = buildClient(root);
      if (!built.ok) problem = built.text;
    }
    if (server && problem === null) {
      const checked = checkServer(root);
      if (checked.ok) {
        await stopServer();
        startServer();
      } else problem = checked.text;
    }
    if (problem !== null) console.log(`\n  ⚠ ${problem}\n  Гра йде далі на попередній збірці.\n`);
    else console.log(`  ✓ Оновлено: ${[client ? 'клієнт' : '', server ? 'сервер' : ''].filter((x) => x !== '').join(' і ')}`);
    await tell({ reload: problem === null && client, problem });
    busy = false;
  };
  for (const folder of ['apps', 'packages', 'screens']) {
    if (!existsSync(join(root, folder))) continue;
    watch(join(root, folder), { recursive: true }, (_event, name) => {
      if (name === null) return;
      const kind = kindOf(`${folder}/${String(name)}`);
      if (kind === null) return;
      pending.push(kind);
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => void handle(), 400);
    });
  }
  const quit = (): void => { void stopServer().then(() => process.exit(0)); };
  process.on('SIGINT', quit);
  process.on('SIGTERM', quit);
}

// Imported by the test for its pure parts; run only when started as a program.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
