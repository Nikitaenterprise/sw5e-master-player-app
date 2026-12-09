// Test for F-126. The paper kit: the twelve elements every printed sheet is built from.
//
// Two things are guarded here. First, that the kit exists and draws what the canon
// says it draws. Second — and this is the one that bit twice before (F-030, F-031) —
// that the paper layer never borrows the screen's dark tokens, because a sheet that
// inherits them comes out of the printer black.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Ability, FeatureRow, Panel, Sheet, SheetHeader, SkillRow, Ticks, WeaponTable } from '../apps/web/src/paper.js';
import { PaperKitPage } from '../apps/web/src/PaperKit.js';

const root = join(import.meta.dirname, '..');
const css = readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8');
const canon = readFileSync(join(root, 'docs', 'дизайн', 'ПАПІР.md'), 'utf8');
const main = readFileSync(join(root, 'apps', 'web', 'src', 'main.tsx'), 'utf8');

/** The twelve elements of the canon: class in the stylesheet, name in the document. */
const ELEMENTS: { cls: string; title: string }[] = [
  { cls: '.paper-panel', title: 'Панель із вигнутим низом' },
  { cls: '.paper-group', title: 'Пунктирна група' },
  { cls: '.paper-shield', title: 'Щит характеристики' },
  { cls: '.paper-banner', title: 'Червона плашка' },
  { cls: '.paper-skill', title: 'Рядок навички' },
  { cls: '.paper-pill', title: 'Пігулка з числом' },
  { cls: '.paper-ac', title: 'Шильда КБ' },
  { cls: '.paper-vital', title: 'Блок життя' },
  { cls: '.paper-ticks', title: 'Рядок клітинок' },
  { cls: '.paper-table', title: 'Таблиця зброї' },
  { cls: '.paper-feature', title: 'Риса з лічильником' },
  { cls: '.paper-head', title: 'Шапка аркуша' },
];

describe('F-126 паперовий набір', () => {
  it('усі дванадцять елементів є в стилях і в каноні', () => {
    for (const element of ELEMENTS) {
      expect(css.includes(`${element.cls} `) || css.includes(`${element.cls} {`) || css.includes(`${element.cls}.`) || css.includes(`${element.cls} >`),
        `у apps/web/src/paper.css немає правила для ${element.cls}`).toBe(true);
      expect(canon.includes(element.cls), `у docs/дизайн/ПАПІР.md немає ${element.cls}`).toBe(true);
      expect(canon.includes(element.title), `у docs/дизайн/ПАПІР.md немає назви «${element.title}»`).toBe(true);
    }
  });

  it('папір — чорне з одним червоним на білому, без екранних токенів', () => {
    expect(css).toContain('--paper: #fff');
    expect(css).toContain('--red: #E91A24');
    const forbidden = ['--bg', '--glass', '--gold', '--bronze', '--amber', '--data', '--num', '--effect', '--alert', '--ok)'];
    for (const token of forbidden) {
      expect(css.includes(`var(${token}`), `папір бере екранний токен ${token} — друк вийде темним`).toBe(false);
    }
  });

  it('аркуш — A4 із власними полями, і сторінки не злипаються', () => {
    expect(css).toContain('width: 210mm');
    // 296, not 297: rounding must never add a blank page.
    expect(css).toContain('min-height: 296mm');
    expect(css).toContain('page-break-after: always');
    // The red must actually reach the paper, not be dropped as a "background".
    expect(css).toContain('print-color-adjust: exact');
  });

  it('підпис панелі стоїть під рамкою, а не над нею', () => {
    const html = renderToStaticMarkup(createElement(Panel, { label: 'Спорядження' }, 'сокира'));
    expect(html.indexOf('paper-panel-body')).toBeLessThan(html.indexOf('paper-caption'));
    expect(html).toContain('Спорядження');
  });

  it('щит характеристики показує модифікатор зі знаком і значення', () => {
    const html = renderToStaticMarkup(createElement(Ability, { name: 'Сила', modifier: 2, score: 15 }));
    expect(html).toContain('+2');
    expect(html).toContain('15');
    expect(html).toContain('paper-banner');
    const minus = renderToStaticMarkup(createElement(Ability, { name: 'Сила', modifier: -1, score: 8 }));
    expect(minus).toContain('-1');
  });

  it('рядок навички каже володіння позначкою, а не словом', () => {
    const none = renderToStaticMarkup(createElement(SkillRow, { mark: 'none', modifier: 0, name: 'Природа' }));
    const prof = renderToStaticMarkup(createElement(SkillRow, { mark: 'proficient', modifier: 3, name: 'Увага' }));
    const exp = renderToStaticMarkup(createElement(SkillRow, { mark: 'expertise', expertise: true, modifier: 7, name: 'Технологія' }));
    expect(none).toContain('○');
    expect(prof).toContain('●');
    expect(exp).toContain('◇');
  });

  it('клітинки показують витрачене закресленим, а решту порожньою', () => {
    expect(renderToStaticMarkup(createElement(Ticks, { total: 4, used: 1 }))).toContain('☒☐☐☐');
    expect(renderToStaticMarkup(createElement(Ticks, { total: 3 }))).toContain('☐☐☐');
    // More spent than there are dice is a bug elsewhere; the sheet still prints sanely.
    expect(renderToStaticMarkup(createElement(Ticks, { total: 2, used: 9 }))).toContain('☒☒');
  });

  it('у таблиці зброї властивості стоять окремим рядком під зброєю', () => {
    const html = renderToStaticMarkup(createElement(WeaponTable, {
      rows: [{ name: 'Віброкира', toHit: '+4', damage: '1d12+2', under: 'важка, дворучна' }],
    }));
    expect(html.indexOf('Віброкира')).toBeLessThan(html.indexOf('важка, дворучна'));
    expect(html).toContain('paper-under');
  });

  it('риса з лічильником друкує клітинки, а без лічильника — ні', () => {
    const withUses = renderToStaticMarkup(createElement(FeatureRow, { name: 'Лють', refresh: '● довгим', uses: 3, used: 1 }));
    expect(withUses).toContain('☒☐☐');
    const without = renderToStaticMarkup(createElement(FeatureRow, { name: 'Безбронний захист' }));
    expect(without).not.toContain('☐');
  });

  it('шапка аркуша — імʼя, підпис і поля', () => {
    const html = renderToStaticMarkup(createElement(SheetHeader, {
      name: 'Анам Мелех', caption: 'Імʼя персонажа', fields: [{ label: 'Вид', value: 'Деваронець' }],
    }));
    expect(html).toContain('Анам Мелех');
    expect(html).toContain('Імʼя персонажа');
    expect(html).toContain('Деваронець');
    expect(html).toContain('paper-head');
  });

  it('сторінка аркуша несе обидва класи паперу', () => {
    const html = renderToStaticMarkup(createElement(Sheet, null, 'вміст'));
    expect(html).toContain('class="paper paper-sheet"');
  });

  it('вітрина показує всі дванадцять елементів і відкривається за адресою ?as=paper', () => {
    const html = renderToStaticMarkup(createElement(PaperKitPage));
    for (const element of ELEMENTS) {
      expect(html.includes(element.title), `у вітрині немає елемента «${element.title}»`).toBe(true);
    }
    for (const cls of ELEMENTS.map((e) => e.cls.slice(1))) {
      expect(html.includes(cls), `вітрина не малює ${cls}`).toBe(true);
    }
    expect(main).toContain("page === 'paper' ? <PaperKitPage />");
  });
});
