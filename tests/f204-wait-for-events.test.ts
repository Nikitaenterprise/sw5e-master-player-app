// Test for F-204. Tests wait for what happens, not for a number of milliseconds.
//
// Seventy-odd places said "sleep 300 ms, the server has surely answered". On a busy machine
// it had not, and the check went red for nothing. Now there is one way to wait, and this
// file guards both halves of it: that the way works, and that nobody goes back to sleeping.
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FromServer } from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { settled, WebSocket } from './support/wait.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/**
 * The timers of a test that end in going on. A timer that fails the test is a limit on
 * waiting, not a wait, and is welcome.
 */
function sleeps(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/\bsetTimeout\(|node:timers\/promises|\bsetInterval\(/g)) {
    const call = text.slice(m.index, m.index + 160);
    if (m[0] === 'setInterval(' || /^setTimeout\([^]*?\b(?:reject|bad|fail|stop)\(/.test(call)) continue;
    found.push(call.split('\n')[0] as string);
  }
  return found;
}

describe('F-204 тести чекають на подію, а не на час', () => {
  it('жоден тест не спить наосліп', () => {
    const asleep = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.ts') && !f.startsWith('f204'))
      .flatMap((file) => sleeps(readFileSync(join(import.meta.dirname, file), 'utf8')).map((line) => `${file}: ${line}`));
    expect(asleep, 'замість паузи — settled() або until() із tests/support/wait.ts').toEqual([]);
  });

  it('паузу сторож помічає, а межу очікування — ні', () => {
    expect(sleeps('await new Promise((r) => setTimeout(r, 300));')).toHaveLength(1);
    expect(sleeps("import { setTimeout as sleep } from 'node:timers/promises';")).toHaveLength(1);
    expect(sleeps("const clock = setTimeout(() => reject(new Error('тиша')), 8000);")).toEqual([]);
  });

  it('settled(): сто змін поспіль оброблено, записано й видно на чужому екрані', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f204-'));
    server = await start(0, { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 });
    const port = server.port;
    const open = async (hello: object): Promise<{ socket: WebSocket; got: FromServer[] }> => {
      const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
      const got: FromServer[] = [];
      socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
      await new Promise((r) => socket.on('open', r));
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await settled();
      return { socket, got };
    };
    const gm = await open({ role: 'gm' });
    const phone = await open({ role: 'player', character: 'sandra-vong' });
    expect(phone.got.some((m) => m.type === 'state'), 'привітання оброблено').toBe(true);
    for (let i = 1; i <= 100; i += 1) {
      gm.socket.send(JSON.stringify({ type: 'intent', character: 'sandra-vong', id: `s-${String(i)}`, changes: { temporaryHitPoints: i } }));
    }
    await settled();
    expect(new Log(dir, 1).read().events, 'усі в журналі').toHaveLength(100);
    expect(phone.got.filter((m) => m.type === 'event'), 'і всі на телефоні').toHaveLength(100);
    gm.socket.close();
    phone.socket.close();
  });

  it('settled() без жодного сокета — помилка, а не тиха згода', async () => {
    await expect(settled()).rejects.toThrow('нема кого питати');
  });

  it('у процесі написано: мигтючий тест — вада', () => {
    expect(readFileSync(join(import.meta.dirname, '..', 'docs', 'ПРОЦЕС.md'), 'utf8')).toContain('## Мигтючий тест — це вада');
  });
});
