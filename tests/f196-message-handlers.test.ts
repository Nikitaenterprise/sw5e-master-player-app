// Test for F-196. Every message has its handler, and the compiler counts them.
//
// The server used to answer messages with one chain of conditions fifteen hundred lines
// long, all of it inside `start()`. A message added to the protocol and forgotten there
// was refused with words about something else, and nobody saw it until the table did. Now
// there is a table of handlers typed by the protocol: here the compiler is asked to build
// one with a hole in it. And since every handler parses what it is sent, an empty message
// of every kind goes to a live server — each is answered in words, none trips over it.
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import type { FromServer } from '../packages/protocol/src/index.js';
import type { ClientKind } from '../apps/server/src/messages/game.js';
import { start, type Server } from '../apps/server/src/index.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const lines = (path: string): number => readFileSync(join(root, path), 'utf8').split('\n').length;
const temporary: string[] = [];
const newDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f196-'));
  temporary.push(dir);
  return dir;
};
afterAll(() => { for (const dir of temporary) rmSync(dir, { recursive: true, force: true }); });

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

/** Every kind there is. Typed as a full record: a new message does not compile here either. */
const KINDS: Record<ClientKind, true> = {
  'raw-choice': true, 'raw-undo': true, 'level-call': true, 'level-draft': true, 'level-confirm': true,
  'level-cancel': true, ask: true, answer: true, intent: true, rest: true, 'glossary-set': true,
  'glossary-search': true, 'generate-encounter': true, 'throw-item': true, 'throw-done': true,
  'combat-start': true, 'combat-roll': true, 'combat-turn': true, 'combat-note': true, 'counts-set': true,
  'enemies-add': true, 'enemy-ships-add': true, 'enemy-damage': true, 'enemy-remove': true,
  'enemy-conditions': true, 'enemy-effects': true, 'attack-roll': true, 'turn-done': true, 'death-save': true,
  'use-item': true, 'drop-item': true, 'homebrew-set': true, 'use-feature': true, 'handout-send': true,
  'handout-withdraw': true, 'chat-send': true, 'npc-set': true, 'npc-use': true, 'npc-use-undo': true,
  'npc-remove': true, 'npcs-clear': true, 'weather-set': true, 'weather-roll': true, 'ship-damage': true,
  'ship-set': true, 'ship-turn': true, 'ship-destruction-save': true, 'ship-power': true, 'crew-set': true,
  // These two end something, so they go last.
  'combat-end': true, 'close-session': true,
};

async function screen(port: number, role: 'gm' | 'player'): Promise<{ got: FromServer[]; send: (m: unknown) => void }> {
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((resolve) => socket.once('open', resolve));
  socket.send(JSON.stringify({ type: 'hello', role, ...(role === 'player' ? { character: 'alister' } : {}) }));
  await expect.poll(() => got.some((m) => m.type === 'sheets')).toBe(true);
  return { got, send: (m) => socket.send(JSON.stringify(m)) };
}

async function table(): Promise<number> {
  const dir = newDir();
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  server = await start(0, {
    eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'),
    repoDir: dir, stateDir: dir, saveDir: join(dir, 'saved'), sessionNumber: 1,
  });
  return server.port;
}

describe('F-196 кожне повідомлення має свій обробник', () => {
  it('пропущений обробник ловить компілятор, і називає, який саме', () => {
    const dir = newDir();
    const game = join(root, 'apps', 'server', 'src', 'messages', 'game.js').split('\\').join('/');
    writeFileSync(join(dir, 'hole.ts'), [
      `import type { Handlers } from '${game}';`,
      "declare const almost: Omit<Handlers, 'chat-send'>;",
      'export const handlers: Handlers = almost;',
    ].join('\n'));
    writeFileSync(join(dir, 'full.ts'), [
      `import type { Handlers } from '${game}';`,
      "declare const almost: Omit<Handlers, 'chat-send'>;",
      "export const handlers: Handlers = { ...almost, 'chat-send': () => {} };",
    ].join('\n'));
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify({
      extends: join(root, 'tsconfig.json'),
      compilerOptions: { typeRoots: [join(root, 'node_modules', '@types')] },
      include: ['*.ts'],
    }));
    const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
    const said = spawnSync(process.execPath, [tsc, '-p', dir, '--noEmit', '--pretty', 'false'], { cwd: root, encoding: 'utf8' }).stdout;
    expect(said).toMatch(/hole\.ts\(3,14\): error TS2741: Property '"chat-send"' is missing/);
    expect(said).not.toContain('full.ts');
  });

  it('сервер справді бере обробники з цієї таблиці, а не з ланцюжка умов', () => {
    const source = readFileSync(join(root, 'apps', 'server', 'src', 'index.ts'), 'utf8');
    expect(source).toContain('const handlers: Handlers = {');
    expect(source).toContain('handlers[known](');
    for (const kind of Object.keys(KINDS)) expect(source, kind).not.toContain(`=== '${kind}'`);
  });

  it('порожнє повідомлення кожного виду — від майстра й від гравця — не валить сервер', async () => {
    const port = await table();
    const gm = await screen(port, 'gm');
    const player = await screen(port, 'player');
    for (const kind of Object.keys(KINDS)) {
      player.send({ type: kind });
      gm.send({ type: kind });
    }
    await expect.poll(() => gm.got.some((m) => m.type === 'session-closed')).toBe(true);
    const tripped = [...gm.got, ...player.got].filter((m) => m.type === 'error');
    expect(tripped).toEqual([]);
    expect(player.got.filter((m) => m.type === 'refused').length, 'гравцеві відмовляють словами').toBeGreaterThan(30);
  });

  it('вигадані назви, навіть вбудовані в саму мову, дістають відмову, а не помилку', async () => {
    const gm = await screen(await table(), 'gm');
    const strange = [{ type: 'constructor' }, { type: '__proto__' }, { type: 'toString' }, { type: 'no-such' }, { type: 7 }, {}, [], 'hello', null];
    for (const message of strange) gm.send(message);
    await expect.poll(() => gm.got.filter((m) => m.type === 'refused').length).toBe(strange.length);
    expect(gm.got.filter((m) => m.type === 'error')).toEqual([]);
  });

  it('файли сервера не виростають знову: нове повідомлення йде у свій файл', () => {
    expect(lines('apps/server/src/index.ts'), 'apps/server/src/index.ts').toBeLessThan(1400);
    for (const file of readdirSync(join(root, 'apps', 'server', 'src', 'messages'))) {
      expect(lines(`apps/server/src/messages/${file}`), file).toBeLessThan(500);
    }
  });
});
