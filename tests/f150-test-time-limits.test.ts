// Test for F-150. Tests that flicker under load: the time limits agree with each other.
//
// The owner's check: ПЕРЕВІРИТИ.bat run several times in a row, with the computer busy,
// stays green every time. The cause of the red runs was a mismatch: the tests waited up
// to 8 or 10 seconds for the server's answer, while Vitest stopped every test after 5.
// So: the test limit is set in vitest.config.ts and is generous; no wait inside any test
// is longer than it; and the waits for a server's answer are not shorter than 8 seconds.
// The second cause was a port: on macOS the kernel could give a test server a port that
// another program (PhpStorm, 63342) holds on 127.0.0.1 only, and the test then talked to
// that program and got its 404. A server on a kernel-picked port checks that 127.0.0.1
// reaches it, and takes another port when it does not. The third: two test files, running
// at the same moment, both wiped and refilled the one demo folder of the repository; each
// now makes its demo in a scratch folder of its own. And a test's own limit, written when
// the common one was 5 seconds to give it room, now only cut it shorter: none is left
// below the common limit.
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, type Server as NetServer } from 'node:net';
import { reachesItself } from '../apps/server/src/index.js';
import config from '../vitest.config.js';

const root = join(import.meta.dirname, '..');
const limit = config.test?.testTimeout ?? 5000;

/** Every wait for an answer a test sets: "() => boolean, ms = 8000", "?? 8000", "reject(...)), 8000)". A plain pause is not one. */
function innerWaits(): { file: string; ms: number }[] {
  const found: { file: string; ms: number }[] = [];
  const files = [...readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts')), 'support/wait.ts'];
  for (const file of files) {
    const text = readFileSync(join(root, 'tests', file), 'utf8');
    // Most tests wait through tests/support/wait.ts since F-204: its one limit counts for all of them.
    const patterns = [/\bPATIENCE = (\d[\d_]*);/g, /=> boolean, ms = (\d[\d_]*)\)/g, /\bms \?\? (\d[\d_]*)/g, /reject\(new Error\([^)]*\)\), (\d[\d_]*)\)/g];
    for (const re of patterns) for (const m of text.matchAll(re)) found.push({ file, ms: Number((m[1] as string).replace(/_/g, '')) });
  }
  return found;
}

describe('F-150 межі часу в тестах', () => {
  it('межа на один тест задана й щедра: хвилина, і на підготовку теж', () => {
    expect(limit, 'без vitest.config.ts Vitest зупиняє тест через 5 секунд').toBeGreaterThanOrEqual(60_000);
    expect(config.test?.hookTimeout).toBeGreaterThanOrEqual(60_000);
  });

  it('жоден тест не чекає довше, ніж йому дозволено', () => {
    const waits = innerWaits();
    expect(waits.length, 'очікування знайдені — перевірка не порожня').toBeGreaterThan(10);
    expect(waits.some((w) => w.file === 'support/wait.ts'), 'спільне очікування теж перевірено').toBe(true);
    expect(waits.filter((w) => w.ms >= limit), 'тест чекає довше за межу — його вбʼють посеред очікування').toEqual([]);
  });

  it('на відповідь сервера кожен тест чекає щонайменше 8 секунд — під навантаженням менше замало', () => {
    expect(innerWaits().filter((w) => w.ms < 8000)).toEqual([]);
  });

  it('порт, який на 127.0.0.1 тримає чужа програма, сервер помічає — і бере інший', async () => {
    const listen = (server: NetServer, port: number, host?: string): Promise<number> => new Promise((done, fail) => {
      server.once('error', fail);
      server.listen(port, host, () => done((server.address() as { port: number }).port));
    });
    const close = (server: NetServer): Promise<void> => new Promise((done) => server.close(() => done()));
    // As PhpStorm does: a stranger on 127.0.0.1 only, then us on every address, same port.
    const stranger = createServer((s) => s.end('HTTP/1.1 404 Not Found\r\n\r\n'));
    const port = await listen(stranger, 0, '127.0.0.1');
    const ours = createServer();
    try {
      await listen(ours, port);
    } catch {
      await close(stranger);
      return; // this system refuses the double bind outright — the trap cannot happen here
    }
    expect(await reachesItself(ours, port), '127.0.0.1 веде до чужої програми').toBe(false);
    await close(ours);
    await close(stranger);
    const alone = createServer();
    const free = await listen(alone, 0);
    expect(await reachesItself(alone, free), 'звичайний порт — до нас самих').toBe(true);
    await close(alone);
  });

  it('жоден тест не чистить спільну демо-теку репозиторію — лише свою тимчасову', () => {
    const shared = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'))
      .filter((f) => /demoOptions\(root\)/.test(readFileSync(join(root, 'tests', f), 'utf8')));
    expect(shared, 'демо-тека стирається на кожен виклик — тести в паралельних процесах ламали б одне одного').toEqual([]);
  });

  it('власна межа тесту не коротша за спільну — інакше вона не дає запасу, а відбирає', () => {
    const shorter: string[] = [];
    for (const file of readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.ts'))) {
      const text = readFileSync(join(root, 'tests', file), 'utf8');
      for (const m of text.matchAll(/^  \}, (\d[\d_]{3,})\);$/gm)) { // a test's closing line: "  }, 30_000);"
        if (Number((m[1] as string).replace(/_/g, '')) < limit) shorter.push(`${file}: ${m[1] as string}`);
      }
    }
    expect(shorter).toEqual([]);
  });
});
