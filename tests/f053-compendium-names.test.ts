// Test for F-053. Every name of the compendium has a Ukrainian word.
//
// The translation is data (state/i18n/uk/terms.json), and data is guarded by what it must
// be: every name the catalog knows has a word; the word is Ukrainian and clean; two
// different names of one kind never share a word, or the reference could not tell them
// apart; the words follow one vocabulary — a grade, a grenade, the Force read the same in
// every one of the thousands of names, not as each translator felt that minute.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { buildTermCatalog, searchCatalog } from '../apps/server/src/termIndex.js';
import { resolveTerm } from '../apps/server/src/reference.js';
import { GlossaryEditor } from '../apps/web/src/GlossaryEditor.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const { terms: glossary, problem } = loadGlossary(join(root, 'state'));
const catalog = buildTermCatalog(compendium, {}, SKILLS);
const entries = [...catalog.english.entries()];

/** The names of one kind whose English matches, with their Ukrainian words. */
const words = (kind: string, english: RegExp): [string, string][] =>
  entries.filter(([, v]) => v.kind === kind && english.test(v.english)).map(([key, v]) => [v.english, glossary[key] ?? '']);

describe('F-053 · переклад усіх назв компендіуму', () => {
  it('кожна назва компендіуму має українське слово', () => {
    expect(problem, 'глосарій читається').toBeNull();
    expect(catalog.english.size).toBeGreaterThan(3800);
    const missing = entries.filter(([key]) => (glossary[key] ?? '') === '').map(([key]) => key);
    expect(missing, 'без перекладу').toEqual([]);
  });

  it('слово — українське й чисте: кирилиця, без пробілів по краях', () => {
    const bad = Object.entries(glossary).filter(([, word]) => !/[а-яіїєґ]/i.test(word) || word !== word.trim() || word.includes('  '));
    expect(bad, 'слова без кирилиці або з зайвими пробілами').toEqual([]);
  });

  it('дві різні назви одного виду не мають однакового слова', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const [key, { kind }] of entries) {
      const word = (glossary[key] ?? '').toLowerCase();
      const id = `${kind}|${word}`;
      const other = seen.get(id);
      if (other !== undefined) clashes.push(`${other} і ${key}: «${glossary[key] ?? ''}»`);
      else seen.set(id, key);
    }
    expect(clashes).toEqual([]);
  });

  it('один словник: ступені якості, зброя й Сила — однаково в усіх назвах', () => {
    const rules: [string, RegExp, RegExp][] = [
      ['item', /\(Deadly\)$/, /\(смертонос\S+\)$/],
      ['item', /\(Devastating\)$/, /\(нищівн\S+\)$/],
      ['item', /\(Lethal\)$/, /\(летальн\S+\)$/],
      ['item', /\(Fine\)$/, /\(добротн\S+\)$/],
      ['item', /\(Improved\)$/, /\(покращен\S+\)$/],
      ['item', /\(Superior\)$/, /\(першокласн\S+\)$/],
      ['item', /\(Premium\)$/, /\(преміальн\S+\)$/],
      ['item', /\(Prototype\)$/, /\(прототип\)$/],
      ['item', /\(Legendary\)$/, /\(легендарн\S+\)$/],
      ['item', /^Grenade, /, /^Граната, /],
      ['item', /^Mine, /, /^Міна, /],
      ['item', / Mk [IVX]+$/, / Мк [IVX]+$/],
      ['power', /^Force /, /Сил/],
      ['weapon', /^Vibro/, /^Вібро/],
    ];
    const off: string[] = [];
    for (const [kind, english, uk] of rules) {
      const found = words(kind, english);
      expect(found.length, `${kind} ${String(english)} — є що перевіряти`).toBeGreaterThan(0);
      for (const [name, word] of found) if (!uk.test(word)) off.push(`${name} → ${word}`);
    }
    expect(off, 'не за словником').toEqual([]);
  });

  it('видно на екранах: довідник і редактор глосарію показують українське', () => {
    const doc = resolveTerm(compendium, 'monster', 'Sith Probe Droid', glossary);
    expect(doc).toMatchObject({ type: 'monster' });
    const rows = searchCatalog(catalog, 'probe', glossary);
    expect(rows.map((r) => r.english)).toContain('Sith Probe Droid');
    // The Ukrainian word finds the name too: the GM searches in his own language.
    const uk = glossary['monster.sith-probe-droid'] ?? '';
    expect(searchCatalog(catalog, uk, glossary).map((r) => r.key)).toContain('monster.sith-probe-droid');
    const html = renderToStaticMarkup(createElement(GlossaryEditor, { rows: [], glossary, save: () => undefined, found: { q: 'probe', rows }, initialQuery: 'probe' }));
    expect(html).toContain(glossary['monster.sith-probe-droid'] ?? '—');
    expect(html, 'неперекладених немає').not.toContain('class="missing"');
  });
});
