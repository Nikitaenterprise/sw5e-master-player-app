// Test for F-088. Weapons by parts: what is put into a weapon, and what it gives.
//
// The owner's check: Nigra has a crystal in the blaster → on the phone, under the blaster,
// a line "crystal: +1 to hit, +1 Intimidation"; in the GM's hint to the attack the same
// part; Alister's vibrorapier has no parts — nothing shows under it. So: a homebrew part
// gives exactly the effects the owner wrote ("attacks" there means the weapon it is in),
// skills included; a book part counts the one sentence the app can read and says the rest
// is by hand; an unknown part is named; a part for another kind of weapon is marked, not
// refused; the engine counts the effects; no file — nothing changes.
import { describe, it, expect, afterEach } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { FromServer, SheetSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries, computeSummary } from '../apps/server/src/sheets.js';
import { checkRawModifications, loadModifications, partsOf, type RawModifications } from '../apps/server/src/parts.js';
import { start, type Server } from '../apps/server/src/index.js';
import { WeaponsPanel } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const FROZEN = join(import.meta.dirname, 'fixtures');
const EXPORTS = join(FROZEN, 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const CRYSTAL = 'Кристал бластера';
// As the item editor (F-068) writes it: every effect says until when; a part's lasts while it is in.
const homebrew = { [CRYSTAL]: { note: 'гуде й світиться', effects: [{ target: 'attacks', bonus: 1, until: 'manual' }, { target: 'skill:Intimidation', bonus: 1, until: 'manual' }] } };
const nigraParts: RawModifications = { character: 'nigra-4', weapons: { 'Blaster pistol': [CRYSTAL] }, holotable: { format: 'modifications', version: 1 } };
const lightCrystal = compendium.all('enhanced-item').find((d) => d['itemType'] === 'itemModification' && d['subtype'] === 'lightweapon' && /crystal/i.test(d.name))?.name as string;
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

let server: Server | null = null;
afterEach(async () => {
  await server?.close();
  server = null;
});

describe('F-088 зброя по частинах', () => {
  it('хомбрю-кристал у бластері: +1 влучання цією зброєю й +1 Залякування — як написав власник', () => {
    const got = partsOf(nigraParts, compendium, homebrew);
    expect(got.parts).toEqual([{ weapon: 'Blaster pistol', parts: [{ name: CRYSTAL, counted: ['+1 влучання', '+1 Залякування'], byHand: 'гуде й світиться', from: 'homebrew' }] }]);
    expect(got.effects.map((e) => [e.target, e.bonus, e.until, e.source])).toEqual([
      ['attack:Blaster pistol', 1, 'manual', CRYSTAL],
      ['skill:Intimidation', 1, 'manual', CRYSTAL],
    ]);
  });

  it('книжкова комірка рахує бонус влучання, решту — руками; невідома частина названа; чужий вид позначено', () => {
    const cell = partsOf({ character: 'krinzh-dor', weapons: { 'Cryo pistol': ['Cryo Cell (Average)'] }, holotable: { format: 'modifications', version: 1 } }, compendium, {});
    const part = cell.parts[0]?.parts[0];
    expect(part?.counted).toEqual(['+1 влучання']);
    expect(part?.byHand, 'тип шкоди й сейв книга пише прозою — це руками').toContain('+1 bonus to attack and damage rolls');
    expect(cell.effects[0]).toMatchObject({ target: 'attack:Cryo pistol', bonus: 1 });
    const odd = partsOf({ character: 'nigra-4', weapons: { 'Blaster pistol': ['Вигаданий кристал', lightCrystal] }, holotable: { format: 'modifications', version: 1 } }, compendium, {});
    expect(odd.parts[0]?.parts[0]).toMatchObject({ name: 'Вигаданий кристал', unknown: true, counted: [] });
    expect(odd.parts[0]?.parts[1]?.mismatch, 'кристал світлової зброї в бластері — позначено').toContain('«lightweapon», а зброя — «blaster»');
  });

  it('рушій рахує ефекти частини: влучання бластером і Залякування Нигри ростуть на 1, «звідки» називає кристал', () => {
    const before = computeSummaries(root, EXPORTS)['nigra-4'] as SheetSummary;
    const { effects } = partsOf(nigraParts, compendium, homebrew);
    const after = computeSummary(root, EXPORTS, 'nigra-4', effects);
    const i = before.attacks.findIndex((a) => a.name === 'Blaster pistol');
    expect(after.attacks[i]?.toHit).toBe((before.attacks[i]?.toHit ?? 0) + 1);
    expect(after.attacks.find((a) => a.name === 'Vibrodagger')?.toHit, 'інша зброя — без змін').toBe(before.attacks.find((a) => a.name === 'Vibrodagger')?.toHit);
    expect(after.skills.find((s) => s.name === 'Intimidation')?.modifier).toBe((before.skills.find((s) => s.name === 'Intimidation')?.modifier ?? 0) + 1);
    expect(JSON.stringify(after.explain), 'у підказці «звідки число» — кристал').toContain(CRYSTAL);
  });

  it('файл частин перевіряється; зламаний — нічого не вставлено й сказано чому', () => {
    expect(checkRawModifications(nigraParts)).toEqual([]);
    expect(checkRawModifications({ character: 'Нигра', weapons: { x: [1] }, holotable: {} })).toHaveLength(3);
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f088-mod-'));
    writeFileSync(join(dir, 'nigra-4.json'), '{ зламано');
    const broken = loadModifications(dir, 'nigra-4');
    expect(broken.raw).toBeNull();
    expect(broken.problem).toContain('зламаний');
    expect(loadModifications(dir, 'alister'), 'немає файла — немає частин і немає проблем').toEqual({ raw: null, problem: null });
  });

  it('сервер і телефон: під бластером Нигри рядок кристала, в Алістера під вібрарапірою — нічого', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'holotable-f088-'));
    cpSync(join(FROZEN, 'characters'), join(dir, 'characters'), { recursive: true });
    mkdirSync(join(dir, 'characters', 'modifications'), { recursive: true });
    writeFileSync(join(dir, 'characters', 'modifications', 'nigra-4.json'), JSON.stringify(nigraParts));
    mkdirSync(join(dir, 'homebrew'), { recursive: true });
    writeFileSync(join(dir, 'homebrew', 'items.json'), JSON.stringify({ items: homebrew }));
    server = await start(0, {
      eventsDir: join(dir, 'events'), charactersDir: join(dir, 'characters', 'source-exports'), repoDir: dir,
      stateDir: dir, shipsDir: join(FROZEN, 'ships'),
    });
    const { default: WebSocket } = await import('ws');
    const socket = new WebSocket(`ws://127.0.0.1:${server.port}`);
    const got: FromServer[] = [];
    socket.on('message', (data) => got.push(JSON.parse(String(data)) as FromServer));
    await new Promise((r) => socket.on('open', r));
    socket.send(JSON.stringify({ type: 'hello', role: 'player', character: 'nigra-4' }));
    await new Promise((r) => setTimeout(r, 300));
    const sheets = (got.filter((m) => m.type === 'sheets').at(-1) as { sheets: Record<string, SheetSummary> }).sheets;
    expect(sheets['nigra-4']?.weaponParts?.[0]?.parts[0]?.counted).toEqual(['+1 влучання', '+1 Залякування']);
    expect(sheets['alister']?.weaponParts, 'без частин — поля немає').toBeUndefined();
    socket.close();

    const phone = text(renderToStaticMarkup(createElement(WeaponsPanel, { sheet: sheets['nigra-4'] as SheetSummary, counts: 'player' })));
    expect(phone).toContain(`${CRYSTAL} : +1 влучання, +1 Залякування`);
    const alister = renderToStaticMarkup(createElement(WeaponsPanel, { sheet: sheets['alister'] as SheetSummary, counts: 'player' }));
    expect(alister, 'під вібрарапірою нічого зайвого').not.toContain('weapon-parts');
  });
});
