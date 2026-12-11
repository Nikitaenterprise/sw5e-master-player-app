// Test for F-156. A ship's own words in Ukrainian: what a station gives at its ranks,
// the parts of an action, the checks it names, the systems of a power die, the role.
//
// The station sheet and the phone's station card printed the book's English for all of
// these. The checks keep their shape ("DC 10 Strength (Boost)") with the ability and the
// ship skill said by their glossary words, one word each, not "word (English)" twice over.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { checkText, termKey, type RoleCard, type ShipSummary } from '../packages/protocol/src/index.js';
import { loadCompendium } from '../packages/compendium/src/index.js';
import { SKILLS } from '../packages/engine/src/skills.js';
import { loadShips } from '../apps/server/src/ships.js';
import { loadDeployments } from '../apps/server/src/deployments.js';
import { roleCards, shipActionCards } from '../apps/server/src/roles.js';
import { computeSummaries } from '../apps/server/src/sheets.js';
import { loadGlossary } from '../apps/server/src/glossary.js';
import { buildTermCatalog } from '../apps/server/src/termIndex.js';
import { StationSheet } from '../apps/web/src/StationSheets.js';
import { ShipSheet } from '../apps/web/src/ShipSheet.js';

const root = join(import.meta.dirname, '..');
const compendium = loadCompendium({ root });
const zorya = loadShips(join(import.meta.dirname, 'fixtures', 'ships'), compendium).summaries['mandrivna-zorya'] as ShipSummary;
const deployments = loadDeployments(join(import.meta.dirname, 'fixtures', 'characters', 'deployments'));
const sheets = computeSummaries(root, join(import.meta.dirname, 'fixtures', 'characters', 'source-exports'));
const { terms } = loadGlossary(join(root, 'state'));
const names = Object.fromEntries(Object.entries(sheets).map(([slug, s]) => [slug, s.name]));
const cards = roleCards(compendium, zorya.crew, deployments.byCharacter, names);
const actions = shipActionCards(compendium);
const text = (s: string): string => s.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/\s+/g, ' ');
const station = (deployment: string): string => text(renderToStaticMarkup(createElement(StationSheet, {
  card: cards.find((c) => c.deployment === deployment) as RoleCard, actions, ship: zorya,
  sheet: sheets['nigra-4'], glossary: terms, mode: 'both' as const, session: 2, printedAt: new Date(2026, 11, 11),
})));
const uk = (kind: Parameters<typeof termKey>[0], english: string): string => terms[termKey(kind, english)] ?? `?${english}`;

describe('F-156 · корабельні слова українською', () => {
  it('каталог знає здібності станцій, варіанти дій, навички, системи — і в усіх є слово', () => {
    const catalog = buildTermCatalog(compendium, {}, SKILLS);
    for (const key of ['feature.piloting-procedure', 'feature.tactics', 'ship-action.hard-turn', 'ship-skill.scan', 'ship-system.engines']) {
      expect(catalog.english.has(key), key).toBe(true);
    }
    const missing = [...catalog.english].filter(([key, v]) => ['ship-action', 'ship-skill', 'ship-system'].includes(v.kind) && (terms[key] ?? '') === '');
    expect(missing.map(([key]) => key)).toEqual([]);
  });

  it('перевірка — словами таблиці: характеристика й навичка корабля, хвости книги українською', () => {
    const word = (kind: Parameters<typeof termKey>[0], english: string): string => terms[termKey(kind, english)] ?? english;
    expect(checkText('DC 10 Strength (Boost)', word)).toBe(`DC 10 ${uk('ability', 'Strength')} (${uk('ship-skill', 'Boost')})`);
    expect(checkText("Constitution (Patch), DC = 10 or half the ship's missing hull points, whichever number is higher", word))
      .toBe(`${uk('ability', 'Constitution')} (${uk('ship-skill', 'Patch')}), DC — 10 або половина втрачених очок корпусу, що більше`);
    expect(checkText('DC 10 Strength (Boost)', (_k, english) => english), 'англійською — як у книзі').toBe('DC 10 Strength (Boost)');
  });

  it('аркуш пілота: здібності станції, тактики, варіанти дій і перевірки — українською', () => {
    expect(uk('ship-action', 'Hard Turn')).toBe('Різкий поворот');
    const t = station('Pilot');
    expect(t).toContain(`${uk('feature', 'Piloting Procedure')} (Piloting Procedure)`);
    expect(t).toContain(`${uk('feature', 'Tactics')} (Tactics) — узяте`);
    expect(t).toContain(`${uk('ship-action', 'Boost Engines')} (Boost Engines)`);
    expect(t).toContain(`${uk('ability', 'Wisdom')} (${uk('ship-skill', 'Scan')})`);
    expect(t).toContain(`Кубик живлення: ${uk('ship-system', 'Engines')} (Engines)`);
    expect(t, 'перевірка без «(Strength)» двічі').not.toContain('(Strength) (');
  });

  it('лист корабля: роль словом глосарію', () => {
    const t = text(renderToStaticMarkup(createElement(ShipSheet, {
      summary: zorya, state: {}, sheets, deployments: deployments.byCharacter, party: {},
      glossary: terms, mode: 'both' as const, session: 1, printedAt: new Date(2026, 11, 11),
    })));
    expect(t).toContain(`${uk('ship-role', 'Freighter')} (Freighter)`);
  });
});
