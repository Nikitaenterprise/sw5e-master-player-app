// Test for F-128. The character sheet, page one, in the shape of the owner's sample.
//
// F-030 guards the numbers; this guards the layout the owner asked for: built from the
// paper kit, three columns, abilities with their own skills under them, what is
// computed printed and what changes in play left blank, and the state at the moment of
// printing visible rather than hidden.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { showTerm } from '../packages/protocol/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { PrintSheet } from '../apps/web/src/Print.js';

const root = join(import.meta.dirname, '..');
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const css = readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8');

const html = (slug: string, state = {}): string => renderToStaticMarkup(createElement(PrintSheet, {
  sheet: sheets[slug] as NonNullable<(typeof sheets)[string]>,
  state,
  glossary: terms,
  mode: 'both',
  session: 3,
  printedAt: new Date(2026, 11, 9),
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-128 лист персонажа: бойова сторінка', () => {
  it('аркуш зібрано з паперового набору, а не намальовано заново', () => {
    const sheet = html('anam-melekh');
    for (const cls of ['paper paper-sheet', 'paper-head', 'paper-group', 'paper-ability', 'paper-banner',
      'paper-skill', 'paper-pill', 'paper-ac', 'paper-vital', 'paper-ticks', 'paper-table', 'paper-feature']) {
      expect(sheet.includes(cls), `на аркуші немає елемента набору ${cls}`).toBe(true);
    }
    // A page is a page: the combat page, and a second one only when there are powers
    // or maneuvers to put on it (as on the sample, where they never shared a page).
    expect(sheet.match(/paper-sheet/g), 'Анам — бойова сторінка й сторінка сил').toHaveLength(2);
    expect(html('krinzh-dor').match(/paper-sheet/g), 'у Крінж-Дора — маневри').toHaveLength(2);
  });

  it('три колонки, як на зразку', () => {
    expect(css).toMatch(/\.sheet-columns \{[^}]*grid-template-columns: \d+mm 1fr \d+mm/);
  });

  it('навички стоять під своєю характеристикою, а не списком', () => {
    const sheet = html('anam-melekh');
    const strength = sheet.slice(sheet.indexOf('Сила'), sheet.indexOf('Спритність'));
    expect(strength, 'Атлетика — під Силою').toContain('Атлетика');
    expect(strength, 'а Скритність — ні').not.toContain('Скритність');
    const wisdom = sheet.slice(sheet.indexOf('Мудрість'), sheet.indexOf('Харизма'));
    for (const skill of ['Уважність', 'Медицина', 'Виживання', 'Проникливість']) {
      expect(wisdom, `${skill} — під Мудрістю`).toContain(skill);
    }
  });

  it('у кожної характеристики свій рятівний кидок, володіння позначене', () => {
    const t = text(html('anam-melekh'));
    // A berserker is proficient in Strength and Constitution saves, and no others.
    expect(t).toMatch(/\+3 16✎ Сила ● \+5 Рятівний кидок/);
    expect(t).toMatch(/\+4 18 Статура ● \+6 Рятівний кидок/);
    expect(t).toMatch(/\+2 14 Спритність ○ \+2 Рятівний кидок/);
  });

  it('у вузькій колонці — українська, у зброї й силах англійська лишається', () => {
    const t = text(html('krinzh-dor'));
    expect(t, 'навичка — лише українською').toContain('Обізнаність');
    expect(t, 'бо «Обізнаність (Lore)» займає три рядки на 56 мм').not.toContain('Обізнаність (Lore)');
    expect(t, 'зброю гравець шукає в книзі').toContain(showTerm(terms, 'both', 'weapon', 'Cryo pistol'));
    expect(t, 'і маневр теж').toContain(showTerm(terms, 'both', 'maneuver', 'Rally'));
  });

  it('пораховане надруковано, змінне лишилось під олівець', () => {
    const t = text(html('alister'));
    expect(t).toContain('Максимум ХП 26');
    expect(t, 'поточні ХП пишуть рукою').toContain('Поточні ХП');
    expect(t, 'і тимчасові теж').toContain('Тимчасові ХП');
    expect(t).toContain('Рятівні від смерті');
  });

  it('стан на момент друку видно: витрачені кубики закреслені, умови названо', () => {
    const fresh = text(html('anam-melekh'));
    expect(fresh, 'нічого не витрачено').toContain('4 × d12 ☐☐☐☐');
    const played = text(html('anam-melekh', {
      hitDiceUsed: { d12: 2 }, hitPointsLost: 15, conditions: ['Prone'], exhaustion: 1, hasInspiration: true,
    }));
    expect(played, 'два кубики витрачено').toContain('4 × d12 ☒☒☐☐');
    expect(played).toContain('на момент друку: 36');
    expect(played).toContain('виснаження 1');
    expect(played).toContain('Збитий з ніг (Prone)');
    expect(played, 'натхнення є').toContain('★ Натхнення');
    expect(fresh, 'а тут немає').toContain('☐ Натхнення');
  });

  it('зброя з бонусом, шкодою і властивостями під рядком', () => {
    const sheet = html('nigra-4');
    const t = text(sheet);
    expect(t).toMatch(/Бластерний пістолет \(Blaster pistol\) \+7✎ 1d6 \+ 4 енергетична дал\./);
    // Properties are their own narrow row under the weapon, as on the sample.
    expect(sheet).toContain('paper-under');
    expect(t).toContain('Перезаряджання (reload) 16');
  });

  it('сили й маневри — на своїй сторінці, з поінтами й DC', () => {
    const sandra = text(html('sandra-vong'));
    expect(sandra).toContain('Сили, маневри й те, чим вони коштують');
    expect(sandra).toContain('Блискавка Сили (Force Lightning)*');
    expect(sandra).toContain('* вписано руками, понад книгу');
    const krinzh = text(html('krinzh-dor'));
    expect(krinzh).toMatch(/Маневри · суперіориті 4 × d4/);
    expect(krinzh).toContain('Згуртування (Rally)');
  });

  it('на бойовій сторінці — лише те, що в руках, і жодного службового блоку', () => {
    const t = text(html('anam-melekh'));
    expect(t, 'вдягнута зброя — під рукою').toContain('Зброя під рукою');
    expect(t).toContain('Вібросокира (Vibroaxe)');
    expect(t, 'решта речей — на сторінці «Персонаж»').toContain('Решта речей');
    // F-142: the engine's warnings belong on the GM's screen, not on a player's sheet;
    // so does the "state at the moment of printing" box.
    expect(t).not.toContain('Чого бракує в листі');
    expect(t).not.toContain('Стан на момент друку');
  });

  it('у шапці — клас із рівнем, вид, передісторія, світогляд', () => {
    const t = text(html('sandra-vong'));
    expect(t).toContain('Імʼя персонажа');
    expect(t).toContain('Клас і рівень');
    expect(t).toContain('Вид');
    expect(t).toContain('Передісторія');
    expect(t).toContain('Світогляд');
  });
});
