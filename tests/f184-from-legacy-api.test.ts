// Test for F-184. What the legacy-API archive is actually worth.
//
// The registry asked for three things out of `vendor/legacy-api/`. Checked against the
// archive itself, two of the three were FALSE GAPS — and acting on one of them would have
// been a regression at the table. That is the same shape as F-007, where `docs/ДАНІ.md`
// promised 47 lost documents and the real number was 0: both times the gap was counted by
// NAME and never opened. So these tests hold what is true now:
//
//  1. The three starship tables are not missing — their archive records are EMPTY, and the
//     tables themselves are already in the compendium, inside a long rule chapter. What was
//     real is that the GM could not FIND them. So the test holds the finding, not an import.
//  2. The archive's 16 conditions are a 2020 snapshot; the book now has 21, and the extra
//     five are real SW5e conditions with rule text of their own. Replacing 21 with 16 would
//     have taken five conditions off the GM's picker. So the archive is used as a WITNESS:
//     none of its 16 may ever disappear from our list, and nothing may appear without rule
//     text behind it.
//  3. The skills are the one clean win: 18 of them with `baseAttribute`, so the engine's map
//     is checked against structured data instead of a regex over prose.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS, SKILL_ABILITY } from '../packages/engine/src/index.js';
import { searchReference, sectionText, tablesInRules } from '../apps/server/src/reference.js';
import { buildTermCatalog } from '../apps/server/src/termIndex.js';
import { sectionToOpen } from '../apps/web/src/Reference.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const archive = (name: string): unknown => {
  const file = join(root, 'vendor', 'legacy-api', name);
  if (!existsSync(file)) throw new Error(`архіву ${name} немає — зніми його ще раз: АРХІВ-API.bat`);
  return JSON.parse(readFileSync(file, 'utf8'));
};

/** The three the registry called the only real gap. */
const THREE = [
  'Starship Size Cargo Capacity',
  'Starship Size Equipment Cost',
  'Starship Size Equipment Workforce',
];

