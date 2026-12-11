// Test for F-131. The ship's sheet on A4 in the new look: «Мандрівна Зоря» in the shape
// of the character sheets.
//
// The owner's check: print the ship — everything a space fight needs, on one sheet. F-031
// guards the numbers (hull 38, shields 22, AC 11, the gunner's attack); this guards the
// shape: built from the same paper kit as the people's sheets, hull and shields as blocks
// like hit points with a blank for the pencil, hull dice, power per system as boxes to
// tick, system damage and destruction saves as tracks, the hold, and nothing of the old
// screen-style page left behind.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { SHIP_SYSTEM_NAMES, type ShipState, type ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { ShipSheet } from '../apps/web/src/ShipSheet.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const zorya = loadShips(join(import.meta.dirname, 'fixtures', 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(import.meta.dirname, 'fixtures', 'characters', 'deployments'));
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));

const html = (state: ShipState = {}): string => renderToStaticMarkup(createElement(ShipSheet, {
  summary: zorya,
  state,
  sheets,
  deployments: deployments.byCharacter,
  party: {},
  glossary: terms,
  mode: 'both' as const,
  session: 4,
  printedAt: new Date(2026, 11, 10),
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
/** The text of one panel, from its first line to its caption. */
const panel = (s: string, from: string, caption: string): string => s.slice(s.indexOf(from), s.indexOf(caption, s.indexOf(from)) + caption.length);

describe('F-131 лист корабля на A4 у новому вигляді', () => {
  it('аркуш зібрано з паперового набору, як листи людей, і він один', () => {
    const sheet = html();
    for (const cls of ['paper paper-sheet', 'paper-head', 'paper-group', 'paper-ability', 'paper-skill',
      'paper-pill', 'paper-ac', 'paper-vital', 'paper-ticks', 'paper-table', 'sheet-columns', 'sheet-foot']) {
      expect(sheet.includes(cls), `на аркуші немає елемента набору ${cls}`).toBe(true);
    }
    expect(sheet.match(/paper-ability"/g), 'шість характеристик корабля').toHaveLength(6);
    expect(sheet.match(/paper-sheet/g), 'корабель — один аркуш').toHaveLength(1);
    expect(sheet, 'старої екранної сторінки не лишилось').not.toMatch(/class="s-/);
  });

  it('шапка: назва, модель, розмір двомовно, тір і роль', () => {
    const t = text(html());
    expect(t).toContain('Мандрівна Зоря');
    expect(t).toContain('Назва корабля');
    expect(t).toContain('YT-1300f');
    expect(t).toContain('Середній (Medium) · тір 0');
    expect(t).toContain('Freighter');
  });

  it('корпус і щити — блоками, як ХП: максимум надруковано, поточне — під олівець', () => {
    const t = text(html());
    expect(t).toMatch(/Максимум корпусу 38 /);
    expect(t).toContain('Поточний корпус');
    expect(t).toMatch(/Максимум щитів 22 /);
    expect(t).toContain('Поточні щити');
    expect(html().match(/class="paper-vital"/g)?.length, 'чотири блоки: два максимуми, два під олівець').toBe(4);
  });

  it('кубики корпусу — клітинками за кількістю', () => {
    const t = text(html());
    expect(panel(t, '5 × d8', 'Кубики корпусу')).toContain('☐☐☐☐☐');
  });

  it('живлення по системах: центральний запас і кожна з пʼяти систем, витрачене закреслене', () => {
    const t = text(html({ powerDiceUsed: { central: 1, systems: { engines: 1 } } }));
    const power = panel(t, 'центральний запас', 'Живлення');
    expect(power, 'центральний запас 2, витрачено 1').toMatch(/центральний запас ☒☐/);
    expect(power, 'двигуни: 1 з 1 витрачено').toMatch(/двигуни ☒/);
    expect(power, 'щити: вільний').toMatch(/щити ☐/);
    expect(SHIP_SYSTEM_NAMES).toHaveLength(5);
    for (const system of ['звʼязок', 'двигуни', 'щити', 'сенсори', 'зброя']) expect(power).toContain(system);
    expect(power).toContain(`кубик ${zorya.power.die} · відновлення ${zorya.power.recovery} за хід`);
  });

  it('пошкодження систем — доріжкою з шести, рятівні від руйнування — по три', () => {
    const t = text(html({ systemDamage: 3, destructionSaves: { successes: 1, failures: 2 } }));
    expect(t).toMatch(/рівень ☒☒☒☐☐☐ Пошкодження систем/);
    const saves = panel(t, 'успіх', 'Рятівні від руйнування');
    expect(saves).toMatch(/успіх ☒☐☐/);
    expect(saves).toMatch(/провал ☒☒☐/);
  });

  it('зброя таблицею: повне влучання навідника, шкода, дистанція, кріплення', () => {
    const t = text(html());
    expect(t).toMatch(/Лазерна гармата \(Laser cannon\) \+3 1d10 \+ 1 енергетична 1000\/4000/);
    expect(t).toContain('турельна · primary');
    expect(t).toContain('нерухома · primary');
  });

  it('екіпаж — рядок на станцію, правило рангу один раз', () => {
    const t = text(html());
    for (const seat of zorya.crew) expect(t).toContain(seat.deployment);
    expect(t.match(/На ранзі 1 книга дає прийомів 2, авантюр 1/g), 'не пʼять однакових рядків').toHaveLength(1);
  });

  it('місткість: трюм, паливо, сюїти, слоти — внизу, поруч із нотатками', () => {
    const t = text(html());
    const hold = t.slice(t.indexOf('Місткість'), t.indexOf('Нотатки'));
    for (const what of ['Трюм 75 т', 'Паливо 30', 'Сюїти 5 з 5', 'Слоти модифікацій']) expect(hold).toContain(what);
  });

  it('старих екранних стилів листа корабля в CSS більше немає', () => {
    const css = readFileSync(join(root, 'apps', 'web', 'src', 'style.css'), 'utf8');
    expect(css).not.toMatch(/\.s-(sheet|grid|block|line|legend|weapons|abilities|crew)\b/);
    const paper = readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8');
    expect(paper).toMatch(/\.sheet-hold \{/);
  });
});
