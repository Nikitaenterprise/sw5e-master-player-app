// Test for F-176. A thing is worn, or used, or simply carried — and the app no longer
// offers "use" for a backpack.
//
// The owner's note, in his words: some things, like clothes (the Sith uniform), cannot be
// used — only worn. What does using a backpack or a datapad even mean? If armour is not
// worn it adds no armour class. Things can be thrown away.
//
// Reading the screen found two of the four already done and two real:
//  - Real: every thing not equipped got a "use" button — a backpack, a datapad, a
//    canteen, a deck of cards; there was no way to put armour ON at all; and anything
//    worn was labelled "in hands", which for a uniform or a suit is simply false.
//  - Already right: the engine never counted armour class for armour that is not worn
//    (checked again here, so it stays that way), and dropping things is F-160.
//
// What is worn is now the table's to change, so it lives in the log like everything else
// (ADR 0002, ADR 0003): the character's file is never written to, and the armour class is
// computed from the file plus what the evening changed.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  inventoryOf, itemKey, setWorn, wornNow, wornWhere, STATE_FIELDS,
  type CharacterState, type EquipmentRow, type FromServer, type InventoryRow, type SheetSummary,
} from '../packages/protocol/src/index.js';
import { computeSummaries, computeSummary, applyWorn } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { ItemAction, PhoneScreen } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const nigra = summaries['nigra-4'] as SheetSummary;

const thing = (name: string): EquipmentRow => {
  const found = nigra.equipment.find((e) => e.name === name);
  if (found === undefined) throw new Error(`у Нигри немає речі ${name}`);
  return found;
};

const rowOf = (name: string): InventoryRow => {
  const found = inventoryOf(nigra.equipment, [], undefined, undefined).find((r) => r.key === itemKey(name));
  if (found === undefined) throw new Error(`у інвентарі немає ${name}`);
  return found;
};

const action = (name: string, state: CharacterState = {}): string =>
  renderToStaticMarkup(createElement(ItemAction, {
    row: rowOf(name), state, wear: () => undefined, use: () => undefined,
  }));

