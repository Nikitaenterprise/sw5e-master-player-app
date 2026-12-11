// Test for F-159. The GM gives and takes credits; the player sees how many there are.
//
// Credits lived only in the sw5e.com export and on paper. Now the balance is the sheet's
// own credits, plus what the GM gave, minus what he took — two counters in the log, each
// only going up, so two changes at once both land (F-045) and the sheet is never touched.
// Nobody takes credits a character does not have, and a player gives himself none.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { creditsOf, parseIntent, type FromServer, type GameEvent } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { InventoryDesk, PhoneScreen } from '../apps/web/src/App.js';
import { GiveItem } from '../apps/web/src/GiveItem.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const sandra = summaries['sandra-vong'] as NonNullable<(typeof summaries)[string]>;

let server: Server | null = null;
const cleanup: Array<() => void> = [];
afterEach(async () => {
  for (const c of cleanup.splice(0)) c();
  await server?.close();
  server = null;
});

const until = async (check: () => boolean, ms = 8000): Promise<void> => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
  expect(check(), 'умова не настала вчасно').toBe(true);
};

async function screen(port: number, hello: object) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}`);
  const got: FromServer[] = [];
  socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
  await new Promise((r) => socket.on('open', r));
  socket.send(JSON.stringify({ type: 'hello', ...hello }));
  await until(() => got.some((m) => m.type === 'state'));
  cleanup.push(() => socket.terminate());
  return {
    send: (m: object) => socket.send(JSON.stringify(m)),
    events: (): GameEvent[] => got.flatMap((m) => (m.type === 'event' ? [m.event] : [])),
    refusals: (): string[] => got.flatMap((m) => (m.type === 'refused' ? [m.reason] : [])),
  };
}

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-159 · кредити', () => {
  it('скільки кредитів: з листа + видане − забране; поля — цілі невідʼємні', () => {
    expect(sandra.credits, 'лист Сандри зі sw5e.com').toBe(5803);
    expect(creditsOf(sandra.credits, {})).toBe(5803);
    expect(creditsOf(sandra.credits, { holotableCreditsGiven: 200, holotableCreditsTaken: 3 })).toBe(6000);
    expect(parseIntent({ type: 'intent', character: 'x', changes: { holotableCreditsGiven: -5 } })).toBeTypeOf('string');
    expect(parseIntent({ type: 'intent', character: 'x', changes: { holotableCreditsTaken: 1.5 } })).toBeTypeOf('string');
  });

  it('живий стіл: майстер дає й забирає, гравець — ні; більше, ніж є, не забрати; перезапуск памʼятає', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f159-'));
    const options: Options = { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
    server = await start(0, options);
    const master = await screen(server.port, { role: 'gm' });
    const phone = await screen(server.port, { role: 'player', character: 'sandra-vong' });

    master.send({ type: 'intent', character: 'sandra-vong', changes: { holotableCreditsGiven: 200 }, note: 'майстер дав: 200 кредитів' });
    await until(() => master.events().length === 1);
    master.send({ type: 'intent', character: 'sandra-vong', changes: { holotableCreditsTaken: 3 } });
    await until(() => master.events().length === 2);
    expect(creditsOf(sandra.credits, server.state.one('sandra-vong') ?? {})).toBe(6000);

    master.send({ type: 'intent', character: 'sandra-vong', changes: { holotableCreditsTaken: 10_000 } });
    await until(() => master.refusals().length === 1);
    expect(master.refusals()[0]).toBe('стільки кредитів немає: у персонажа 6000');

    phone.send({ type: 'intent', character: 'sandra-vong', changes: { holotableCreditsGiven: 1_000_000 } });
    await until(() => phone.refusals().length === 1);
    expect(phone.refusals()[0]).toBe('кредити видає й забирає майстер');

    await server.close();
    server = await start(0, options);
    expect(server.state.one('sandra-vong'), 'після перезапуску').toMatchObject({ holotableCreditsGiven: 200, holotableCreditsTaken: 3 });
  });

  it('майстер дає, а інший майстрів екран у ту саму мить забирає — обидві зміни на місці (F-009)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f159-race-'));
    const options: Options = { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
    server = await start(0, options);
    const master = await screen(server.port, { role: 'gm' });
    master.send({ type: 'intent', character: 'sandra-vong', id: 'a', base: {}, changes: { holotableCreditsGiven: 50 } });
    master.send({ type: 'intent', character: 'sandra-vong', id: 'b', base: {}, changes: { holotableCreditsTaken: 20 } });
    await until(() => master.events().length === 2);
    expect(creditsOf(sandra.credits, server.state.one('sandra-vong') ?? {})).toBe(5833);
  });

  it('екрани: у вікні майстра — кредити, «видати», «забрати»; у «Речах» майстра й на телефоні — скільки є', () => {
    const window = text(renderToStaticMarkup(createElement(GiveItem, {
      party: [{ slug: 'sandra-vong', name: 'Сандра Вонг' }], fixed: 'sandra-vong', homebrew: {}, initialBooks: [],
      inventoryOf: () => [], give: () => undefined, take: () => undefined,
      credits: { of: () => 5803, change: () => undefined }, close: () => undefined,
    })));
    expect(window).toMatch(/Кредити: 5803 Сума .*видати.*забрати/);
    const desk = text(renderToStaticMarkup(createElement(InventoryDesk, {
      party: ['sandra-vong'], sheets: { 'sandra-vong': sandra }, characters: { 'sandra-vong': { holotableCreditsGiven: 200 } },
      homebrew: {}, change: () => undefined,
    })));
    expect(desk).toContain('Кредити: 6003');
    const snapshot: Snapshot = { ...EMPTY, characters: { 'sandra-vong': { holotableCreditsTaken: 3 } }, sheets: { 'sandra-vong': sandra } };
    const phone = text(renderToStaticMarkup(createElement(PhoneScreen, { character: 'sandra-vong', snapshot, controls: { current: null }, initialView: 'items' } as Parameters<typeof PhoneScreen>[0])));
    expect(phone).toContain('Кредити: 5800');
  });
});
