// Test for F-208. The scene's lines leave with the evening they belong to.
//
// "Close the session" empties the feed: a new evening starts with a clean page. The scene's
// own lines — who came in, what the weather did — stayed on the GM's screen until the app
// was started again, each with its "undo", and that button would have put last month's
// merchant into tonight's scene. Found by the random evenings of F-205.
import { afterEach, describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FromServer, SceneNote } from '../packages/protocol/src/index.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { settled, until, WebSocket } from './support/wait.js';

const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-208 рядки сцени кінчаються разом із вечором', () => {
  it('«Закрити сесію» прибирає їх у майстра одразу, а в журналі вони лишаються', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f208-'));
    cpSync(join(import.meta.dirname, '..', 'state', 'scene'), join(dir, 'scene'), { recursive: true });
    const options: Options = { eventsDir: join(dir, 'events'), charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, saveDir: join(dir, 'saved') };
    server = await start(0, options);
    const socket = new WebSocket(`ws://127.0.0.1:${String(server.port)}`);
    const got: FromServer[] = [];
    socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
    await new Promise((r) => socket.on('open', r));
    const send = (m: object): void => socket.send(JSON.stringify(m));
    const notes = (): SceneNote[] => (got.filter((m) => m.type === 'scene-notes').at(-1) as { notes: SceneNote[] }).notes;

    send({ type: 'hello', role: 'gm' });
    send({ type: 'npc-set', npc: { id: 'n1', name: 'Торговець', attitude: 'friendly', wants: '', modifiers: [], shown: true } });
    send({ type: 'weather-set', weather: 'para' });
    await settled();
    expect(notes().length, 'за вечір — два рядки').toBe(2);

    send({ type: 'close-session' });
    await until(() => got.some((m) => m.type === 'session-closed'));
    await settled();
    expect(notes(), 'новий вечір — чиста сторінка').toEqual([]);

    send({ type: 'weather-set', weather: 'spiv' });
    await settled();
    expect(notes().map((n) => n.text), 'і далі — лише сьогоднішнє').toHaveLength(1);
    const kept = new Log(options.eventsDir as string).readAll();
    expect(kept.npcs.length + kept.scene.length, 'з журналу нічого не зникло').toBeGreaterThanOrEqual(5);
    socket.close();
  });
});
