// Test for F-153. The ship sheet names the crew's techniques, ventures and stations in
// Ukrainian, as every other screen does.
//
// The glossary has a word for every technique and venture (F-053); the station sheet
// already showed them. The ship sheet's crew lines printed the bare English list — the
// one place left where a word the glossary knows did not reach the paper.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import type { ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { ShipSheet } from '../apps/web/src/ShipSheet.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const zorya = loadShips(join(import.meta.dirname, 'fixtures', 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(import.meta.dirname, 'fixtures', 'characters', 'deployments'));
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));

const text = (mode: 'both' | 'uk' | 'en'): string => renderToStaticMarkup(createElement(ShipSheet, {
  summary: zorya, state: {}, sheets, deployments: deployments.byCharacter, party: {},
  glossary: terms, mode, session: 1, printedAt: new Date('2026-12-11T20:00:00Z'),
})).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('F-153 · лист корабля: прийоми й авантюри українською', () => {
  it('прийоми, авантюри — словом глосарію й англійською поруч', () => {
    const t = text('both');
    const nigra = deployments.byCharacter['nigra-4']?.[0];
    expect(nigra?.techniques).toContain('Break the Lock');
    expect(terms['technique.break-the-lock'], 'у глосарії слово є').toBeTruthy();
    expect(t).toContain(`${terms['technique.break-the-lock'] ?? ''} (Break the Lock)`);
    expect(t).toContain(`${terms['venture.slippery-pilot'] ?? ''} (Slippery Pilot)`);
    expect(t, 'голого англійського списку більше немає').not.toContain('Прийоми: Break the Lock');
  });

  it('у режимі «лише англійською» — як було', () => {
    expect(text('en')).toContain('Прийоми: Break the Lock');
  });
});
