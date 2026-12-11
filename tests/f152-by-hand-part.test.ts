// Test for F-152. A part that works by hand, and Nigra's crystal entered as one.
//
// The owner's check: on Nigra's phone, under the blaster pistol, the crystal's line says
// what to apply by hand — once a fight, a bonus action, the next hit deals 1d8 more energy
// damage; to hit stays what it was (the +1 there is the visor's, already in the sheet). In
// her items the crystal stands with its note and no "use" button. So: an item may have no
// effect at all only when it stays (not consumable) and its note says what to do; such a
// part counts nothing and shows the note; the server refuses to "use" it, in words; the
// phone shows no button for it; the owner's crystal is in the homebrew file and passes.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { checkHomebrewItem, type FromServer, type HomebrewItem, type SheetSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries, computeSummary } from '../apps/server/src/sheets.js';
import { partsOf } from '../apps/server/src/parts.js';
import { homebrewFile } from '../apps/server/src/homebrew.js';
import { start, type Server } from '../apps/server/src/index.js';
import { Effects } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const EXPORTS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const CRYSTAL = 'Фокусирующий Кристал бластера';
const NOTE = 'Бонусна дія, раз за бій: наступний влучний постріл — ще +1к8 енергетичної шкоди';
const crystal = { note: NOTE, consumable: false, effects: [] };
const inBlaster = { character: 'nigra-4', weapons: { 'Blaster pistol': [CRYSTAL] }, holotable: { format: 'modifications' as const, version: 1 } };

let server: Server | null = null;
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await server?.close();
  server = null;
});

describe('F-152 частина, що діє руками; кристал Нигри', () => {
  it('без ефектів можна лише річ, що лишається й каже в примітці, що робити', () => {
    expect(checkHomebrewItem(CRYSTAL, crystal)).toMatchObject({ consumable: false, note: NOTE, effects: [] });
    expect(typeof checkHomebrewItem('x', { note: NOTE, effects: [] }), 'що витрачається — без ефекту не має сенсу').toBe('string');
    expect(typeof checkHomebrewItem('x', { consumable: false, effects: [] }), 'без примітки — незрозуміло, що робити').toBe('string');
    expect(typeof checkHomebrewItem('x', { consumable: false, note: '  ', effects: [] })).toBe('string');
  });

  it('кристал у бластері нічого не рахує, а каже, що робити руками; влучання — як було', () => {
    const got = partsOf(inBlaster, compendium, { [CRYSTAL]: crystal });
    expect(got.parts).toEqual([{ weapon: 'Blaster pistol', parts: [{ name: CRYSTAL, counted: [], byHand: NOTE, from: 'homebrew' }] }]);
    expect(got.effects).toEqual([]);
    const before = computeSummaries(root, EXPORTS)['nigra-4'] as SheetSummary;
    const after = computeSummary(root, EXPORTS, 'nigra-4', got.effects);
    expect(after.attacks.find((a) => a.name === 'Blaster pistol')?.toHit).toBe(before.attacks.find((a) => a.name === 'Blaster pistol')?.toHit);
  });

  it('на телефоні в речах — кристал із приміткою і без кнопки «використати»', () => {
    const item: HomebrewItem = { name: CRYSTAL, quantity: 1, ...crystal };
    const stim: HomebrewItem = { name: 'Стимулятор', quantity: 1, note: '', consumable: true, effects: [{ target: 'ability:Dexterity', bonus: 2, until: 'rounds', rounds: 5 }] };
    const html = renderToStaticMarkup(createElement(Effects, { list: [], items: [item, stim], use: () => undefined, spend: true }));
    expect(html).toContain(NOTE);
    expect(html.match(/використати/g), 'кнопка лише в стимулятора').toHaveLength(1);
  });

  it('сервер: «використати» кристал — відмова словами, а журнал не росте', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f149-'));
    mkdirSync(join(dir, 'homebrew'));
    writeFileSync(homebrewFile(dir), JSON.stringify({ items: { [CRYSTAL]: crystal } }));
    server = await start(0, { eventsDir: join(dir, 'events'), charactersDir: EXPORTS, repoDir: dir, stateDir: dir, sessionNumber: 1 });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    sockets.push(socket);
    const got: FromServer[] = [];
    socket.on('message', (b) => got.push(JSON.parse(b.toString('utf8')) as FromServer));
    await new Promise((r) => socket.on('open', r));
    socket.send(JSON.stringify({ type: 'hello', role: 'player', character: 'nigra-4' }));
    const until = async (check: () => boolean): Promise<void> => {
      const end = Date.now() + 8000;
      while (!check() && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
      expect(check(), 'умова не настала вчасно').toBe(true);
    };
    await until(() => got.some((m) => m.type === 'homebrew'));
    socket.send(JSON.stringify({ type: 'use-item', character: 'nigra-4', item: CRYSTAL, spend: true }));
    await until(() => got.some((m) => m.type === 'refused'));
    expect(got.find((m) => m.type === 'refused')).toMatchObject({ reason: `«${CRYSTAL}» діє руками: ${NOTE}` });
    expect(got.some((m) => m.type === 'event'), 'порожньої події немає').toBe(false);
  });

  it('у файлі власника кристал записаний і проходить перевірку редактора', () => {
    const items = (JSON.parse(readFileSync(homebrewFile(join(root, 'state')), 'utf8')) as { items: Record<string, unknown> }).items;
    expect(checkHomebrewItem(CRYSTAL, items[CRYSTAL])).toMatchObject({ consumable: false, effects: [] });
  });
});
