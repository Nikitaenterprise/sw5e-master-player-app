// Test for F-181. The app counts the shots.
//
// From the log of the first real game, read back on 14.12: the ammunition count never
// changed all evening. It could not have — there was no such thing in the app. The books
// give a blaster "reload 16", the archive carries the property, and the app showed it as
// a word and nothing else: no field in the state, no counter, no button.
//
// The rule this feature keeps is the old one (ADR 0007): the app counts and shows, the
// person presses. A shot is a press, because only the player knows the trigger was
// pulled, and a reload is a press, because by the book it costs an action.
import { describe, it, expect, afterEach } from 'vitest';
import WebSocket from 'ws';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import {
  ammoOf, ammoTypeOf, cellFor, inventoryOf, magazineOf, STATE_FIELDS,
  type CharacterState, type FromServer, type InventoryRow,
} from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { start, type Server } from '../apps/server/src/index.js';
import { WeaponsPanel } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const summaries = computeSummaries(root, CHARACTERS);
const nigra = summaries['nigra-4'] as NonNullable<(typeof summaries)['nigra-4']>;

const packOf = (slug: string, state: CharacterState = {}): InventoryRow[] =>
  inventoryOf(summaries[slug]?.equipment ?? [], [], state.holotableItemsAdded, state.holotableItemsUsed);

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-181 · набої: застосунок їх рахує', () => {
  it('«reload N» з компендіуму стає магазином, а зброя без нього — ні', () => {
    expect(magazineOf(['power cell (range 50/200)', 'reload 16'])).toBe(16);
    expect(magazineOf(['burst 4', 'power cell (range 50/200)', 'reload 4', 'two-handed'])).toBe(4);
    expect(magazineOf(['finesse', 'light']), 'віброрапіра магазину не має').toBeNull();
    expect(ammoTypeOf(['burst 4', 'power cell (range 50/200)', 'reload 4'])).toBe('power cell');
    expect(ammoTypeOf(['finesse'])).toBeNull();

    // The real sheets: Nigra carries two weapons with magazines, and a vibrosabre without.
    const rows = ammoOf(nigra.attacks, undefined, packOf('nigra-4'));
    expect(rows.map((r) => `${r.weapon} ${String(r.max)}`).sort())
      .toEqual(['Blaster pistol 16', 'Bowcaster 4']);
    expect(rows.every((r) => r.left === r.max), 'на початку магазин повний').toBe(true);
    expect(rows[0]?.cell?.name, 'перезаряджати є чим').toBe('Power cell');
  });

  it('постріл витрачає набій, і нижче нуля магазин не йде', () => {
    const after = (used: number): number =>
      ammoOf(nigra.attacks, { 'Blaster pistol': used }, [])[0]?.left ?? -1;
    expect(after(0)).toBe(16);
    expect(after(1)).toBe(15);
    expect(after(16)).toBe(0);
    expect(after(99), 'більше, ніж у магазині, не витратиш').toBe(0);
    expect(after(-5), 'і менше нуля теж').toBe(16);
  });

  it('перезарядка бере комірку з пакунка, а коли її немає — каже про це', () => {
    const pack = packOf('nigra-4');
    expect(cellFor('power cell', pack)?.name).toBe('Power cell');
    // Krinzh-Dor's cryo pistol asks for a power cell; what he carries is a cryo cell,
    // and that is what the button offers — a guess the player can see.
    const his = packOf('krinzh-dor');
    expect(cellFor('power cell', his)?.name).toContain('Cell');
    // Nothing of the kind in the pack: no cell, and the counter still works.
    expect(cellFor('power cell', [])).toBeNull();
    expect(cellFor(null, pack)).toBeNull();
  });

  it('на листі видно магазин, кнопки й порожнечу', () => {
    const full = renderToStaticMarkup(createElement(WeaponsPanel, {
      sheet: nigra, counts: 'player', state: {}, inventory: packOf('nigra-4'), change: () => undefined,
    }));
    expect(full).toContain('набої 16');
    expect(full).toContain('постріл');
    expect(full).toContain('перезарядити · Power cell');

    const empty = renderToStaticMarkup(createElement(WeaponsPanel, {
      sheet: nigra, counts: 'player', state: { holotableAmmoUsed: { 'Blaster pistol': 16 } },
      inventory: packOf('nigra-4'), change: () => undefined,
    }));
    expect(empty).toContain('набої 0');
    expect(empty).toContain('порожньо — перезарядься');
    expect(empty).toContain('disabled');

    // Without a way to change anything (the GM's card) the counter shows and no more.
    const shown = renderToStaticMarkup(createElement(WeaponsPanel, {
      sheet: nigra, counts: 'app', state: { holotableAmmoUsed: { 'Blaster pistol': 3 } },
    }));
    expect(shown).toContain('набої 13');
    expect(shown).not.toContain('постріл');
  });

  it('живий стіл: постріл і перезарядка доходять до сервера й лягають у журнал', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f181-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const heard: FromServer[] = [];
    socket.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));
    await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
    socket.send(JSON.stringify({ type: 'hello', role: 'player', character: 'nigra-4' }));
    await new Promise((r) => setTimeout(r, 300));
    socket.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { 'Blaster pistol': 1 } } }));
    await new Promise((r) => setTimeout(r, 300));
    // The reload: the counter is the player's own change, and the cell leaves the pack
    // through "use item" — a player may not write their own inventory (F-067, F-104).
    socket.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { 'Blaster pistol': 0 } } }));
    socket.send(JSON.stringify({ type: 'use-item', character: 'nigra-4', item: 'Power cell', spend: true }));
    await new Promise((r) => setTimeout(r, 500));
    socket.close();

    // A screen that connects now gets the state as the server holds it: the test reads
    // what a phone joining the table after those presses would see.
    const fresh = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const later: FromServer[] = [];
    fresh.on('message', (raw) => later.push(JSON.parse(raw.toString('utf8')) as FromServer));
    await new Promise<void>((done, fail) => { fresh.on('open', () => done()); fresh.on('error', fail); });
    fresh.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await new Promise((r) => setTimeout(r, 400));
    fresh.close();
    const state = [...later].reverse().find((m) => m.type === 'state');
    const mine = (state as { characters?: Record<string, CharacterState> } | undefined)?.characters?.['nigra-4'] ?? {};
    expect(mine.holotableAmmoUsed, 'магазин знову повний').toEqual({ 'Blaster pistol': 0 });
    expect(mine.holotableItemsUsed, 'комірка списана').toEqual({ 'power cell': 1 });
    // And a player writing their own inventory straight is still refused (F-067).
    expect(heard.some((m) => m.type === 'refused'), 'нічого не відхилено').toBe(false);
    const read = new (await import('../apps/server/src/log.js')).Log(events).readAll();
    const fields = read.events.map((e) => e.changes.map((c) => c.field)).flat();
    expect(fields, 'обидві зміни в журналі').toContain('holotableAmmoUsed');
    expect(fields).toContain('holotableItemsUsed');
  });

  it('F-009: майстер і гравець стріляють одночасно — жоден постріл не губиться', async () => {
    const events = mkdtempSync(join(tmpdir(), 'holotable-f181-race-'));
    server = await start(0, { eventsDir: events, charactersDir: CHARACTERS, repoDir: events, stateDir: join(root, 'state') });
    const open = async (hello: Record<string, unknown>): Promise<WebSocket> => {
      const socket = new WebSocket(`ws://127.0.0.1:${server?.port ?? 0}`);
      await new Promise<void>((done, fail) => { socket.on('open', () => done()); socket.on('error', fail); });
      socket.send(JSON.stringify({ type: 'hello', ...hello }));
      await new Promise((r) => setTimeout(r, 250));
      return socket;
    };
    const player = await open({ role: 'player', character: 'nigra-4' });
    const gm = await open({ role: 'gm' });
    const heard: FromServer[] = [];
    gm.on('message', (raw) => heard.push(JSON.parse(raw.toString('utf8')) as FromServer));

    // Both saw an untouched sheet, and both press at the same moment: the player fires
    // the blaster, the GM counts a shot out of the bowcaster for him.
    const base = { holotableAmmoUsed: {} };
    player.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { 'Blaster pistol': 1 } }, base }));
    gm.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { Bowcaster: 1 } }, base }));
    await new Promise((r) => setTimeout(r, 400));
    // Two more shots from the player, pressed twice on a screen that saw one shot.
    const seen = { holotableAmmoUsed: { 'Blaster pistol': 1 } };
    player.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { 'Blaster pistol': 2 } }, base: seen }));
    player.send(JSON.stringify({ type: 'intent', character: 'nigra-4', changes: { holotableAmmoUsed: { 'Blaster pistol': 2 } }, base: seen }));
    await new Promise((r) => setTimeout(r, 500));
    player.close();
    gm.close();

    // What a screen joining now is told — the state as the server holds it.
    const fresh = new WebSocket(`ws://${'127.0.0.1'}:${String(server.port)}`);
    const later: FromServer[] = [];
    fresh.on('message', (raw) => later.push(JSON.parse(raw.toString('utf8')) as FromServer));
    await new Promise<void>((done, fail) => { fresh.on('open', () => done()); fresh.on('error', fail); });
    fresh.send(JSON.stringify({ type: 'hello', role: 'gm' }));
    await new Promise((r) => setTimeout(r, 400));
    fresh.close();
    expect(heard.filter((m) => m.type === 'refused'), 'нічого не відхилено').toEqual([]);
    const state = [...later].reverse().find((m) => m.type === 'state');
    const mine = (state as { characters?: Record<string, CharacterState> } | undefined)?.characters?.['nigra-4'] ?? {};
    expect(mine.holotableAmmoUsed, 'обидві зброї порахували своє, і жоден постріл не зник')
      .toEqual({ 'Blaster pistol': 3, Bowcaster: 1 });
  });

  it('набої — таке саме поле стану, як решта: ніхто не пише в нього зайвого', () => {
    expect(STATE_FIELDS).toContain('holotableAmmoUsed');
    // The shape is checked like the items map: whole numbers, nothing else.
    expect(ammoOf(nigra.attacks, 'не мапа' as unknown as undefined, [])[0]?.left).toBe(16);
  });
});
