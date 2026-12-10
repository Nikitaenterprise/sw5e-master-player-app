// Test for F-148. Where a thing is worn or held.
//
// sw5e.com knows one word for all of it: "equipped". Two blasters, a visor and a
// comlink are the same word to it. A slot is ours — the item says which one it takes,
// the sheet shows what is taken, and two things in one slot are said out loud instead
// of being sorted out behind the table's back.
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { checkHomebrewItem, itemKey, SLOTS, slotName, type HomebrewDef } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries, slotsOf } from '../apps/server/src/sheets.js';
import { loadHomebrew, homebrewDefs, saveHomebrewItem } from '../apps/server/src/homebrew.js';
import { ItemsEditor } from '../apps/web/src/ItemsEditor.js';
import type { RawCharacter } from '../packages/schema/src/rawCharacter.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });

const cleanup: (() => void)[] = [];
afterEach(() => { for (const close of cleanup.splice(0)) close(); });

const scratch = (): string => mkdtempSync(join(tmpdir(), 'holotable-f148-'));

const raw = (name: string): RawCharacter =>
  JSON.parse(readFileSync(join(CHARACTERS, `${name}.json`), 'utf8')) as RawCharacter;

describe('F-148 слоти спорядження', () => {
  it('слот у предмета перевіряється, як і все інше у файлі', () => {
    const base = { note: 'візор', effects: [], slot: 'head' };
    const checked = checkHomebrewItem('Візор', base);
    expect(typeof checked, 'предмет без ефектів, але зі слотом — дозволений').not.toBe('string');
    expect((checked as HomebrewDef).slot).toBe('head');
    expect(checkHomebrewItem('Візор', { note: '', effects: [] }), 'ні ефекту, ні слота — ні')
      .toBe('у предмета немає ні ефекту, ні слота, ні кидка');
    expect(String(checkHomebrewItem('Візор', { effects: [], slot: 'ніс' }))).toContain('slot');
    // Both hands and both forearms are apart: that is the whole point of the feature.
    expect(SLOTS.map((slot) => slot.key)).toEqual([
      'right-hand', 'left-hand', 'body', 'head', 'right-arm', 'left-arm', 'belt', 'back',
    ]);
    expect(slotName('left-arm')).toBe('ліве передпліччя');
    expect(slotName('невідомий')).toBe('невідомий');
  });

  it('слот живе у файлі предметів і повертається звідти цілим', () => {
    const dir = scratch();
    expect(saveHomebrewItem(dir, 'Візор Нігри', { note: 'бачить у темряві', consumable: false, effects: [], slot: 'head' })).toBeNull();
    const loaded = loadHomebrew(dir);
    expect(loaded.problems).toEqual([]);
    expect(homebrewDefs(loaded)['Візор Нігри']?.slot).toBe('head');
    // Saved again without a slot, the field goes away rather than lingering.
    saveHomebrewItem(dir, 'Візор Нігри', { note: 'бачить у темряві', consumable: false, effects: [{ target: 'skill:Perception', bonus: 1, until: 'manual' }] });
    expect(homebrewDefs(loadHomebrew(dir))['Візор Нігри']?.slot).toBeUndefined();
  });

  it('лист показує, що в якому слоті, і каже про зайнятий двічі', () => {
    const sandra = raw('sandra-vong');
    const worn = sandra.customEquipment?.filter((item) => item.equipped === true).map((item) => item.name) ?? [];
    expect(worn.length, 'у Сандри щось вдягнене').toBeGreaterThan(0);

    const none = slotsOf(sandra, compendium, () => undefined);
    expect(none.every((row) => row.slot === 'body'), 'без оголошених слотів — лише броня на тілі').toBe(true);

    const bothHands = slotsOf(sandra, compendium, (name) => (name === 'Vibrostaff' ? 'right-hand' : undefined));
    expect(bothHands.find((row) => row.slot === 'right-hand')?.items).toEqual(['Vibrostaff']);
    expect(bothHands.every((row) => !row.conflict)).toBe(true);

    const clash = slotsOf(sandra, compendium, () => 'right-hand');
    const hand = clash.find((row) => row.slot === 'right-hand');
    expect(hand?.items.length, 'усе в одну руку').toBeGreaterThan(1);
    expect(hand?.conflict, 'і це видно, а не вирішено за гравця').toBe(true);
    expect(hand?.uk).toBe('права рука');
  });

  it('невдягнене нічого не займає', () => {
    const sandra = raw('sandra-vong');
    const off: RawCharacter = {
      ...sandra,
      equipment: (sandra.equipment ?? []).map((item) => ({ ...item, equipped: false })),
      customEquipment: (sandra.customEquipment ?? []).map((item) => ({ ...item, equipped: false })),
    };
    expect(slotsOf(off, compendium, () => 'right-hand')).toEqual([]);
  });

  it('сервер роздає слоти в листі, прочитавши їх із файлу предметів', () => {
    const dir = scratch();
    expect(saveHomebrewItem(dir, 'Vibrostaff', { note: 'в руці', consumable: false, effects: [], slot: 'right-hand' })).toBeNull();
    const catalogue = loadHomebrew(dir);
    expect(catalogue.problems).toEqual([]);
    // The same lookup the server builds: the item's name, trimmed and lower-cased.
    const slots = new Map([...catalogue.items.values()]
      .filter((item) => item.slot !== undefined)
      .map((item) => [itemKey(item.name), item.slot as string]));
    const sheets = computeSummaries(root, CHARACTERS, () => [], (name) => slots.get(itemKey(name)));
    const sandra = sheets['sandra-vong'];
    expect(sandra?.slots.find((row) => row.slot === 'right-hand')?.items).toEqual(['Vibrostaff']);
    const plain = computeSummaries(root, CHARACTERS);
    expect(plain['sandra-vong']?.slots.some((row) => row.slot === 'right-hand'), 'без каталогу — нічого в руці').toBe(false);
  });

  it('у редакторі предметів слот обирається списком', () => {
    const html = renderToStaticMarkup(createElement(ItemsEditor, {
      items: { 'Візор': { note: '', consumable: false, effects: [], slot: 'head' } },
      candidates: [],
      problems: [],
      save: () => undefined,
    }));
    expect(html).toContain('Слот');
    for (const slot of SLOTS) expect(html, slot.key).toContain(slot.uk);
    expect(html).toContain('не вдягається нікуди');
  });
});
