// Test for F-137. A level at the table: the GM calls it, the phones choose, the GM confirms.
//
// The owner's check: say "level" at the table → the choice screen on the phones →
// everyone chose → you confirmed → everyone has the new level, and nobody overwrote
// anything. So: a call reaches only the phones it names, each with its own entry; a
// player's choice is a draft until the GM confirms, and sending again replaces it; an
// incomplete choice is refused in words; confirming writes everyone who chose (F-135, one
// line per character) and keeps whoever is still thinking; the call survives a restart;
// only the GM calls and confirms, only a player sends a choice.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, LevelCallMessage, LevelUpChoice, RawEvent, SheetSummary } from '../packages/protocol/src/index.js';
import { Log } from '../apps/server/src/log.js';
import { LevelCall } from '../apps/server/src/levelCall.js';
import { start, type Server } from '../apps/server/src/index.js';
import { LevelCallDesk, PhoneLevelUp } from '../apps/web/src/LevelUp.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures', 'characters');
const GM = { kind: 'gm' as const, id: 'gm' };
const ALISTER: LevelUpChoice = { kind: 'level-up', classIndex: 0, hitPoints: 6, powers: ['Force Jump', 'Slow'] };
// Sandra already knows Slow, so her two new ones are others.
const SANDRA: LevelUpChoice = { kind: 'level-up', classIndex: 0, hitPoints: 4, powers: ['Force Jump', 'Heal'] };
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
function copy(): { dir: string; exports: string; events: string } {
  const dir = mkdtempSync(join(tmpdir(), 'holotable-f137-'));
  cpSync(FROZEN, join(dir, 'characters'), { recursive: true });
  return { dir, exports: join(dir, 'characters', 'source-exports'), events: join(dir, 'events') };
}

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

