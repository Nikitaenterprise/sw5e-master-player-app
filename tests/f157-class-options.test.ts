// Test for F-157. The options a class lists inside its own text, and where a feature
// comes from, in Ukrainian.
//
// A consular's metamagic, a berserker's instincts, a sentinel's ideals, an operative's
// exploits are headings and bold run-ins of the class description, not documents, so the
// catalog of F-154 did not see them; players write them in by hand on sw5e.com. The card
// of a feature also said where it came from in English ("Berserker 1").
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { termKey } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { describeSheet } from '../apps/server/src/descriptions.js';
import { classOptions } from '../apps/server/src/termIndex.js';
import { PrintSheet } from '../apps/web/src/Print.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const page = (slug: string): string => {
  const sheet = sheets[slug] as NonNullable<(typeof sheets)[string]>;
  return renderToStaticMarkup(createElement(PrintSheet, {
    sheet, state: {}, glossary: terms, mode: 'both' as const, session: 1,
    printedAt: new Date(2026, 11, 11), full: true, descriptions: describeSheet(sheet, compendium),
  })).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');
};
const uk = (english: string): string => terms[termKey('feature', english)] ?? `?${english}`;

describe('F-157 · варіанти класів і джерело здібності українською', () => {
  it('варіанти з тексту класів — у каталозі, і в кожного є слово', () => {
    const options = classOptions(compendium);
    for (const name of ['Twinned Power', "Dewback's Instinct", 'Ideal of the Fighter', 'Running on Fumes', 'Pocket Sand (Sleight of Hand)']) {
      expect(options, name).toContain(name);
    }
    expect(options.filter((name) => (terms[termKey('feature', name)] ?? '') === '')).toEqual([]);
  });

  it('вписане руками на sw5e.com, але назване в тексті класу, — словом глосарію', () => {
    const sandra = describeSheet(sheets['sandra-vong'] as NonNullable<(typeof sheets)[string]>, compendium);
    expect(sandra.features.find((f) => f.name === 'Twinned Power')?.kind).toBe('feature');
    expect(page('sandra-vong')).toContain(`${uk('Twinned Power')} (Twinned Power)`);
    expect(page('alister')).toContain(`${uk('Ideal of the Fighter')} (Ideal of the Fighter)`);
  });

  it('картка здібності каже, звідки вона, українською', () => {
    expect(page('anam-melekh')).toContain(`${terms['class.berserker'] ?? '?'} (Berserker) 1`);
  });
});