const textOf = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-176 · речі: вдягнути й зняти, а не «використати»', () => {
  it('книга каже, що з річчю робити: броню вдягають, рюкзак — ні', () => {
    expect(thing('Combat suit').kind, 'бойовий костюм вдягають').toBe('wear');
    expect(thing('Combat suit').slot, 'і він на тілі').toBe('body');
    expect(thing('Ситська уніформа').kind, 'ситська уніформа — теж одяг').toBe('wear');
    expect(thing('Bowcaster').kind, 'зброю беруть у руки').toBe('hold');
    for (const carried of ['Backpack', 'Datacard', 'Canteen', 'Chronometer', 'Pazaak deck']) {
      expect(thing(carried).kind, `${carried}: з ним нічого не робиться`).toBe('none');
    }
    // A thing neither the book nor the sheet has a word for keeps its old button (F-104).
    expect(thing('Стимулятор').kind, 'вписане руками лишається як було').toBeUndefined();
  });

  it('у броні кнопка вдягання, у рюкзака — жодної, у вписаного руками — стара', () => {
    expect(textOf(action('Combat suit')), 'броню вдягають').toContain('вдягнути');
    expect(textOf(action('Combat suit')), 'і не «використовують»').not.toContain('використати');
    expect(action('Backpack'), 'у рюкзака кнопок немає').toBe('');
    expect(action('Datacard'), 'у датакарти теж').toBe('');
    expect(textOf(action('Стимулятор')), 'вписане руками — як було').toContain('використати');
  });

  it('вдягнуте підписано по місцю, а не «в руках» для всього', () => {
    const uniform = action('Ситська уніформа');
    expect(textOf(uniform), 'уніформа на тілі').toContain('на тілі');
    expect(textOf(uniform), 'а не в руках').not.toContain('в руках');
    expect(textOf(uniform), 'і її можна зняти').toContain('зняти');
    // A weapon really is in hands, and says so — with the word the table uses.
    expect(textOf(action('Bowcaster')), 'боукастер у руках').toContain('в руках');
    expect(textOf(action('Bowcaster')), 'його прибирають, а не знімають').toContain('прибрати');
    expect(wornWhere('right-hand'), 'коли слот відомий — звідти й підпис').toBe('у правій руці');
  });

  it('вдягання — рядок журналу, а не правка файла персонажа', () => {
    expect(STATE_FIELDS, 'поле вдягнутого є серед полів журналу').toContain('holotableWorn');
    const suit = rowOf('Combat suit');
    expect(wornNow(suit, {}), 'у файлі костюм не вдягнений').toBe(false);
    const on = setWorn(suit, {}, true);
    expect(on.changes.holotableWorn).toEqual({ [itemKey('Combat suit')]: 1 });
    expect(on.base.holotableWorn, 'базис — те, що було на екрані').toEqual({});
    expect(on.note, 'у рядку журналу назва й місце').toContain('Combat suit');
    expect(on.note).toContain('вдягнуто');
    expect(wornNow(suit, on.changes), 'після зміни — вдягнений').toBe(true);
    // Taking off something the sheet itself calls worn.
    const off = setWorn(rowOf('Ситська уніформа'), {}, false);
    expect(off.note).toContain('знято');
    expect(wornNow(rowOf('Ситська уніформа'), off.changes)).toBe(false);
    // The file on disk is untouched: the state is a layer over it (ADR 0003).
    const file = JSON.parse(readFileSync(join(CHARACTERS, 'nigra-4.json'), 'utf8')) as Record<string, unknown>;
    const suitInFile = (file['equipment'] as { name: string; equipped?: boolean }[]).find((e) => e.name === 'Combat suit');
    expect(suitInFile?.equipped, 'у файлі як було').not.toBe(true);
  });

  it('КБ іде за вдяганням — рушій рахує лише вдягнене', () => {
    const bare = nigra.armorClass;
    const suited = computeSummary(root, CHARACTERS, 'nigra-4', [], () => undefined, { [itemKey('Combat suit')]: 1 });
    expect(suited.armorClass, 'у костюмі КБ більший').toBeGreaterThan(bare);
    // And the reverse: taking the worn uniform off changes nothing, because the uniform
    // declares no armour class of its own (docs/ПАСТКИ-ДАНИХ.md, trap 10) — the app must not
    // invent one.
    const noUniform = computeSummary(root, CHARACTERS, 'nigra-4', [], () => undefined, { [itemKey('Ситська уніформа')]: 0 });
    expect(noUniform.armorClass, 'без уніформи — те саме число').toBe(bare);
    // The override is a layer over the export, not a change to it.
    const file = JSON.parse(readFileSync(join(CHARACTERS, 'nigra-4.json'), 'utf8')) as Parameters<typeof applyWorn>[0];
    const changed = applyWorn(file, { [itemKey('Combat suit')]: 1 });
    expect(changed.equipment?.find((e) => e.name === 'Combat suit')?.equipped, 'у копії вдягнено').toBe(true);
    expect((file.equipment ?? []).find((e) => e.name === 'Combat suit')?.equipped, 'в оригіналі — ні').not.toBe(true);
  });

  it('на вкладці «Речі» видно, що з чим робити', () => {
    const snapshot: Snapshot = {
      ...EMPTY, characters: { 'nigra-4': {} }, sheets: { 'nigra-4': nigra },
    };
    const html = textOf(renderToStaticMarkup(createElement(PhoneScreen, {
      character: 'nigra-4', snapshot, controls: { current: null }, initialView: 'items',
    } as Parameters<typeof PhoneScreen>[0])));
    expect(html, 'костюм вдягається').toMatch(/Combat suit ×1 вдягнути/);
    expect(html, 'уніформа на тілі зі зняттям').toMatch(/Ситська уніформа ×1 на тілі зняти/);
    expect(html, 'у рюкзака — тільки «викинути»').toMatch(/Backpack ×1 викинути/);
  });

  it('живий стіл: гравець знімає костюм — КБ на екранах міняється сам', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f176-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const heard: FromServer[] = [];
    socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
    await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
    socket.send(JSON.stringify({ type: 'hello', role: 'player', character: 'nigra-4' }));
    await new Promise((r) => setTimeout(r, 300));
    const before = (heard.find((m) => m.type === 'sheets') as { sheets?: Record<string, SheetSummary> } | undefined)?.sheets?.['nigra-4'];
    expect(before?.armorClass, 'лист прийшов').toBeGreaterThan(0);
    socket.send(JSON.stringify({
      type: 'intent', character: 'nigra-4',
      changes: { holotableWorn: { [itemKey('Combat suit')]: 1 } },
      note: 'Combat suit: вдягнуто · тіло (броня чи одяг)',
    }));
    await new Promise((r) => setTimeout(r, 500));
    const after = [...heard].reverse().find((m) => m.type === 'sheets') as { sheets?: Record<string, SheetSummary> } | undefined;
    expect(after?.sheets?.['nigra-4']?.armorClass, 'КБ виріс одразу на екрані')
      .toBeGreaterThan(before?.armorClass ?? 0);
    expect(heard.some((m) => m.type === 'refused'), 'нічого не відхилено').toBe(false);
    socket.close();
    const read = new (await import('../apps/server/src/log.js')).Log(events).readAll();
    const fields = read.events.flatMap((e) => e.changes.map((c) => c.field));
    expect(fields, 'вдягання лягло в журнал').toContain('holotableWorn');
  });
});
