// Test for F-143. Powers, maneuvers and features as cards of one size, in Ukrainian.
//
// The owner's words: equal-size blocks with a short description — action or bonus
// action, duration, damage, the gist. A sheet has no room for the book's English
// paragraphs, so the short line is ours to write and his to edit: it lives in
// state/i18n/uk/summaries.json beside the glossary, and a missing line costs nothing.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary, loadSummaries } from '../apps/server/src/glossary.js';
import { describeSheet } from '../apps/server/src/descriptions.js';
import { PrintSheet } from '../apps/web/src/Print.js';

const root = join(import.meta.dirname, '..');
const stateDir = join(root, 'state');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(stateDir);
const { summaries, problem } = loadSummaries(stateDir);
const sandra = sheets['sandra-vong'] as NonNullable<(typeof sheets)[string]>;

const render = (summaryFile: Record<string, string>): string => renderToStaticMarkup(createElement(PrintSheet, {
  sheet: sandra,
  state: {},
  glossary: terms,
  mode: 'both' as const,
  session: 1,
  printedAt: new Date(2026, 11, 10),
  full: true,
  descriptions: describeSheet(sandra, compendium, summaryFile),
}));
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-143 картки сил однакового розміру', () => {
  it('файл описів читається й покриває сили партії', () => {
    expect(problem, 'файл описів має бути цілим').toBeNull();
    expect(summaries['power.force-push-pull']).toContain('Рухаєш предмети');
    expect(summaries['maneuver.rally']).toContain('тимчасові ХП');
    expect(summaries['feature.rage']).toContain('Лють');
    // Every power Сандра knows has a line, or the sheet falls back to the book.
    const described = describeSheet(sandra, compendium, summaries);
    const withoutLine = described.powers.filter((p) => p.summary === undefined && p.text !== '');
    expect(withoutLine.map((p) => p.name), 'сили без українського опису').toEqual([]);
  });

  it('опис українською витісняє англійський текст книги', () => {
    const t = text(render(summaries));
    expect(t).toContain('Рухаєш предмети на відстані');
    expect(t, 'англійського абзацу на картці немає').not.toContain('telekinetic grip');
  });

  it('без файла описів картка показує початок книги й не ламається', () => {
    const t = text(render({}));
    expect(t).toContain('telekinetic grip');
    expect(t, 'обрізано, а не вивалено цілком').toContain('…');
  });

  it('вписана руками сила чесно каже, що опису немає', () => {
    const t = text(render(summaries));
    expect(t).toContain('опису немає — дивись у довіднику');
  });

  it('у рядку фактів — час, дальність, тривалість; джерело не повторюється', () => {
    const t = text(render(summaries));
    expect(t).toContain('за бажанням · дія · 60 фт (18 м) · миттєва');
    // The section heading already says whose powers these are.
    expect(t).not.toContain('Consular · за бажанням');
  });

  it('картки одного розміру й по три в ряд', () => {
    const css = readFileSync(join(root, 'apps', 'web', 'src', 'paper.css'), 'utf8');
    expect(css).toMatch(/\.sheet-cards \{[^}]*grid-template-columns: repeat\(3, 1fr\)/);
    expect(css).toMatch(/\.sheet-card \{[^}]*min-height: \d+mm/);
  });

  it('фути з метрами навіть там, де в книзі дефіс', () => {
    const described = describeSheet(sandra, compendium, summaries);
    const current = described.powers.find((p) => p.name === 'Force Current');
    expect(current?.facts.join(' · ')).toContain('15 фт (5 м) конус');
  });
});
