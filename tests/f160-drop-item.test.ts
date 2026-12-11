// Test for F-160. A player throws his own things away; giving stays the GM's.
//
// Owner's note of 11.12.2026: players cannot give themselves things, but can remove them.
// Throwing away is counted like a used-up thing — one line in the log, nothing put on —
// and only the owner (or the GM) does it. The button asks twice, so a slip of the finger
// does not cost the character a medpac.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { parseDropItem, type FromServer, type GameEvent } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Options, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { DROP_ASK_MS, Effects, Feed, PhoneScreen } from '../apps/web/src/App.js';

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

describe('F-160 · гравець викидає свою річ', () => {
  it('повідомлення: персонаж, річ, скільки — від одного', () => {
    expect(parseDropItem({ type: 'drop-item', character: 'sandra-vong', item: 'Medpac' })).toEqual({ type: 'drop-item', character: 'sandra-vong', item: 'Medpac', count: 1 });
    expect(parseDropItem({ type: 'drop-item', character: 'sandra-vong', item: 'Medpac', count: 0 })).toBe('скільки викинути — ціле число від 1');
    expect(parseDropItem({ type: 'drop-item', character: 'sandra-vong', item: '' })).toBe('не вказано речі');
  });

  it('живий стіл: Сандра викидає своє — одна подія; чуже, неіснуюче й зайве — відмова; майстер теж може', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f160-'));
    const options: Options = { eventsDir: dir, charactersDir: CHARACTERS, repoDir: dir, stateDir: dir, sessionNumber: 1 };
    server = await start(0, options);
    const master = await screen(server.port, { role: 'gm' });
    const sandraPhone = await screen(server.port, { role: 'player', character: 'sandra-vong' });
    const nigraPhone = await screen(server.port, { role: 'player', character: 'nigra-4' });

    expect(sandra.equipment.find((e) => e.name === 'Datacard')?.quantity, 'у листі Сандри три датакарти').toBe(3);
    sandraPhone.send({ type: 'drop-item', character: 'sandra-vong', item: 'Datacard' });
    await until(() => master.events().length === 1);
    expect(master.events()[0]?.note).toBe('викинуто «Datacard» ×1');
    expect(server.state.one('sandra-vong')?.holotableItemsUsed).toEqual({ datacard: 1 });
    // The GM's feed says it was thrown away, not just that a count went up.
    const feed = renderToStaticMarkup(createElement(Feed, { events: master.events(), undo: () => undefined })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(feed).toContain('· викинуто «Datacard» ×1');

    nigraPhone.send({ type: 'drop-item', character: 'sandra-vong', item: 'Datacard' });
    sandraPhone.send({ type: 'drop-item', character: 'sandra-vong', item: 'Фамільна корона' });
    sandraPhone.send({ type: 'drop-item', character: 'sandra-vong', item: 'Datacard', count: 5 });
    await until(() => nigraPhone.refusals().length === 1 && sandraPhone.refusals().length === 2);
    expect(nigraPhone.refusals()).toEqual(['викинути річ може лише її власник або майстер']);
    expect(sandraPhone.refusals()).toEqual(['«Фамільна корона» немає', 'стільки «Datacard» немає: є 2']);

    // Giving is still the GM's alone (F-104), throwing away is not.
    sandraPhone.send({ type: 'intent', character: 'sandra-vong', changes: { holotableItemsAdded: { Datacard: 5 } } });
    await until(() => sandraPhone.refusals().length === 3);
    expect(sandraPhone.refusals()[2]).toBe('речі додає майстер');

    master.send({ type: 'drop-item', character: 'sandra-vong', item: 'Datacard', count: 2 });
    await until(() => master.events().length === 2);
    expect(server.state.one('sandra-vong')?.holotableItemsUsed).toEqual({ datacard: 3 });

    await server.close();
    server = await start(0, options);
    expect(server.state.one('sandra-vong')?.holotableItemsUsed, 'після перезапуску').toEqual({ datacard: 3 });
  });

  it('телефон: біля кожної речі — «викинути»', () => {
    const snapshot: Snapshot = { ...EMPTY, characters: { 'sandra-vong': {} }, sheets: { 'sandra-vong': sandra } };
    const html = renderToStaticMarkup(createElement(PhoneScreen, { character: 'sandra-vong', snapshot, controls: { current: null }, initialView: 'items' } as Parameters<typeof PhoneScreen>[0]));
    expect(html).toContain('aria-label="Викинути Datacard"');
    expect(html.match(/>викинути</g)?.length, 'по кнопці на кожну річ').toBe(sandra.equipment.length);
  });

  it('викинута річ, що не витрачається (браслет, частина зброї), зникає, а не стає «витраченою»', () => {
    const bracelet = { name: 'Bracelet', quantity: 1, note: '+3 КБ', consumable: false, effects: [{ target: 'ac', bonus: 3, until: 'manual' as const }] };
    const kept = renderToStaticMarkup(createElement(Effects, { list: [], items: [bracelet], use: () => undefined, drop: () => undefined }));
    expect(kept).toContain('Bracelet');
    expect(kept).toContain('aria-label="Викинути Bracelet"');
    const thrown = renderToStaticMarkup(createElement(Effects, { list: [], items: [bracelet], used: { bracelet: 1 }, use: () => undefined, drop: () => undefined }));
    expect(thrown).not.toContain('Bracelet');
    expect(thrown).not.toContain('Витрачено');
    expect(DROP_ASK_MS, '«точно?» саме скидається за кілька секунд — телефон не знімає фокус').toBeLessThanOrEqual(5000);
  });
});
