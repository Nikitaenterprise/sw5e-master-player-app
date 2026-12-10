// Tests for F-142 and F-144 — the owner's second pass over the paper.
//
// His words: too many dividing lines, service blocks that have no business on a
// player's sheet ("what the sheet is missing", "state at the moment of printing"),
// and none of the pages the sample has — biography, inventory, proficiencies.
//
// What is guarded here is the discipline, not the pixels: one loud colour spent on one
// thing, no block that only a developer would want, and the player's own words printed
// as they wrote them.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { computeSummaries, profilesForPrint } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { PrintSheet } from '../apps/web/src/Print.js';

const root = join(import.meta.dirname, '..');
const charactersDir = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const sheets = computeSummaries(root, charactersDir);
const profiles = profilesForPrint(charactersDir);
const { terms } = loadGlossary(join(root, 'state'));
const css = readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8');

const html = (slug: string, full = true): string => renderToStaticMarkup(createElement(PrintSheet, {
  sheet: sheets[slug] as NonNullable<(typeof sheets)[string]>,
  state: { conditions: ['Prone'] },
  glossary: terms,
  mode: 'both' as const,
  session: 3,
  printedAt: new Date(2026, 11, 10),
  full,
  profile: profiles[slug],
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-142 папір без шуму', () => {
  it('службового на аркуші немає', () => {
    const t = text(html('anam-melekh'));
    expect(t, 'попередження рушія — на екран майстра, не гравцеві').not.toContain('Чого бракує');
    expect(t).not.toContain('Стан на момент друку');
    // The conditions themselves are not service noise: they stand beside the hit points.
    expect(t).toContain('Збитий з ніг (Prone)');
  });

  it('червоне витрачене на одне: назви характеристик', () => {
    // Everything else that needs a banner takes the same shape in ink.
    expect(css).toMatch(/\.paper-banner\.quiet \{[^}]*background: none/);
    const sheet = html('anam-melekh');
    const loud = [...sheet.matchAll(/class="paper-banner(?! wide quiet)(?! quiet)[^"]*"/g)].length;
    expect(loud, 'шість характеристик — і жодної зайвої червоної плашки').toBe(6);
  });

  it('рядок не має власної лінійки', () => {
    expect(css, 'риси розділяє повітря, а не крапки').not.toMatch(/\.paper-feature \{[^}]*dotted/);
  });

  it('підпис унизу — один рядок', () => {
    const t = text(html('anam-melekh'));
    expect(t).toContain('Бойова сторінка');
    expect(t).toContain('сесія 03 · 10.12.2026');
    expect(t, 'довгого речення про ручні правки більше немає').not.toContain('див. екран майстра');
  });
});

describe('F-144 сторінки зі зразка', () => {
  it('профіль береться з листа гравця, нічого не вигадано', () => {
    const anam = profiles['anam-melekh'];
    expect(anam?.credits).toBe(5220);
    expect(anam?.looks.find((row) => row.label === 'Вік')?.value).toBe('30');
    expect(anam?.looks.find((row) => row.label === 'Місце народження')?.value).toBe('Корусант');
    expect(anam?.traits.find((row) => row.label === 'Ідеал')?.value).toContain('Свобода');
    expect(anam?.backstory).toContain('Анам Мелех');
    expect(anam?.proficiencies.find((group) => group.label === 'Зброя')?.names).toContain('All Blasters');
    expect(anam?.languages).toEqual(['Devaronise', 'Huttese']);
    // An empty field is left out rather than printed as a blank line.
    expect(anam?.looks.every((row) => row.value !== '')).toBe(true);
  });

  it('сторінка «Персонаж» друкує зовнішність, характер, речі й передісторію', () => {
    const t = text(html('anam-melekh'));
    expect(t).toContain('Зовнішність');
    expect(t).toContain('Характер');
    expect(t).toContain('Передісторія');
    expect(t).toContain('Спорядження · 5220 кредитів');
    expect(t, 'речі з кількістю').toContain('Techaxe');
    expect(t).toContain('Володіння й мови');
    expect(t, 'слова гравця друкуються як написані').toContain('Я ненавиджу рабство у будь-якому його прояві');
  });

  it('«коротко» лишає тільки бойову сторінку й короткий список сил', () => {
    const short = text(html('anam-melekh', false));
    // The word "backstory" is also a field label in the head, so the story text is the marker.
    expect(short).not.toContain('народився на 666 рівні');
    expect(short).not.toContain('Спорядження ·');
    expect(short).not.toContain('Зовнішність');
  });

  it('на бойовій сторінці — зброя в руках, решта речей на сторінці персонажа', () => {
    const t = text(html('nigra-4'));
    expect(t).toContain('Зброя під рукою');
    expect(t).toContain('Решта речей');
  });
});
