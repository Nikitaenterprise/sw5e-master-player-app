// Test for F-155. The rest of a printed sheet in Ukrainian: languages, alignment and
// proficiencies.
//
// Each was a bare English list on the character page. Languages come from the book (every
// species' native language) and from the sheets; alignments are the sw5e.com builder's
// nine; proficiencies are the categories the classes give, and a tool or a weapon goes by
// its own glossary word. A language typed in Cyrillic is left as the player wrote it.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { computeSummaries, profilesForPrint } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { buildTermCatalog } from '../apps/server/src/termIndex.js';
import { PrintSheet } from '../apps/web/src/Print.js';
import { KIND_LABELS } from '../apps/web/src/GlossaryEditor.js';

const root = join(import.meta.dirname, '..');
const charactersDir = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, charactersDir);
const profiles = profilesForPrint(charactersDir);
const { terms } = loadGlossary(join(root, 'state'));
const catalog = buildTermCatalog(compendium, sheets, SKILLS);

const page = (slug: string): string => renderToStaticMarkup(createElement(PrintSheet, {
  sheet: sheets[slug] as NonNullable<(typeof sheets)[string]>,
  state: {}, glossary: terms, mode: 'both' as const, session: 1,
  printedAt: new Date(2026, 11, 11), full: true, profile: profiles[slug],
})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-155 · мови, світогляд і володіння українською', () => {
  it('каталог: мови з книги й листів, девʼять світоглядів, категорії володінь — без уривків речень', () => {
    for (const [key, kind] of [['language.huttese', 'language'], ['language.galactic-basic', 'language'], ['language.hutt', 'language'],
      ['alignment.neutral-dark', 'alignment'], ['proficiency.all-blasters', 'proficiency'], ['proficiency.light-armor', 'proficiency']]) {
      expect(catalog.english.get(key as string)?.kind, key).toBe(kind);
    }
    expect(catalog.english.has('proficiency.heavy'), 'уривок речення — не категорія').toBe(false);
    expect(catalog.english.has('language.'), 'мова кирилицею не стає порожнім ключем').toBe(false);
    expect([KIND_LABELS.language, KIND_LABELS.alignment, KIND_LABELS.proficiency]).toEqual(['мова', 'світогляд', 'володіння']);
  });

  it('у кожної мови, світогляду й володіння є слово', () => {
    const missing = [...catalog.english].filter(([key, v]) => ['language', 'alignment', 'proficiency'].includes(v.kind) && (terms[key] ?? '') === '');
    expect(missing.map(([key]) => key)).toEqual([]);
  });

  it('аркуш Анама: мови, світогляд і зброя — українською з англійською поруч', () => {
    const t = page('anam-melekh');
    expect(t).toContain(`${terms['language.huttese'] ?? '?'} (Huttese)`);
    expect(t).toContain(`${terms['alignment.neutral-dark'] ?? '?'} (Neutral Dark)`);
    expect(t).toContain(`${terms['proficiency.all-blasters'] ?? '?'} (All Blasters)`);
  });

  it('аркуш Нигри: інструмент — словом предмета; мова кирилицею — як вписав гравець', () => {
    const t = page('nigra-4');
    expect(t).toContain(`${terms['item.disguise-kit'] ?? '?'} (Disguise kit)`);
    expect(t).toContain('Двоичный язык дроидов');
    expect(t).toContain(`${terms['language.mon-cal'] ?? '?'} (Mon Cal)`);
  });
});