interface Screen { got: FromServer[]; send: (m: unknown) => void; close: () => void; last: () => LevelCallMessage['call'] }
async function connect(port: number, role: 'gm' | 'player', character?: string): Promise<Screen> {
  const { default: WebSocket } = await import('ws');
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', role, ...(character === undefined ? {} : { character }) }));
  await new Promise((r) => setTimeout(r, 300));
  return {
    got,
    send: (m) => socket.send(JSON.stringify(m)),
    close: () => socket.close(),
    last: () => (got.filter((m) => m.type === 'level-call').at(-1) as LevelCallMessage | undefined)?.call ?? null,
  };
}
const tick = (ms = 350): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('F-137 підняття рівня за столом', () => {
  it('оголошення, чернетка, що замінюється, і все це переживає перезапуск', () => {
    const { events } = copy();
    const log = new Log(events, 1);
    const call = new LevelCall(log, []);
    expect(call.start(GM, ['alister', 'sandra-vong'])).toBeNull();
    expect(call.start(GM, ['alister']), 'двічі не оголошується').toContain('уже оголошено');
    expect(call.draft({ kind: 'player', id: 'p', character: 'nigra-4' }, 'nigra-4', ALISTER)).toBe('тобі рівень не оголошено');
    call.draft({ kind: 'player', id: 'p', character: 'alister' }, 'alister', { ...ALISTER, hitPoints: 2 });
    call.draft({ kind: 'player', id: 'p', character: 'alister' }, 'alister', ALISTER);
    expect(call.draftOf('alister')?.hitPoints, 'новий вибір замінює старий').toBe(6);
    const again = new LevelCall(log, log.readAll().levels);
    expect(again.open).toBe(true);
    expect(again.draftOf('alister')?.hitPoints).toBe(6);
    expect(again.entries([], () => 'x').map((e) => [e.character, e.status])).toEqual([['alister', 'chosen'], ['sandra-vong', 'thinking']]);
    again.end(GM, 'cancelled');
    expect(new LevelCall(log, log.readAll().levels).open, 'скасоване не воскресає').toBe(false);
  });

  it('за столом: оголосив двом → телефони вибирають → підтвердив вибраного → решта думає → перезапуск → підтвердив усіх', async () => {
    const { exports, events, dir } = copy();
    const options = { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') };
    server = await start(0, options);
    let gm = await connect(server.port, 'gm');
    const alister = await connect(server.port, 'player', 'alister');
    const sandra = await connect(server.port, 'player', 'sandra-vong');
    const nigra = await connect(server.port, 'player', 'nigra-4');

    alister.send({ type: 'level-call', characters: ['alister'] });
    await tick();
    expect(alister.got.some((m) => m.type === 'refused' && m.reason.includes('майстер'))).toBe(true);

    gm.send({ type: 'level-call', characters: ['alister', 'sandra-vong'] });
    await tick();
    expect(alister.last()?.entries, 'телефон бачить лише себе').toEqual([{ character: 'alister', status: 'thinking' }]);
    expect(sandra.last()?.entries.map((e) => e.character)).toEqual(['sandra-vong']);
    expect(nigra.last(), 'кому не оголошено — нічого').toBeNull();
    expect(gm.last()?.entries.map((e) => e.status)).toEqual(['thinking', 'thinking']);

    alister.send({ type: 'level-draft', choice: { ...ALISTER, powers: ['Slow'] } });
    await tick();
    expect(alister.got.some((m) => m.type === 'refused' && m.reason.includes('сили: вибери 2'))).toBe(true);
    gm.send({ type: 'level-draft', choice: ALISTER });
    await tick();
    expect(gm.got.some((m) => m.type === 'refused' && m.reason.includes('надсилає гравець'))).toBe(true);
    alister.send({ type: 'level-draft', choice: ALISTER });
    await tick();
    expect(gm.last()?.entries[0]).toEqual({ character: 'alister', status: 'chosen', text: 'рівень Sentinel 4 → 5: ХП 6 · сили: Force Jump, Slow' });
    expect(readFileSync(join(exports, 'alister.json'), 'utf8'), 'до підтвердження у файлі нічого').toContain('"levels":4');

    gm.send({ type: 'level-confirm' });
    await tick(500);
    expect(gm.last()?.entries.map((e) => e.status)).toEqual(['done', 'thinking']);
    const onPhone = (alister.got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets['alister'];
    expect(onPhone?.classes?.[0]?.levels).toBe(5);
    expect(alister.last()?.entries[0]?.status).toBe('done');

    for (const s of [gm, alister, sandra, nigra]) s.close();
    await server.close();
    server = await start(0, options);
    gm = await connect(server.port, 'gm');
    const sandraAgain = await connect(server.port, 'player', 'sandra-vong');
    expect(gm.last()?.entries.map((e) => e.status), 'після перезапуску стіл там, де був').toEqual(['done', 'thinking']);
    sandraAgain.send({ type: 'level-draft', choice: SANDRA });
    await tick();
    gm.send({ type: 'level-confirm' });
    await tick(500);
    expect(gm.last(), 'усі отримали рівень — оголошення закрите').toBeNull();
    const lines = new Log(events, 1).readAll().raws as RawEvent[];
    expect(lines.map((l) => l.character), 'по рядку на персонажа').toEqual(['alister', 'sandra-vong']);
    expect(readFileSync(join(exports, 'sandra-vong.json'), 'utf8')).toContain('"levels":5');
    gm.close();
    sandraAgain.close();
  }, 40_000);

  it('майстер скасовує — у листи нічого не пишеться', async () => {
    const { exports, events, dir } = copy();
    server = await start(0, { eventsDir: events, charactersDir: exports, repoDir: dir, stateDir: join(root, 'state'), shipsDir: join(import.meta.dirname, 'fixtures', 'ships') });
    const gm = await connect(server.port, 'gm');
    const alister = await connect(server.port, 'player', 'alister');
    gm.send({ type: 'level-call', characters: ['alister'] });
    await tick();
    alister.send({ type: 'level-draft', choice: ALISTER });
    await tick();
    gm.send({ type: 'level-cancel' });
    await tick();
    expect(gm.last()).toBeNull();
    expect(alister.last()).toBeNull();
    expect(readFileSync(join(exports, 'alister.json'), 'utf8')).toContain('"levels":4');
    gm.close();
    alister.close();
  }, 20_000);

  it('екрани: у майстра — оголосити й хто що вибрав; на телефоні — що надіслано', () => {
    const name = (s: string): string => ({ alister: 'Алістер', 'sandra-vong': 'Сандра Вонг' })[s] ?? s;
    const idle = text(renderToStaticMarkup(createElement(LevelCallDesk, {
      party: ['alister', 'sandra-vong'], call: null, name, start: () => undefined, confirm: () => undefined, cancel: () => undefined,
    })));
    expect(idle).toContain('Оголосити рівень усім');
    expect(idle).toContain('Оголосити вибраним (0)');
    const busy = renderToStaticMarkup(createElement(LevelCallDesk, {
      party: ['alister', 'sandra-vong'], name, start: () => undefined, confirm: () => undefined, cancel: () => undefined,
      call: { at: 1, entries: [{ character: 'alister', status: 'chosen', text: 'рівень Sentinel 4 → 5: ХП 6' }, { character: 'sandra-vong', status: 'thinking' }] },
    }));
    expect(text(busy)).toContain('Алістер — вибрав · рівень Sentinel 4 → 5: ХП 6');
    expect(text(busy)).toContain('Сандра Вонг — ще думає');
    expect(busy).toContain('Підтвердити вибраних (1)');
    const phone = text(renderToStaticMarkup(createElement(PhoneLevelUp, {
      who: 'alister', name: 'Алістер', term: (_k: string, en: string) => en, send: () => undefined,
      entry: { character: 'alister', status: 'chosen', text: 'рівень Sentinel 4 → 5: ХП 6' },
    })));
    expect(phone).toContain('Новий рівень!');
    expect(phone).toContain('Надіслано майстрові: рівень Sentinel 4 → 5: ХП 6');
  });
});
