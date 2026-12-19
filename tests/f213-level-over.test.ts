// Test for F-213. The player is told how the level ended.
//
// When the GM confirms everyone at once — the usual way — the call closes in the same
// moment, and the level card used to vanish from the phones without a word: the line
// "the GM confirmed" was seen only by whoever was confirmed before the others. A cancelled
// level vanished the same way, and the player could not tell one from the other.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, LevelCallMessage, LevelUpChoice } from '../packages/protocol/src/index.js';
import { start, type Server } from '../apps/server/src/index.js';
import { PhoneLevelOver } from '../apps/web/src/LevelUp.js';
import { settled, WebSocket } from './support/wait.js';

const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const ALISTER: LevelUpChoice = { kind: 'level-up', classIndex: 0, hitPoints: 6, powers: ['Force Jump', 'Slow'] };
const SANDRA: LevelUpChoice = { kind: 'level-up', classIndex: 0, hitPoints: 4, powers: ['Force Jump', 'Heal'] };
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Screen { send: (m: unknown) => void; calls: () => LevelCallMessage[] }
async function connect(port: number, role: 'gm' | 'player', character?: string): Promise<Screen> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', role, ...(character === undefined ? {} : { character }) }));
  await settled();
  return { send: (m) => socket.send(JSON.stringify(m)), calls: () => got.filter((m): m is LevelCallMessage => m.type === 'level-call') };
}
async function table(): Promise<{ gm: Screen; alister: Screen; sandra: Screen; nigra: Screen; port: number }> {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f213-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  server = await start(0, { eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'), repoDir: dir, stateDir: dir, shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
  const { port } = server;
  return { gm: await connect(port, 'gm'), alister: await connect(port, 'player', 'alister'), sandra: await connect(port, 'player', 'sandra-vong'), nigra: await connect(port, 'player', 'nigra-4'), port };
}

describe('F-213 гравець бачить, чим скінчився рівень', () => {
  it('майстер підтвердив усіх разом — кожен телефон чує, що його рівень записано', async () => {
    const { gm, alister, sandra, nigra, port } = await table();
    gm.send({ type: 'level-call', characters: ['alister', 'sandra-vong'] });
    await settled();
    alister.send({ type: 'level-draft', choice: ALISTER });
    sandra.send({ type: 'level-draft', choice: SANDRA });
    await settled();
    gm.send({ type: 'level-confirm' });
    await settled();

    expect(alister.calls().at(-1)?.call, 'оголошення закрите').toBeNull();
    expect(alister.calls().at(-1)?.ended).toEqual({ reason: 'confirmed', entries: [{ character: 'alister', status: 'done' }] });
    expect(sandra.calls().at(-1)?.ended?.entries.map((e) => e.character), 'кожному — лише своє').toEqual(['sandra-vong']);
    expect(nigra.calls().some((m) => m.ended !== undefined), 'кому не оголошували, тому й не кажуть').toBe(false);
    expect(gm.calls().at(-1)?.call, 'майстер готовий до наступного рівня').toBeNull();

    const later = await connect(port, 'player', 'alister');
    expect(later.calls().at(-1)?.ended, 'хто відкрив потім — бачить уже новий лист, а не новину').toBeUndefined();
  });

  it('майстер скасував — телефон чує саме це, а не тишу', async () => {
    const { gm, alister } = await table();
    gm.send({ type: 'level-call', characters: ['alister'] });
    await settled();
    alister.send({ type: 'level-draft', choice: ALISTER });
    await settled();
    gm.send({ type: 'level-cancel' });
    await settled();
    expect(alister.calls().at(-1)?.ended?.reason).toBe('cancelled');
    expect(alister.calls().at(-1)?.ended?.entries[0]?.status, 'вибране, але не записане').toBe('chosen');
  });

  it('частину підтвердив — оголошення ще відкрите, новини про кінець немає', async () => {
    const { gm, alister } = await table();
    gm.send({ type: 'level-call', characters: ['alister', 'sandra-vong'] });
    await settled();
    alister.send({ type: 'level-draft', choice: ALISTER });
    await settled();
    gm.send({ type: 'level-confirm' });
    await settled();
    expect(alister.calls().at(-1)?.call?.entries[0]?.status).toBe('done');
    expect(alister.calls().at(-1)?.ended).toBeUndefined();
  });

  it('на телефоні — словами, і картка лишається, доки гравець не скаже «зрозуміло»', () => {
    const shown = (reason: 'confirmed' | 'cancelled', status: 'done' | 'chosen' | 'thinking'): string =>
      text(renderToStaticMarkup(createElement(PhoneLevelOver, { reason, entry: { character: 'alister', status }, dismiss: () => undefined })));
    expect(shown('confirmed', 'done')).toContain('Майстер підтвердив — у тебе новий рівень');
    expect(shown('cancelled', 'chosen')).toContain('Майстер скасував рівень — у лист нічого не записано');
    expect(shown('confirmed', 'done')).toContain('зрозуміло');
  });
});
