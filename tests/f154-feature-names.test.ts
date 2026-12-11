// Test for F-154. A character's features have Ukrainian names, as powers and feats do.
//
// Features — of classes, archetypes, species and backgrounds, and the fighting styles,
// masteries and lightsaber forms — were the biggest set of names the glossary did not
// know: the printed sheet showed them in English only. They are a kind of their own
// now ("feature"): the catalog lists them, the glossary holds their words, the printed
// card and the reference show the word, and the reference finds a feature by it.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { describeSheet } from '../apps/server/src/descriptions.js';
import { buildTermCatalog, buildTermIndex } from '../apps/server/src/termIndex.js';
import { resolveTerm, searchReference } from '../apps/server/src/reference.js';
import { PrintSheet } from '../apps/web/src/Print.js';
import { KIND_LABELS } from '../apps/web/src/GlossaryEditor.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const catalog = buildTermCatalog(compendium, {}, SKILLS);
const anam = sheets['anam-melekh'] as NonNullable<(typeof sheets)[string]>;
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-154 · назви здібностей українською', () => {
  it('каталог знає здібності: класу, виду, передісторії, стилі, форми', () => {
    for (const key of ['feature.rage', 'feature.darkvision', 'feature.makashi-form', 'feature.disruption-style', 'feature.guerrilla-mastery', 'feature.political-presence']) {
      expect(catalog.english.get(key)?.kind, key).toBe('feature');
    }
    expect(KIND_LABELS.feature).toBe('здібність');
  });

  it('у кожної здібності є слово, і словник витримано', () => {
    const missing = [...catalog.english].filter(([key, v]) => v.kind === 'feature' && (terms[key] ?? '') === '').map(([key]) => key);
    expect(missing).toEqual([]);
    expect(terms['feature.rage']).toBe('Лють');
    expect(terms['feature.unarmored-defense']).toBe('Безбронний захист');
    expect(terms['feature.darkvision']).toBe('Темнозір');
    expect(terms['feature.makashi-form']).toBe('Форма Макаші');
  });

  it('друкований лист: картка здібності — словом глосарію й англійською', () => {
    const described = describeSheet(anam, compendium);
    const rage = described.features.find((f) => f.name === 'Rage');
    expect(rage?.kind, 'здібність класу позначена видом').toBe('feature');
    const html = text(renderToStaticMarkup(createElement(PrintSheet, {
      sheet: anam, state: {}, glossary: terms, mode: 'both' as const, session: 1,
      printedAt: new Date(2026, 11, 11), full: true, descriptions: described,
    })));
    expect(html).toContain('Лють (Rage)');
    expect(html).toContain('Безбронний захист (Unarmored Defense)');
    // Written in by hand on sw5e.com, but a book feature: it gets its word too.
    expect(described.features.find((f) => f.name === 'Makashi Form')?.from).toBe('вписано руками');
    expect(html).toContain('Форма Макаші (Makashi Form)');
  });

  it('довідник: здібність знаходиться українською й відкривається своєю сторінкою', () => {
    expect(resolveTerm(compendium, 'feature', 'Лють', terms)).toMatchObject({ type: 'feature', name: 'Rage', uk: 'Лють' });
    expect(resolveTerm(compendium, 'feature', 'Форма Макаші', terms)).toMatchObject({ type: 'lightsaber-form', name: 'Makashi Form' });
    const index = buildTermIndex(compendium, sheets, SKILLS, terms, catalog);
    expect(searchReference(compendium, 'Лють', terms, index)[0]).toMatchObject({ name: 'Rage', uk: 'Лють' });
  });
});
