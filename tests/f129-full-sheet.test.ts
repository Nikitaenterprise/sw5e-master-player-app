// Test for F-129. The printed sheet replaces the phone.
//
// The owner asked for a sheet he can hand a player instead of a phone: not a list of
// power names, but what each power, maneuver and feature actually does, in the book's
// own words. The text is never stored (ADR 0003) — it is read out of the archive when
// the sheet is asked for, so this test builds it the same way the server does.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { buildDescriptions, describeSheet } from '../apps/server/src/descriptions.js';
import { PrintSheet } from '../apps/web/src/Print.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const descriptions = buildDescriptions(sheets, compendium);

const render = (slug: string, full: boolean): string => renderToStaticMarkup(createElement(PrintSheet, {
  sheet: sheets[slug] as NonNullable<(typeof sheets)[string]>,
  state: {},
  glossary: terms,
  mode: 'both' as const,
  session: 3,
  printedAt: new Date(2026, 11, 9),
  full,
  descriptions: descriptions[slug],
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-129 повний лист замість телефона', () => {
  it('у кожної сили — факти з книги й текст книги', () => {
    const sandra = descriptions['sandra-vong'];
    expect(sandra?.powers).toHaveLength(15);
    const push = sandra?.powers.find((p) => p.name === 'Force Push/Pull');
    expect(push?.facts, 'рівень, час, дальність, тривалість').toEqual(['за бажанням', 'дія', '60 фт (18 м)', 'миттєва']);
    expect(push?.text, 'текст книги, а не переказ').toContain('telekinetic grip');
    expect(push?.text, 'без рядка «_**…:** Nth level_»').not.toMatch(/^_\*\*/);
    // Feet with metres beside them, by the same rule as the rest of the sheet.
    const hex = sandra?.powers.find((p) => p.name === 'Hex');
    expect(hex?.facts).toContain('90 фт (27 м)');
    expect(hex?.facts).toContain('концентрація');
  });

  it('вписані руками сили чесно кажуть, що опису немає', () => {
    const own = descriptions['sandra-vong']?.powers.find((p) => p.name === 'Force Lightning');
    expect(own?.facts).toEqual(['вписано руками']);
    expect(own?.text).toBe('');
  });

  it('здібності збираються з класу, архетипу, виду, рис і передісторії', () => {
    const anam = describeSheet(sheets['anam-melekh'] as NonNullable<(typeof sheets)[string]>, compendium);
    const from = (name: string): string | undefined => anam.features.find((f) => f.name === name)?.from;
    expect(from('Rage'), 'фіча класу з рівнем').toBe('Berserker 1');
    expect(anam.features.some((f) => f.from === 'Marauder Approach 3'), 'фіча архетипу').toBe(true);
    expect(anam.features.some((f) => f.from === 'Devaronian'), 'риса виду').toBe(true);
    expect(from('Weapon Expert')).toBe('риса');
    // Features of a level the character has not reached must not be printed.
    expect(anam.features.every((f) => !/ (?:5|6|9|11|14|17|20)$/.test(f.from)), 'нічого з вищих рівнів').toBe(true);
    // The improvement itself is a choice, not a text worth printing.
    expect(anam.features.some((f) => f.name === 'Ability Score Improvement')).toBe(false);
    expect(anam.features.find((f) => f.name === 'Rage')?.text).toContain('primal ferocity');
  });

  it('маневри Крінж-Дора мають вартість, DC і текст', () => {
    const rally = descriptions['krinzh-dor']?.maneuvers.find((m) => m.name === 'Rally');
    expect(rally?.facts).toEqual(['1 кубик суперіориті', 'DC 14']);
    expect(rally?.text).toContain('temporary hit points');
  });

  it('«повністю» друкує сторінки з текстом, «коротко» — лише бойову', () => {
    const full = render('sandra-vong', true);
    expect(full).toContain('Сили й техніка — те, що вони роблять');
    expect(full).toContain('telekinetic grip');
    expect(full).toContain('Маневри, риси й здібності');
    const short = render('sandra-vong', false);
    expect(short, 'коротко — без тексту книги').not.toContain('telekinetic grip');
    expect(short.match(/paper-sheet/g)?.length, 'бойова сторінка й короткий список сил').toBe(2);
    expect((full.match(/paper-sheet/g) ?? []).length).toBeGreaterThan(2);
  });

  it('перемикач «повністю» є на панелі друку й памʼятається пристроєм', () => {
    const page = readFileSync(join(root, 'apps', 'web', 'src', 'Print.tsx'), 'utf8');
    expect(page).toContain('holotable:print-full');
    expect(page).toContain('Повністю: сили, маневри й здібності текстом');
    expect(page, 'адресою теж можна: ?full=0').toContain("get('full')");
  });

  it('у здібностях видно, звідки кожна, і текст не порожній', () => {
    const t = text(render('alister', true));
    expect(t).toContain('Риси й здібності');
    const alister = descriptions['alister'];
    const withText = (alister?.features ?? []).filter((f) => f.text !== '');
    expect(withText.length, 'більшість здібностей мають текст книги').toBeGreaterThan(5);
  });
});