describe('F-184 · що архів легасі API дав насправді', () => {
  it('три «загублені» таблиці в архіві ПОРОЖНІ — там нема чого брати', () => {
    const tables = archive('ReferenceTable.json') as { name: string; content?: string }[];
    expect(tables.length, 'в архіві 33 таблиці, у нас 30 — звідси й узялась обіцянка').toBe(33);
    for (const name of THREE) {
      const row = tables.find((t) => t.name === name);
      expect(row, `${name} мусить бути в архіві як запис`).toBeDefined();
      expect(
        (row?.content ?? '').trim(),
        `${name}: якби тут був текст, його справді варто було б узяти`,
      ).toBe('');
    }
  });

  it('а самі таблиці давно в компендіумі — всередині правила кораблів', () => {
    const rule = compendium.get('starship-rule', 'equipment');
    expect(rule, 'правило про обладнання корабля').toBeDefined();
    const body = String(rule?.['body'] ?? '');
    for (const name of THREE) {
      const text = sectionText(body, name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
      expect(text, `${name}: секція мусить бути в правилі`).not.toBeNull();
      expect(text ?? '', `${name}: у секції мусить бути сама таблиця`).toContain('|');
    }
    // And with the numbers, not a placeholder: cargo really says the tonnage.
    const cargo = sectionText(body, 'starship-size-cargo-capacity') ?? '';
    expect(cargo).toContain('2 tons');
    expect(cargo).toContain('200,000 tons');
  });

  it('справжня дірка була інша: таблицю не можна було ЗНАЙТИ — тепер можна', () => {
    for (const name of THREE) {
      const hits = searchReference(compendium, name.replace('Starship Size ', ''), {}, []);
      const first = hits[0];
      expect(first?.name, `«${name}»: таблиця мусить бути першою знахідкою`).toBe(name);
      expect(first?.typeLabel).toBe('таблиця');
      expect(first?.key, 'і вести в правило, де вона стоїть').toBe('equipment');
      expect(first?.anchor, 'з якорем на саму таблицю').toBe(name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
    }
  });

  it('таблиці знаходяться не трьома винятками, а правилом', () => {
    const tables = tablesInRules(compendium);
    // A table is a heading with a Markdown table under it — nothing is listed by hand.
    expect(tables.length, 'таблиць усередині правил мусить бути багато').toBeGreaterThan(150);
    for (const name of THREE) {
      expect(tables.some((t) => t.title === name), `${name} серед знайдених`).toBe(true);
    }
    // Every one of them really opens on a table, not on a heading that happened to match.
    for (const table of tables) {
      const doc = compendium.get(table.type, table.key);
      const text = sectionText(String(doc?.['body'] ?? ''), table.anchor, 'table') ?? '';
      expect(text, `${table.title}: якір мусить відкривати саму таблицю`).toContain('|');
    }
  });

  it('стани: архівні 16 — це зріз 2020, у книзі їх 21, і це НЕ помилка', () => {
    const theirs = (archive('conditions.json') as { name: string }[]).map((c) => c.name).sort();
    expect(theirs.length).toBe(16);
    const catalog = buildTermCatalog(compendium, {}, [...SKILLS]);
    const ours = [...catalog.english.values()]
      .filter((r) => r.kind === 'condition').map((r) => r.english).sort();
    // The rule: nothing canonical may ever quietly vanish from our list.
    const lost = theirs.filter((name) => !ours.includes(name));
    expect(lost, `ці стани з канонічного джерела зникли зі списку: ${lost.join(', ')}`).toEqual([]);
    // And nothing may appear in it without the book behind it: that is what would make
    // the extra five noise instead of content.
    const extra = ours.filter((name) => !theirs.includes(name));
    expect(extra.sort()).toEqual(['Corroded', 'Diseased', 'Ignited', 'Slowed', 'Weakened']);
    const rule = compendium.get('rule', 'phb-appendix-a-conditions');
    const body = String(rule?.['body'] ?? '');
    for (const name of extra) {
      const text = sectionText(body, name.toLowerCase());
      expect(text, `«${name}»: стан без тексту правила — це сміття розбору, а не стан`).not.toBeNull();
      expect((text ?? '').length, `«${name}»: текст правила мусить бути змістовним`).toBeGreaterThan(40);
    }
  });

  it('у браузері відкривається та секція, де таблиця, а не однойменна проза', () => {
    const prose = { nextElementSibling: { tagName: 'P' } };
    const table = { nextElementSibling: { tagName: 'TABLE' } };
    expect(sectionToOpen([prose, table]), 'із двох однойменних — та, під якою таблиця').toBe(table);
    expect(sectionToOpen([table, prose])).toBe(table);
    expect(sectionToOpen([prose]), 'один збіг — він і відкривається').toBe(prose);
    expect(sectionToOpen([prose, prose]), 'таблиці немає ні під ким — перший, як і доти').toBe(prose);
    expect(sectionToOpen([])).toBeUndefined();
  });

  it('навички: карта рушія звіряється зі структурою архіву, а не з прозою', () => {
    const theirs = archive('skills.json') as { name: string; baseAttribute: string }[];
    expect(theirs.length, 'вісімнадцять навичок').toBe(18);
    expect(theirs.map((s) => s.name).sort()).toEqual([...SKILLS].sort());
    for (const row of theirs) {
      expect(
        (SKILL_ABILITY as Record<string, string>)[row.name],
        `«${row.name}»: архів каже ${row.baseAttribute}`,
      ).toBe(row.baseAttribute);
    }
    // Every skill has an ability, and no skill has one the books do not use.
    const abilities = new Set(theirs.map((s) => s.baseAttribute));
    expect([...abilities].sort()).toEqual(['Charisma', 'Dexterity', 'Intelligence', 'Strength', 'Wisdom']);
  });

  it('решта компендіуму не змінилась — архів у рушій не поїхав', () => {
    // vendor/legacy-api/ is insurance, and the source stays vendor/sw5e-database (F-007).
    expect(compendium.all('reference-table').length, '30 таблиць, як і було').toBe(30);
    expect(compendium.count, 'архів документів компендіуму не чіпали').toBeGreaterThan(7000);
    for (const name of THREE) {
      expect(
        compendium.all('reference-table').some((t) => t.name === name),
        `${name} не мусить зʼявитись окремим документом: брати там нема чого`,
      ).toBe(false);
    }
  });
});
