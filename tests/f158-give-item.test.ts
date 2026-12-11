// Test for F-158. The GM gives a thing to a character, or takes it back, from one window.
//
// The GM looked for an item in the catalogue and found no way to hand it over; the
// things tab took only a typed name. Now one window serves three places — a row of the
// catalogue, the "+" on a card, the tab — and finds a thing by its book name, its glossary
// word or a homebrew name, or takes any new name as a plain thing. Taking back is there
// too. What is given travels the road F-104 built: a line in the log, nothing in the sheet.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { showTerm, inventoryOf, type CatalogRow, type HomebrewDef } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { catalogRows } from '../apps/server/src/catalog.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { findThings, GiveItem } from '../apps/web/src/GiveItem.js';
import { Catalog } from '../apps/web/src/Catalog.js';
import { Card, PhoneScreen } from '../apps/web/src/App.js';
import { EMPTY, type Snapshot } from '../apps/web/src/connection.js';
import { TermContext } from '../apps/web/src/terms.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const books: CatalogRow[] = catalogRows(compendium, 'items');
const { terms } = loadGlossary(join(root, 'state'));
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const sandra = sheets['sandra-vong'] as NonNullable<(typeof sheets)[string]>;
const shown = (english: string): string => {
  const asItem = showTerm(terms, 'both', 'item', english);
  return asItem === english ? showTerm(terms, 'both', 'weapon', english) : asItem;
};
const homebrew: Record<string, HomebrewDef> = {
  'Стимулятор': { note: '', consumable: true, effects: [{ target: 'ability:Dexterity', bonus: 2, until: 'rounds', rounds: 5 }] },
  'Люлька': { note: 'Бонусна дія: затяжка, перевага на наступну перевірку Харизми', consumable: false, effects: [] },
};
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const term = (kind: Parameters<typeof showTerm>[2], english: string): string => showTerm(terms, 'both', kind, english);
const render = (el: ReturnType<typeof createElement>): string => text(renderToStaticMarkup(createElement(TermContext.Provider, { value: term }, el)));

describe('F-158 · видати й забрати річ', () => {
  it('пошук: книга англійською й українською, хомбрю першим, точна назва першою', () => {
    expect(findThings('medpac', homebrew, books, shown)[0]?.name).toBe('Medpac');
    const medpacUk = terms['item.medpac'] ?? '';
    expect(medpacUk, 'у глосарії є слово для Medpac').not.toBe('');
    expect(findThings(medpacUk.toLowerCase(), homebrew, books, shown).map((t) => t.name)).toContain('Medpac');
    expect(findThings('люл', homebrew, books, shown)[0]).toMatchObject({ name: 'Люлька', from: 'хомбрю' });
    expect(findThings('стим', homebrew, books, shown)[0]?.from, 'хомбрю — першим').toBe('хомбрю');
    expect(findThings('m', homebrew, books, shown), 'одна літера — ще не пошук').toEqual([]);
    // A book full of crystals must not push the table's own crystal off the list.
    const crystal = { 'Фокусирующий Кристал бластера': { note: 'руками', consumable: false, effects: [] } };
    expect(findThings('кристал', crystal, books, shown)[0]?.name, 'хомбрю — першим, хоч книга й починається з цього слова').toBe('Фокусирующий Кристал бластера');
    expect(findThings('граната', homebrew, books, shown).length, 'не більше восьми').toBeLessThanOrEqual(8);
  });

  it('вікно з каталогу: кому — вибір, річ уже вибрана, «видати»', () => {
    const html = render(createElement(GiveItem, {
      party: [{ slug: 'sandra-vong', name: 'Сандра Вонг' }, { slug: 'nigra-4', name: 'Нигра 4' }],
      initial: 'Medpac', homebrew, initialBooks: books, inventoryOf: () => [],
      give: () => undefined, take: () => undefined, close: () => undefined,
    }));
    expect(html).toContain('Видати річ');
    expect(html).toContain('Кому');
    expect(html).toContain(`${shown('Medpac')}`);
    expect(html).toContain('видати Сандра Вонг');
  });

  it('вікно з картки: лише цей персонаж, пошук, підказка про редактор, і «забрати» з того, що в нього є', () => {
    const rows = inventoryOf(sandra.equipment, [], { Medpac: 2 }, {});
    const html = render(createElement(GiveItem, {
      party: [{ slug: 'sandra-vong', name: 'Сандра Вонг' }], fixed: 'sandra-vong', homebrew, initialBooks: books,
      inventoryOf: () => rows, give: () => undefined, take: () => undefined, close: () => undefined,
    }));
    expect(html).toContain('Речі — Сандра Вонг');
    expect(html).not.toContain('Кому');
    expect(html).toContain('редакторі предметів');
    expect(html).toMatch(new RegExp(`${shown('Medpac').replace(/[()]/g, '\\$&')} ×2 −1 забрати все`));
  });

  it('каталог «Предмети» має «видати» біля кожної речі; бестіарій — ні', () => {
    const items = render(createElement(Catalog, { of: 'items', initialRows: books.slice(0, 3), give: () => undefined }));
    expect(items.match(/видати/g)?.length).toBe(3);
    const plain = render(createElement(Catalog, { of: 'items', initialRows: books.slice(0, 3) }));
    expect(plain).not.toContain('видати');
    // The link says the English once, after the Ukrainian word — not twice.
    const medpac = books.filter((row) => row.name === 'Medpac');
    expect(render(createElement(Catalog, { of: 'items', initialRows: medpac }))).toContain(`${terms['item.medpac'] ?? '?'} (Medpac) `);
    expect(render(createElement(Catalog, { of: 'items', initialRows: medpac }))).not.toContain('(Medpac) (Medpac)');
    // A weapon in the catalogue is named by its weapon word, not left in English.
    const blade = books.filter((row) => row.name === 'Vibroblade');
    expect(render(createElement(Catalog, { of: 'items', initialRows: blade }))).toContain(`${terms['weapon.vibroblade'] ?? '?'} (Vibroblade)`);
  });

  it('на телефоні в «Речах» видане — словом глосарію', () => {
    const snapshot: Snapshot = { ...EMPTY, characters: { 'sandra-vong': { holotableItemsAdded: { Medpac: 1 } } }, sheets: { 'sandra-vong': sandra } };
    const html = render(createElement(PhoneScreen, { character: 'sandra-vong', snapshot, controls: { current: null }, initialView: 'items' } as Parameters<typeof PhoneScreen>[0]));
    expect(html).toContain(`${shown('Medpac')} ×1`);
  });

  it('на картці персонажа в майстра — кнопка «+ річ»', () => {
    const html = render(createElement(Card, { slug: 'sandra-vong', state: {}, sheet: sandra, giveItems: () => undefined }));
    expect(html).toContain('+ річ');
    expect(render(createElement(Card, { slug: 'sandra-vong', state: {}, sheet: sandra }))).not.toContain('+ річ');
  });
});
