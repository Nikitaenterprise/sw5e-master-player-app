// Test for F-207. A line torn by a power cut does not take the next one with it.
//
// The log promises to lose one event at most: the line the power went out on. That line
// stays in the file without its end, and the first line written after the restart was glued
// to it — one broken line out of two. The change had been confirmed to the player and was
// gone at the next start. So the log closes a torn line before it writes after it.
import { afterEach, describe, expect, it } from 'vitest';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GameEvent } from '../packages/protocol/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { settled, WebSocket } from './support/wait.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const TORN = '{"id":"cut","at":1,"type":"state.cha';
const scratch = (): string => mkdtempSync(join(tmpdir(), 'holotable-f207-'));
const event = (id: string): GameEvent => ({
  id, at: 1, type: 'state.changed', character: 'alister', author: { kind: 'gm', id: 'gm' },
  changes: [{ field: 'exhaustion', from: 0, to: 1 }],
});

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-207 обірваний рядок не забирає наступного', () => {
  it('після обриву посеред рядка губиться лише він, а написане раніше не переписано', () => {
    const dir = scratch();
    const log = new Log(dir, 1);
    log.append(event('1'));
    appendFileSync(log.file, TORN, 'utf8');
    const before = readFileSync(log.file, 'utf8');

    const after = new Log(dir, 1);
    after.append(event('2'));
    after.append(event('3'));
    expect(after.read().events.map((e) => e.id)).toEqual(['1', '2', '3']);
    expect(after.read().corruptLines, 'обірваний — один').toBe(1);
    expect(readFileSync(after.file, 'utf8').startsWith(before), 'журнал лише дописано').toBe(true);
  });

  it('рядок, якому бракує тільки кінця рядка, цілий — і лишається', () => {
    const dir = scratch();
    const log = new Log(dir, 1);
    writeFileSync(log.file, JSON.stringify(event('1')), 'utf8');
    log.append(event('2'));
    expect(log.read().events.map((e) => e.id)).toEqual(['1', '2']);
    expect(log.read().corruptLines).toBe(0);
  });

  it('у звичайному журналі порожніх рядків не додається', () => {
    const dir = scratch();
    for (const id of ['1', '2', '3']) new Log(dir, 1).append(event(id));
    expect(readFileSync(new Log(dir, 1).file, 'utf8').split('\n')).toHaveLength(4);
  });

  it('живий стіл: обрив, перезапуск, зміна підтверджена — і ще один перезапуск її памʼятає', async () => {
    const dir = scratch();
    const options: Options = { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
    new Log(dir, 1).append(event('1'));
    appendFileSync(join(dir, 'session-01.jsonl'), TORN, 'utf8');

    server = await start(0, options);
    const socket = new WebSocket(`ws://127.0.0.1:${String(server.port)}`);
    const said: string[] = [];
    socket.on('message', (data) => said.push(String(data)));
    await new Promise((r) => socket.on('open', r));
    socket.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    socket.send(JSON.stringify({ type: 'intent', character: 'sandra-vong', id: 'after-cut', changes: { temporaryHitPoints: 7 } }));
    await settled();
    expect(said.some((m) => m.includes('"ack"') && m.includes('after-cut')), 'гравцеві сказано: збережено').toBe(true);
    socket.close();
    await server.close();

    server = await start(0, options);
    expect(server.state.one('sandra-vong')?.temporaryHitPoints, 'і воно справді збережене').toBe(7);
  });
});
