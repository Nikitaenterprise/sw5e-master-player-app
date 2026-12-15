// Test for F-171. The search for a creature shows how hard it is.
//
// The owner's note after the first real game: "when searching during a fight, NPCs come
// up that match the name, but their stats are not visible, so how hard the NPC is is
// anything but clear".
//
// Nothing had to be computed for this: the archive already holds the challenge rating,
// the armour class and the average hit points of every creature, and the catalogue tab
// already prints them in a line. The search simply dropped everything but the name, and
// the enemy card — which does carry the challenge rating over the wire — never showed it.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { RefHit } from '../packages/protocol/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { monsterLine } from '../apps/server/src/catalog.js';
import { searchReference } from '../apps/server/src/reference.js';
import { buildTermIndex } from '../apps/server/src/termIndex.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { EnemyHits } from '../apps/web/src/App.js';

const root = join(import.meta.dirname, '..');
const CHARACTERS = join(import.meta.dirname, 'fixtures', 'characters', 'source-exports');
const compendium = loadCompendium({ root });
const { terms: glossary } = loadGlossary(join(root, 'state'));
const termIndex = buildTermIndex(compendium, computeSummaries(root, CHARACTERS), SKILLS, glossary);

const find = (query: string): RefHit[] =>
  searchReference(compendium, query, glossary, termIndex, 'monster');

describe('F-171 · пошук НПС у бою показує складність', () => {
  it('пошук віддає CR, КБ і ХП, а не саму назву', () => {
    const hits = find('droid');
    expect(hits.length, 'щось таки знайшлось').toBeGreaterThan(0);
    const withLine = hits.filter((h) => h.line !== undefined);
    expect(withLine.length, 'у кожної істоти є рядок складності').toBe(hits.length);
    const line = withLine[0]?.line ?? '';
    expect(line).toMatch(/CR /);
    expect(line).toMatch(/КБ \d+/);
    expect(line).toMatch(/ХП \d+/);
  });

  it('числа ті самі, що в бестіарії, і нічого не вигадано', () => {
    const doc = compendium.get('monster', 'destroyer-droid');
    expect(doc, 'у бестіарії є Destroyer Droid').toBeDefined();
    const line = monsterLine(doc as NonNullable<typeof doc>);
    expect(line).toContain(`CR ${String((doc as { challengeRating?: unknown }).challengeRating ?? '')}`);
    expect(line).toContain(`КБ ${String(((doc as { armor?: { class?: number } }).armor ?? {}).class ?? '')}`);
    expect(line).toContain(`ХП ${String(((doc as { hitPoints?: { average?: number } }).hitPoints ?? {}).average ?? '')}`);
    const hit = find('destroyer droid').find((h) => h.key === 'destroyer-droid');
    expect(hit?.line, 'пошук віддає той самий рядок, що й каталог').toBe(line);
  });

  it('істота без чисел у бестіарії не валить пошук', () => {
    // A document with nothing but a name: the line comes out short, never broken.
    expect(monsterLine({ type: 'monster', key: 'nothing', name: 'Nothing' })).toBe('');
    expect(monsterLine({ type: 'monster', key: 'half', name: 'Half', challengeRating: 3 })).toBe('CR 3');
    // And a hit with no line still renders: the row is a name, as it always was.
    const html = renderToStaticMarkup(createElement(EnemyHits, {
      hits: [{ key: 'half', name: 'Half' }], pick: () => undefined,
    }));
    expect(html).toContain('Half');
    expect(html).not.toContain('enemy-stats');
  });

  it('рядок підказки показує складність поруч із назвою', () => {
    const hits = find('destroyer droid').slice(0, 3);
    const html = renderToStaticMarkup(createElement(EnemyHits, { hits, pick: () => undefined }));
    expect(html).toContain('enemy-stats');
    expect(html).toContain('CR ');
    expect(html).toContain('КБ ');
    // The name is still the first thing in the row; the numbers stand under it.
    const first = hits[0] as RefHit;
    expect(html.indexOf(first.name)).toBeLessThan(html.indexOf(first.line ?? 'КБ '));
  });
});
